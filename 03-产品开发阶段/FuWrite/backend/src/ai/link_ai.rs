use crate::ai::context::TopicMinimalContext;
use crate::ai::{extract_json_value, ChatMessage};
use crate::storage::link::{validate_relation_label, SuggestedLinkInput};
use serde_json::json;
use std::collections::HashSet;

#[derive(Debug, Clone)]
pub struct GuardedLinkResult {
    pub suggestions: Vec<SuggestedLinkInput>,
    pub tamper_detected: bool,
    pub dropped_count: usize,
}

pub fn build_ai_link_messages(ctx: &TopicMinimalContext) -> Vec<ChatMessage> {
    let caps_json: Vec<serde_json::Value> = ctx
        .capsules
        .iter()
        .map(|c| {
            json!({
                "capsule_id": c.capsule_id,
                "raw_content": c.raw_content,
            })
        })
        .collect();

    let locked_json: Vec<serde_json::Value> = ctx
        .confirmed_links
        .iter()
        .map(|l| {
            json!({
                "source_capsule_id": l.source_capsule_id,
                "target_capsule_id": l.target_capsule_id,
                "relation_label": l.relation_label,
            })
        })
        .collect();

    let system = r#"你是 FuWrite 的极简逻辑画布关联助手。
严格遵守以下 5 条规则：
1. 仅分析提供的灵感胶囊之间的逻辑顺序与语义关联，严禁改写或删减任何胶囊原话。
2. `locked_links` 是创作者已锁定的实线，严禁删除、反转或重复生成同向连线。
3. 新连线总数不超过胶囊数量；若现有连线已够用或胶囊之间无明显关联，直接返回 `{"suggested_links":[]}`。
4. `relation_label` 只有两类取值（宁空勿凑，顺序优先）：
   - **默认优先留空 `""`**（空字符串），表示两张胶囊只是自然的先后承接、顺延或同话题展开；
   - **仅当去掉连接词就会丢失明确的因果、转折、举例或对比关系时**，才从 `preferred_relation_words` 中挑 1 个最贴切的词（若词库均不适用可写 2~6 字自然短词）。
5. 只输出纯 JSON 对象，不要任何解释或代码围栏：
{"suggested_links":[{"source_capsule_id":"CP-01","target_capsule_id":"CP-02","relation_label":""},{"source_capsule_id":"CP-03","target_capsule_id":"CP-04","relation_label":"举个例子"}]}"#;

    let user = json!({
        "topic_title": ctx.topic.title,
        "capsules": caps_json,
        "locked_links": locked_json,
        "preferred_relation_words": ctx.preferred_rel_words,
    })
    .to_string();

    vec![
        ChatMessage {
            role: "system".to_string(),
            content: system.to_string(),
        },
        ChatMessage {
            role: "user".to_string(),
            content: user,
        },
    ]
}

/// Local iron-gate guard (`ERR-CV-011`):
/// Drops any illegal tamper attempts (rewriting capsules, coordinates, or modifying/deleting confirmed links)
/// and strictly whitelists valid new suggested edges within the current topic.
pub fn parse_and_guard_ai_links(
    raw_output: &str,
    ctx: &TopicMinimalContext,
) -> GuardedLinkResult {
    let Some(val) = extract_json_value(raw_output) else {
        return GuardedLinkResult {
            suggestions: Vec::new(),
            tamper_detected: false,
            dropped_count: 0,
        };
    };

    let mut tamper_detected = false;
    let mut dropped_count = 0usize;

    if let Some(obj) = val.as_object() {
        let illegal_keys = [
            "capsules",
            "updated_capsules",
            "raw_content",
            "positions",
            "delete_links",
            "update_links",
            "remove_links",
            "locked_links",
        ];
        for key in illegal_keys {
            if obj.contains_key(key) {
                tamper_detected = true;
                dropped_count += 1;
            }
        }
    }

    let active_ids: HashSet<&str> = ctx.capsules.iter().map(|c| c.capsule_id.as_str()).collect();
    let confirmed_pairs: HashSet<(&str, &str)> = ctx
        .confirmed_links
        .iter()
        .map(|l| (l.source_capsule_id.as_str(), l.target_capsule_id.as_str()))
        .collect();

    let mut seen_batch: HashSet<(String, String)> = HashSet::new();
    let mut suggestions = Vec::new();

    if let Some(arr) = val.get("suggested_links").and_then(|v| v.as_array()) {
        for item in arr {
            let src = item
                .get("source_capsule_id")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim();
            let tgt = item
                .get("target_capsule_id")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim();
            let raw_label = item
                .get("relation_label")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim();

            if src.is_empty()
                || tgt.is_empty()
                || src == tgt
                || !active_ids.contains(src)
                || !active_ids.contains(tgt)
            {
                tamper_detected = true;
                dropped_count += 1;
                continue;
            }

            if confirmed_pairs.contains(&(src, tgt)) {
                tamper_detected = true;
                dropped_count += 1;
                continue;
            }

            let Ok(label) = validate_relation_label(raw_label) else {
                dropped_count += 1;
                continue;
            };

            if !seen_batch.insert((src.to_string(), tgt.to_string())) {
                dropped_count += 1;
                continue;
            }

            suggestions.push(SuggestedLinkInput {
                source_capsule_id: src.to_string(),
                target_capsule_id: tgt.to_string(),
                relation_label: label,
            });
        }
    }

    GuardedLinkResult {
        suggestions,
        tamper_detected,
        dropped_count,
    }
}
