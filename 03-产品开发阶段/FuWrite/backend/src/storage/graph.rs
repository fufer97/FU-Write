use crate::models::{Capsule, Link, TextSpan};
use std::collections::{HashMap, HashSet};

/// PSD-008 & F007 unified participating capsule rule:
/// - Active capsules exclude `is_folded_origin == true` (split parent originals never duplicate in synthesis).
/// - If 0 active non-folded capsules -> empty.
/// - If 1 active non-folded capsule -> that single capsule participates directly.
/// - If >= 2 active non-folded capsules -> ONLY capsules connected to >= 1 CONFIRMED solid link participate.
pub fn get_participating_capsules<'a>(
    capsules: &'a [Capsule],
    links: &[Link],
) -> Vec<&'a Capsule> {
    let active: Vec<&Capsule> = capsules
        .iter()
        .filter(|c| c.status == "ACTIVE" && !c.is_folded_origin)
        .collect();
    if active.is_empty() {
        return Vec::new();
    }
    if active.len() == 1 {
        return active;
    }

    let active_ids: HashSet<&str> = active.iter().map(|c| c.capsule_id.as_str()).collect();
    let mut connected: HashSet<&str> = HashSet::new();
    for l in links {
        if l.confirm_status == "CONFIRMED"
            && active_ids.contains(l.source_capsule_id.as_str())
            && active_ids.contains(l.target_capsule_id.as_str())
        {
            connected.insert(l.source_capsule_id.as_str());
            connected.insert(l.target_capsule_id.as_str());
        }
    }

    active
        .into_iter()
        .filter(|c| connected.contains(c.capsule_id.as_str()))
        .collect()
}

/// Deterministic topological reading_order (1..N) for participating capsules (PSC-005 / PSD-008).
/// Matches frontend `computeReadingOrder` 100% identically.
pub fn compute_reading_order(capsules: &[Capsule], links: &[Link]) -> HashMap<String, usize> {
    let participating = get_participating_capsules(capsules, links);
    if participating.is_empty() {
        return HashMap::new();
    }

    let cap_map: HashMap<&str, &Capsule> = participating
        .iter()
        .map(|c| (c.capsule_id.as_str(), *c))
        .collect();
    let active_ids: HashSet<&str> = cap_map.keys().copied().collect();

    let mut in_degree: HashMap<&str, usize> = HashMap::new();
    let mut adj: HashMap<&str, Vec<&str>> = HashMap::new();
    for c in &participating {
        in_degree.insert(c.capsule_id.as_str(), 0);
        adj.insert(c.capsule_id.as_str(), Vec::new());
    }

    // Only CONFIRMED links drive participating reading order
    let mut confirmed_links: Vec<&Link> = links
        .iter()
        .filter(|l| {
            l.confirm_status == "CONFIRMED"
                && active_ids.contains(l.source_capsule_id.as_str())
                && active_ids.contains(l.target_capsule_id.as_str())
        })
        .collect();
    confirmed_links.sort_by(|a, b| a.link_id.cmp(&b.link_id));

    for l in confirmed_links {
        if let Some(list) = adj.get_mut(l.source_capsule_id.as_str()) {
            list.push(l.target_capsule_id.as_str());
        }
        if let Some(deg) = in_degree.get_mut(l.target_capsule_id.as_str()) {
            *deg += 1;
        }
    }

    let by_spatial = |a: &&str, b: &&str| {
        let ca = cap_map[a];
        let cb = cap_map[b];
        if (ca.pos_y - cb.pos_y).abs() > 48.0 {
            ca.pos_y
                .partial_cmp(&cb.pos_y)
                .unwrap_or(std::cmp::Ordering::Equal)
        } else {
            ca.pos_x
                .partial_cmp(&cb.pos_x)
                .unwrap_or(std::cmp::Ordering::Equal)
                .then_with(|| ca.capsule_id.cmp(&cb.capsule_id))
        }
    };

    let mut remaining: HashSet<&str> = active_ids;
    let mut ordered: Vec<&str> = Vec::with_capacity(participating.len());

    while !remaining.is_empty() {
        let mut zeros: Vec<&str> = remaining
            .iter()
            .copied()
            .filter(|id| *in_degree.get(id).unwrap_or(&0) == 0)
            .collect();
        zeros.sort_by(&by_spatial);

        let pick = if let Some(&first) = zeros.first() {
            first
        } else {
            let mut rest: Vec<&str> = remaining.iter().copied().collect();
            rest.sort_by(|a, b| {
                let da = *in_degree.get(a).unwrap_or(&0);
                let db = *in_degree.get(b).unwrap_or(&0);
                da.cmp(&db).then_with(|| by_spatial(a, b))
            });
            rest[0]
        };

        ordered.push(pick);
        remaining.remove(pick);
        if let Some(neighbors) = adj.get(pick) {
            for &next in neighbors {
                if remaining.contains(next) {
                    if let Some(deg) = in_degree.get_mut(next) {
                        *deg = deg.saturating_sub(1);
                    }
                }
            }
        }
    }

    let mut map = HashMap::new();
    for (idx, id) in ordered.into_iter().enumerate() {
        map.insert(id.to_string(), idx + 1);
    }
    map
}

