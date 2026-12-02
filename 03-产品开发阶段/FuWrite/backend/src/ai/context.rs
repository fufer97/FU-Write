use crate::error::{AppError, AppResult};
use crate::models::{Capsule, Link, Topic};
use crate::storage::graph::{compute_reading_order, get_participating_capsules};
use crate::storage::link::list_topic_links;
use crate::storage::settings::list_rel_words;
use crate::storage::workspace::{get_topic, list_capsules, list_tags, INBOX_TOPIC_ID};
use rusqlite::Connection;
use std::collections::{HashMap, HashSet};

#[derive(Debug, Clone)]
pub struct TopicMinimalContext {
    pub topic: Topic,
    pub capsules: Vec<Capsule>,
    pub confirmed_links: Vec<Link>,
    pub reading_order: HashMap<String, usize>,
    pub preferred_rel_words: Vec<String>,
    pub tag_names_by_id: HashMap<String, String>,
}

impl TopicMinimalContext {
    pub fn capsule_tag_names(&self, cap: &Capsule) -> Vec<String> {
        cap.tag_ids
            .iter()
            .filter_map(|id| self.tag_names_by_id.get(id).cloned())
            .collect()
    }

    pub fn topic_unique_tags(&self) -> Vec<String> {
        let mut seen = HashSet::new();
        let mut out = Vec::new();
        for cap in &self.capsules {
            for tid in &cap.tag_ids {
                if let Some(name) = self.tag_names_by_id.get(tid) {
                    if seen.insert(name.clone()) {
                        out.push(name.clone());
                    }
                }
            }
        }
        out
    }

    pub fn total_capsule_chars(&self) -> usize {
        self.capsules
            .iter()
            .map(|c| c.raw_content.chars().filter(|ch| !ch.is_whitespace()).count())
            .sum()
    }
}

/// Build strictly isolated single-topic minimal context (DOC-04 / PSC-008).
/// Defensively asserts ZERO capsules from any other topic or TP-INBOX can enter payload.
pub fn build_topic_minimal_context(
    conn: &Connection,
    topic_id: &str,
    participating_only: bool,
) -> AppResult<TopicMinimalContext> {
    if topic_id == INBOX_TOPIC_ID {
        return Err(AppError::new("ERR-CV-012", "自由暂存区禁止调用 AI"));
    }
    let topic = get_topic(conn, topic_id)?;
    if topic.status == "ARCHIVED" {
        return Err(AppError::new("ERR-CV-004", "已归档主题只读"));
    }

    let all_topic_caps: Vec<Capsule> = list_capsules(conn)?
        .into_iter()
        .filter(|c| c.topic_id == topic_id && c.status == "ACTIVE" && !c.is_folded_origin)
        .collect();

    let all_topic_links = list_topic_links(conn, topic_id)?;
    let confirmed_links: Vec<Link> = all_topic_links
        .iter()
        .filter(|l| l.confirm_status == "CONFIRMED")
        .cloned()
        .collect();

    let reading_order = compute_reading_order(&all_topic_caps, &confirmed_links);

    let mut capsules: Vec<Capsule> = if participating_only {
        get_participating_capsules(&all_topic_caps, &confirmed_links)
            .into_iter()
            .cloned()
            .collect()
    } else {
        all_topic_caps
    };

    capsules.sort_by_key(|c| *reading_order.get(&c.capsule_id).unwrap_or(&999999));

    // Defensive single-topic isolation invariant assertion
    for c in &capsules {
        assert_eq!(
            c.topic_id, topic_id,
            "SECURITY INVARIANT VIOLATION: cross-topic capsule leaked into minimal context"
        );
        assert_ne!(
            c.topic_id, INBOX_TOPIC_ID,
            "SECURITY INVARIANT VIOLATION: TP-INBOX capsule leaked into minimal context"
        );
    }

    let cap_ids: HashSet<&str> = capsules.iter().map(|c| c.capsule_id.as_str()).collect();
    let scoped_links: Vec<Link> = confirmed_links
        .into_iter()
        .filter(|l| {
            l.topic_id == topic_id
                && cap_ids.contains(l.source_capsule_id.as_str())
                && cap_ids.contains(l.target_capsule_id.as_str())
        })
        .collect();

    let preferred_rel_words = list_rel_words(conn)?
        .into_iter()
        .map(|w| w.label)
        .collect();

    let tag_names_by_id: HashMap<String, String> = list_tags(conn)?
        .into_iter()
        .map(|t| (t.tag_id, t.name))
        .collect();

    Ok(TopicMinimalContext {
        topic,
        capsules,
        confirmed_links: scoped_links,
        reading_order,
        preferred_rel_words,
        tag_names_by_id,
    })
}
