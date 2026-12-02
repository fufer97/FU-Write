use crate::ai::context::TopicMinimalContext;
use crate::ai::humanizer_core::OIL_TONE_INTERVIEW_CORE;
use crate::ai::{extract_json_value, ChatMessage};
use crate::models::{Capsule, InterviewTurn, SplitDraftItem};
use crate::storage::interviewer::NewGapInput;
use serde_json::json;
use std::collections::HashSet;
use uuid::Uuid;

pub fn build_gap_find_messages(ctx: &TopicMinimalContext) -> Vec<ChatMessage> {
    let caps: Vec<serde_json::Value> = ctx
        .capsules
        .iter()
        .map(|c| json!({ "capsule_id": c.capsule_id, "raw_content": c.raw_content }))
        .collect();
    let links: Vec<serde_json::Value> = ctx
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

    let system = format!(
        "{}\n\n你是 FuWrite 的克制逻辑查漏助手。\n规则：\n1. 仅在存在真正的逻辑断层、缺少关键前提或急需具体事例支撑时，标出 1~3 处缺口；若逻辑已经顺畅完整，返回空数组 `{{\"gaps\":[]}}`，绝不硬找茬。\n2. `anchor_type` 仅允许 `BETWEEN_CAPSULES`（两张胶囊之间，给 2 个 ID）或 `ON_CAPSULE`（单张胶囊，给 1 个 ID）。\n3. `gap_summary` 极简直观，严格不超过 12 字（如「缺个具体例子」「过渡有点跳」），不用装饰引号与黑话。\n4. 仅返回纯 JSON 对象，不要任何解释：\n{{\"gaps\":[{{\"anchor_type\":\"BETWEEN_CAPSULES\",\"anchor_capsule_ids\":[\"CP-01\",\"CP-02\"],\"gap_summary\":\"过渡有点跳\"}},{{\"anchor_type\":\"ON_CAPSULE\",\"anchor_capsule_ids\":[\"CP-03\"],\"gap_summary\":\"缺个具体例子\"}}]}}",
        OIL_TONE_INTERVIEW_CORE
    );

    let user = json!({
        "topic_title": ctx.topic.title,
        "capsules": caps,
        "confirmed_links": links,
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

pub fn parse_gap_findings(raw_output: &str, ctx: &TopicMinimalContext) -> Vec<NewGapInput> {
    let Some(val) = extract_json_value(raw_output) else {
        return Vec::new();
    };
    let active_ids: HashSet<&str> = ctx.capsules.iter().map(|c| c.capsule_id.as_str()).collect();
    let mut out = Vec::new();
    if let Some(arr) = val.get("gaps").and_then(|v| v.as_array()) {
        for item in arr.iter().take(3) {
            let anchor_type = item
                .get("anchor_type")
                .and_then(|v| v.as_str())
                .unwrap_or("ON_CAPSULE");
            let summary = item
                .get("gap_summary")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim();
            let ids: Vec<String> = item
                .get("anchor_capsule_ids")
                .and_then(|v| v.as_array())
                .map(|a| {
                    a.iter()
                        .filter_map(|x| x.as_str())
                        .filter(|id| active_ids.contains(*id))
                        .map(str::to_string)
                        .collect()
                })
                .unwrap_or_default();

            if summary.is_empty() || ids.is_empty() {
                continue;
            }
            let normalized_type = if anchor_type == "BETWEEN_CAPSULES" && ids.len() >= 2 {
                "BETWEEN_CAPSULES".to_string()
            } else {
                "ON_CAPSULE".to_string()
            };
            let normalized_ids = if normalized_type == "BETWEEN_CAPSULES" {
                ids.into_iter().take(2).collect()
            } else {
                ids.into_iter().take(1).collect()
            };
            out.push(NewGapInput {
                anchor_type: normalized_type,
                anchor_capsule_ids: normalized_ids,
                gap_summary: summary.chars().take(14).collect(),
            });
        }
    }
    out
}

// ---- Multi-turn Ask-Only Interview ----

pub fn build_interview_start_messages(
    ctx: &TopicMinimalContext,
    target_capsule: &Capsule,
    gap_summary: Option<&str>,
    skipped_questions: &[String],
) -> Vec<ChatMessage> {
    let system = format!(
        "{}\n\n你是 FuWrite 的启发式采访者。\n铁律：\n1. 每次只提 1 个具体、平实、像熟人聊天的短问题（15~45 字），直接发问，不先夸奖、不垫话。\n2. 只问不代答！严禁替创作者编造观点、案例或直接写正文段落。\n3. 严禁重复 `skipped_questions` 里已问过的问题。\n4. 只返回纯 JSON：{{\"question\":\"...\"}}",
        OIL_TONE_INTERVIEW_CORE
    );

    let user = json!({
        "topic_title": ctx.topic.title,
        "target_capsule": target_capsule.raw_content,
        "gap_summary": gap_summary.unwrap_or(""),
        "other_capsules": ctx.capsules.iter().map(|c| &c.raw_content).collect::<Vec<_>>(),
        "skipped_questions": skipped_questions,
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

#[derive(Debug, Clone)]
pub struct InterviewFollowupOutput {
    pub is_resolved: bool,
    pub suggested_relation_in: Option<String>,
    pub suggested_relation_out: Option<String>,
    pub next_question: Option<String>,
}

pub fn build_interview_followup_messages(
    ctx: &TopicMinimalContext,
    target_capsule: &Capsule,
    turns: &[InterviewTurn],
    latest_answer: &str,
    current_round: i64,
    is_between_gap: bool,
) -> Vec<ChatMessage> {
    let history: Vec<serde_json::Value> = turns
        .iter()
        .map(|t| {
            json!({
                "round": t.round_no,
                "question": t.question_text,
                "answer": t.answer_text,
                "status": t.turn_status,
            })
        })
        .collect();

    let system = format!(
        "{}\n\n你是 FuWrite 的启发式采访者。创作者刚刚回答了你的追问，我们要把这条回答贴进画布并自动补接实线。\n规则：\n1. 给出贴切的关系词 `suggested_relation_in`（原卡 -> 新回答卡，2~6 字，优先用 preferred_relation_words）；如果是两卡断层，再给出 `suggested_relation_out`（新回答卡 -> 后卡）。\n2. 判断当前逻辑缺口是否已经补顺：若已足够顺畅或已达第 5 轮，置 `\"is_resolved\": true` 且 `\"next_question\": \"\"`。\n3. 若还可以自然再追问 1 步，置 `\"is_resolved\": false`，给 1 个简短、直白、不重复历史问题的追问（只问不代答，不先夸奖、不说「稳稳接住」「如果你愿意」，≤45 字）。\n4. 只返回纯 JSON：\n{{\"is_resolved\":false,\"suggested_relation_in\":\"举个例子\",\"suggested_relation_out\":\"因此\",\"next_question\":\"...\"}}",
        OIL_TONE_INTERVIEW_CORE
    );

    let user = json!({
        "topic_title": ctx.topic.title,
        "target_capsule": target_capsule.raw_content,
        "current_round": current_round,
        "max_rounds": 5,
        "is_between_gap": is_between_gap,
        "preferred_relation_words": ctx.preferred_rel_words,
        "history": history,
        "latest_answer": latest_answer,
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

pub fn parse_single_question(raw_output: &str) -> String {
    if let Some(val) = extract_json_value(raw_output) {
        if let Some(q) = val.get("question").and_then(|v| v.as_str()) {
            let trimmed = sanitize_question(q);
            if !trimmed.is_empty() {
                return trimmed;
            }
        }
    }
    let fallback = sanitize_question(raw_output);
    if fallback.is_empty() {
        "关于这一块，有没有一个你亲身遇到过的具体例子？".to_string()
    } else {
        fallback
    }
}

/// Guard against weak models ghostwriting multi-paragraph essays inside an interview bubble (OQ-001).
fn sanitize_question(raw: &str) -> String {
    let first_line = raw
        .trim()
        .lines()
        .map(str::trim)
        .find(|l| !l.is_empty())
        .unwrap_or("");
    first_line.chars().take(64).collect()
}

pub fn parse_interview_followup(raw_output: &str, reached_cap: bool) -> InterviewFollowupOutput {
    if let Some(val) = extract_json_value(raw_output) {
        let is_resolved = reached_cap
            || val
                .get("is_resolved")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
        let rel_in = val
            .get("suggested_relation_in")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string);
        let rel_out = val
            .get("suggested_relation_out")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string);
        let next_q = if is_resolved {
            None
        } else {
            val.get("next_question")
                .and_then(|v| v.as_str())
                .map(sanitize_question)
                .filter(|s| !s.is_empty())
        };
        return InterviewFollowupOutput {
            is_resolved,
            suggested_relation_in: rel_in,
            suggested_relation_out: rel_out,
            next_question: next_q,
        };
    }

    InterviewFollowupOutput {
        is_resolved: true,
        suggested_relation_in: None,
        suggested_relation_out: None,
        next_question: None,
    }
}

// ---- Long Capsule Non-destructive Split (> 80 chars) ----

pub fn build_split_messages(
    topic_title: &str,
    parent_capsule: &Capsule,
    existing_tags: &[String],
) -> Vec<ChatMessage> {
    let tags_hint = if existing_tags.is_empty() {
        "无（请起 2~4 字简洁中文名词标签）".to_string()
    } else {
        existing_tags.join("、")
    };

    let system = format!(
        r#"你是 FuWrite 的长胶囊原子拆解助手。
任务：把一条较长的灵感笔记按独立意思单元拆成几条可单独成卡的小胶囊。

规则：
1. 每条只讲一个意思（约 15–50 字），单独拿出来也能读懂。
2. 条数按原文长度定：80–150 字拆 2–3 条，150 字以上拆 3–5 条。
3. **只用原文已有的词和意思**：可以断句、删去多余连接词，但**严禁遗漏原文的核心信息**，也严禁扩写、编造新事实或加说教总结。
4. 按原文先后顺序排列，所有条目合起来覆盖原文全部信息。
5. 每条附带 1–2 个 2–4 字中文名词标签；**优先复用主题已有标签**：{tags_hint}，没有合适的再新起。
6. 只输出严格 JSON，不要解释或代码围栏：
{{"drafts":[{{"suggested_text":"...","suggested_tags":["..."]}}]}}

## 示例
输入：昨天试了一下把手机调成灰度模式，结果睡前刷视频的时间明显少了，而且晚上入睡也快了一些，看来彩色图标对注意力的影响确实不小。
输出：
{{"drafts":[{{"suggested_text":"昨天试了一下把手机调成灰度模式","suggested_tags":["手机","尝试"]}},{{"suggested_text":"结果睡前刷视频的时间明显少了","suggested_tags":["睡眠"]}},{{"suggested_text":"晚上入睡也快了一些","suggested_tags":["睡眠"]}},{{"suggested_text":"看来彩色图标对注意力的影响确实不小","suggested_tags":["注意力"]}}]}}"#
    );

    let user = json!({
        "topic_title": topic_title,
        "char_count": parent_capsule.char_count,
        "raw_content": parent_capsule.raw_content,
    })
    .to_string();

    vec![
        ChatMessage {
            role: "system".to_string(),
            content: system,
        },
        ChatMessage {
            role: "user".to_string(),
            content: user,
        },
    ]
}

pub fn parse_split_drafts(raw_output: &str) -> Vec<SplitDraftItem> {
    let Some(val) = extract_json_value(raw_output) else {
        return Vec::new();
    };
    let Some(arr) = val.get("drafts").and_then(|v| v.as_array()) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for item in arr.iter().take(5) {
        let text = item
            .get("suggested_text")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim();
        if text.is_empty() {
            continue;
        }
        let tags: Vec<String> = item
            .get("suggested_tags")
            .and_then(|v| v.as_array())
            .map(|a| {
                a.iter()
                    .filter_map(|x| x.as_str())
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .take(3)
                    .map(str::to_string)
                    .collect()
            })
            .unwrap_or_default();
        out.push(SplitDraftItem {
            id: format!("SD-{}", &Uuid::new_v4().simple().to_string()[..6]),
            suggested_text: text.to_string(),
            suggested_tags: tags,
        });
    }
    out
}