/// Deterministic graph fingerprint matching frontend `computeGraphFingerprint` character-for-character.
/// Uses UTF-16 code units + identical dual 32-bit FNV/imul mix so Rust and JS match 100%.
pub fn compute_graph_fingerprint(capsules: &[Capsule], links: &[Link]) -> String {
    let reading_order = compute_reading_order(capsules, links);
    let mut participating = get_participating_capsules(capsules, links);
    participating.sort_by_key(|c| *reading_order.get(&c.capsule_id).unwrap_or(&999999));

    let part_ids: HashSet<&str> = participating.iter().map(|c| c.capsule_id.as_str()).collect();
    let cap_parts: Vec<String> = participating
        .iter()
        .map(|c| {
            let mut sorted_tags = c.tag_ids.clone();
            sorted_tags.sort();
            format!(
                "{}:{}:{}:{}",
                c.capsule_id,
                c.raw_content.trim(),
                reading_order.get(&c.capsule_id).copied().unwrap_or(0),
                sorted_tags.join(",")
            )
        })
        .collect();

    let mut confirmed_links: Vec<&Link> = links
        .iter()
        .filter(|l| {
            l.confirm_status == "CONFIRMED"
                && part_ids.contains(l.source_capsule_id.as_str())
                && part_ids.contains(l.target_capsule_id.as_str())
        })
        .collect();
    confirmed_links.sort_by(|a, b| a.link_id.cmp(&b.link_id));

    let link_parts: Vec<String> = confirmed_links
        .iter()
        .map(|l| format!("{}->{}:{}", l.source_capsule_id, l.target_capsule_id, l.relation_label))
        .collect();

    let payload = format!("{}##{}", cap_parts.join("|"), link_parts.join("|"));
    js_compatible_hash(&payload)
}

pub fn js_compatible_hash(payload: &str) -> String {
    let mut h1: u32 = 0xdeadbeef;
    let mut h2: u32 = 0x41c6ce57;
    for unit in payload.encode_utf16() {
        let ch = unit as u32;
        h1 = (h1 ^ ch).wrapping_mul(2654435761);
        h2 = (h2 ^ ch).wrapping_mul(1597334677);
    }
    let half = format!("{:08x}{:08x}", h1, h2);
    format!("{}{}", half, half)
}

pub fn compute_article_origin_ratio(spans: &[TextSpan]) -> f64 {
    let mut total = 0usize;
    let mut user = 0usize;
    for s in spans {
        let clean_len = s.content.chars().filter(|c| !c.is_whitespace()).count();
        total += clean_len;
        if s.origin_type == "USER_RAW" || s.origin_type == "USER_EDITED" {
            user += clean_len;
        }
    }
    if total == 0 {
        return 0.0;
    }
    ((user as f64 / total as f64) * 1000.0).round() / 10.0
}

pub fn spans_to_plain_markdown(spans: &[TextSpan]) -> String {
    spans.iter().map(|s| s.content.as_str()).collect::<String>()
}
