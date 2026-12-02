use crate::ai::context::TopicMinimalContext;
use crate::ai::diff_guard::{
    attribute_markdown_to_spans, compute_4gram_overlap, compute_raw_retention_ratio,
    deterministic_concat_fallback, postprocess_markdown,
};
use crate::ai::humanizer_core::{
    build_writing_base_core, compute_style_anchor, scan_ai_flavor_hints, OIL_TONE_REFINE_CORE,
    PASS2_MINIMAL_EDIT_CORE,
};
use crate::ai::{
    call_chat_completions, extract_json_value, ChatCompletionRequest, ChatMessage,
};
use crate::error::{AppError, AppResult};
use crate::models::{Capsule, TextSpan};
use serde_json::json;
use std::collections::{HashMap, HashSet};
use uuid::Uuid;

#[derive(Debug, Clone)]
pub struct ArticleOutlineSection {
    pub heading: String,
    pub point: String,
    pub capsule_ids: Vec<String>,
}

#[derive(Debug, Clone)]
pub struct ArticleOutline {
    pub title: String,
    pub thesis: String,
    pub sections: Vec<ArticleOutlineSection>,
}

fn format_capsules_payload(ctx: &TopicMinimalContext, caps: &[&Capsule]) -> String {
    let items: Vec<serde_json::Value> = caps
        .iter()
        .enumerate()
        .map(|(i, c)| {
            let order = ctx.reading_order.get(&c.capsule_id).copied().unwrap_or(i + 1);
            let tags = ctx.capsule_tag_names(c);
            json!({
                "order": order,
                "capsule_id": c.capsule_id,
                "tags": tags,
                "raw_content": c.raw_content,
            })
        })
        .collect();
    serde_json::to_string_pretty(&items).unwrap_or_else(|_| "[]".to_string())
}

fn format_links_payload(ctx: &TopicMinimalContext) -> String {
    let items: Vec<serde_json::Value> = ctx
        .confirmed_links
        .iter()
        .map(|l| {
            json!({
                "source_capsule_id": l.source_capsule_id,
                "target_capsule_id": l.target_capsule_id,
                "relation_label": l.relation_label,
                "order_only": l.relation_label.trim().is_empty(),
            })
        })
        .collect();
    serde_json::to_string(&items).unwrap_or_else(|_| "[]".to_string())
}

/// Build pure-Markdown Pass 1 synthesis messages for CONCAT_ONLY, LIGHT_SMOOTH, or fallback FORMAL_ARTICLE.
pub fn build_article_messages(ctx: &TopicMinimalContext, style_tier: &str) -> (Vec<ChatMessage>, f32) {
    let style_anchor = compute_style_anchor(&ctx.capsules);
    let total_chars = ctx.total_capsule_chars().max(20);
    let topic_tags = ctx.topic_unique_tags();
    let tags_line = if topic_tags.is_empty() {
        "无".to_string()
    } else {
        topic_tags.join("、")
    };

    let all_refs: Vec<&Capsule> = ctx.capsules.iter().collect();
    let caps_block = format_capsules_payload(ctx, &all_refs);
    let links_block = format_links_payload(ctx);

    let (system, target_chars, temp) = match style_tier {
        "CONCAT_ONLY" => {
            let base = build_writing_base_core(
                "严格按 order 顺序，一条不落，不合并、不拆分核心意思",
                "只在意思明显转换处用空行分段，不加标题、列表和加粗",
            );
            let sys = format!(
                r#"{base}

## 本次任务：轻度顺句（改动最少的一档）
把下面的灵感胶囊按 `order` 顺序连成通顺的话。
允许做的三件事：
1. 补标点、统一中文标点；
2. 在相邻两句之间加不超过 10 个字的自然衔接（当 `order_only: true` 时直接顺接，不必硬加连接词）；
3. 删掉明显的卡顿或重复词。

其他都保持原样：词序、用词、人称、句子长短尽量不动。**绝不加标题、列表、加粗或引用块。**
输出字数与胶囊总字数基本相当，直接输出纯文本，不要任何说明或代码围栏。

## 示例
输入：
CP-01「最近开始用纸笔做计划」
CP-02「坚持了两周  感觉没那么焦虑了」
输出：
最近开始用纸笔做计划，坚持了两周，感觉没那么焦虑了。"#
            );
            (sys, total_chars, 0.28_f32)
        }
        "FORMAL_ARTICLE" => {
            let section_hint = if total_chars < 300 {
                "1–2 个 `## 小标题`"
            } else if total_chars <= 800 {
                "2–3 个 `## 小标题`"
            } else {
                "3–4 个 `## 小标题`"
            };
            let base = build_writing_base_core(
                "允许打破画布顺序，按读者最容易理解的逻辑重组（连线仅作参考）",
                "每段 80–180 字，段与段之间空一行；遇到 2 条及以上并列原因、缺陷、对比或步骤时自然使用 `- ` 或 `1. ` 列表；对核心判断或列表项领起词适度使用 `**加粗**`",
            );
            let sys = format!(
                r#"{base}

## 本次任务：输出文章（单篇完整成文）
基于全部灵感胶囊写一篇自然、易读、结构清晰的完整中文文章：
1. 开头用 1 个 `# 主标题`（6–14 字，直白说清主题，不用冒号长句），正文根据篇幅拆分 {section_hint}；
2. 每条胶囊的核心信息都必须落进正文，不能遗漏；
3. 合理使用分段空行、并列列表、适度 `**重点加粗**`（有重点才加，不硬凑每段必加）及可选的 `> ` 引用块；
4. 直接输出纯 Markdown 文章，不要加代码围栏或任何解释说明。"#
            );
            (sys, ((total_chars as f32 * 1.5).round() as usize).max(160), 0.48_f32)
        }
        _ => {
            // LIGHT_SMOOTH -> UI: 输出段落 (default)
            let base = build_writing_base_core(
                "严格按 order 顺序组织，每条胶囊的核心信息都要写到",
                "每段 80–180 字，段与段之间空一行；遇到 2 条及以上并列原因、问题、要点或步骤时自然使用 `- ` 或 `1. ` 列表；对核心判断或列表项领起词适度使用 `**加粗**`",
            );
            let sys = format!(
                r#"{base}

## 本次任务：输出段落（中等润色档）
把下面的胶囊按 `order` 顺序整理成几段逻辑通顺、读起来自然的正文。
允许做的：
- 调整语序，拆开或合并长短句，补自然过渡（`order_only: true` 时顺接即可）；
- 把生硬的措辞换成平常自然的说法，同时尽量保留作者的关键词与语气；
- 当出现 2 条及以上并列原因、问题、案例或步骤时，用 `- ` 或 `1. ` 列表把逻辑写清楚，并用 `**重点**` 标出核心词。

不做的：
- 不新增事实、例子、数据；
- 不加 `# ` 整篇大标题。
成稿字数约为胶囊总字数的 1.1–1.4 倍。直接输出纯 Markdown 正文，不要代码围栏或说明。

## 示例
输入：
CP-01「之前做周计划都用 App，提醒弹出来就直接划掉」
CP-02「后来换成纸笔，写在一张卡片上，贴在显示器边上」
CP-03「两周下来好处很明显：每天该做的事基本都做了，晚上也不用反复想明天干什么，睡得快了不少」
输出：
之前做周计划都用 App，提醒弹出来我就直接划掉了。后来换成纸笔，写在一张卡片上贴在显示器边上。

两周下来，好处很明显：

- **执行更稳**：每天该做的事基本都做了。
- **睡前更轻松**：晚上也不用反复想明天干什么，睡得快了不少。"#
            );
            (sys, ((total_chars as f32 * 1.25).round() as usize).max(total_chars), 0.40_f32)
        }
    };

    let user = format!(
        "【成文背景】\n- 主题：{}\n- 主题标签：{}\n- 胶囊数量：{} 条（共约 {} 字）\n- 目标篇幅：约 {} 字\n\n【原话口吻锚点】\n{}\n\n【输入说明】\n下方 `capsules` 按推荐阅读序排列；`confirmed_links` 表示已确认连线，其中 `order_only: true` 仅代表先后顺序。\n\n【灵感胶囊】\n{}\n\n【已确认连线】\n{}",
        ctx.topic.title,
        tags_line,
        ctx.capsules.len(),
        total_chars,
        target_chars,
        style_anchor,
        caps_block,
        links_block
    );

    (
        vec![
            ChatMessage {
                role: "system".to_string(),
                content: system,
            },
            ChatMessage {
                role: "user".to_string(),
                content: user,
            },
        ],
        temp,
    )
}

/// Step 1 of Quality-First FORMAL_ARTICLE: build structured Outline JSON messages (json_mode = true).
pub fn build_outline_messages(ctx: &TopicMinimalContext) -> Vec<ChatMessage> {
    let total_chars = ctx.total_capsule_chars().max(20);
    let section_range = if total_chars < 300 {
        "1–2 节"
    } else if total_chars <= 800 {
        "2–3 节"
    } else {
        "3–4 节"
    };
    let topic_tags = ctx.topic_unique_tags();
    let tags_line = if topic_tags.is_empty() {
        "无".to_string()
    } else {
        topic_tags.join("、")
    };

    let all_refs: Vec<&Capsule> = ctx.capsules.iter().collect();
    let caps_block = format_capsules_payload(ctx, &all_refs);
    let links_block = format_links_payload(ctx);

    let system = format!(
        r#"你要为一篇中文文章列大纲，素材是创作者的灵感胶囊。

步骤与硬规则：
1. 用一句话概括这些胶囊合起来想说的核心意思（`thesis`），只能概括胶囊里已有的观点，不编造新结论。
2. 将胶囊分成 {section_range}，每组是一个小节；语义相近的归到同一节，**每条胶囊 ID 必须至少出现在一个小节的 `capsule_ids` 中（0 遗漏）**。
3. 按读者理解这件事的自然顺序排列小节，不必拘泥于画布原有顺序（连线仅作参考）。
4. 主标题 `title` 与各小标题 `heading` 控制在 6–14 字，直白说清内容，不用冒号长句，不加 Emoji。

只输出严格 JSON 对象，不要任何解释：
{{"title":"...","thesis":"...","sections":[{{"heading":"...","point":"这一节要讲清的一句话","capsule_ids":["CP-..."]}}]}}

## 示例
输入胶囊：
CP-01「纸笔做计划两周了」
CP-02「App 提醒我基本都会划掉」
CP-03「卡片贴在显示器边上，一抬眼就能看到」
CP-04「晚上不再反复想明天的事，睡得快了」
CP-05「缺点是改动麻烦，划掉了要重写」
输出：
{{"title":"换纸笔做计划两周后","thesis":"把计划从 App 换成纸笔贴在显示器旁后，执行更稳、睡得更好，但改动略麻烦","sections":[{{"heading":"为什么不用 App 了","point":"App 的提醒容易被划掉，计划等于没看","capsule_ids":["CP-01","CP-02"]}},{{"heading":"纸笔怎么放才管用","point":"把卡片贴在抬眼就能看到的位置，比弹窗有效","capsule_ids":["CP-03"]}},{{"heading":"两周后的变化和麻烦","point":"睡得更快了，但计划改动时需要重写","capsule_ids":["CP-04","CP-05"]}}]}}"#
    );

    let user = format!(
        "主题：{}\n标签：{}\n胶囊总字数：约 {} 字\n\n灵感胶囊：\n{}\n\n画布参考连线：\n{}",
        ctx.topic.title, tags_line, total_chars, caps_block, links_block
    );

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

fn content_char_set(text: &str) -> HashSet<char> {
    text.chars()
        .filter(|c| {
            !c.is_whitespace()
                && !matches!(
                    c,
                    '，' | '。' | '、' | '；' | '：' | '！' | '？' | ',' | '.' | ';' | ':' | '!' | '?' | '#' | '*' | '-'
                )
        })
        .collect()
}

/// Sanitize a single written section: strip conversational preambles and any stray leading `#`/`##`/`###`
/// heading lines, then prepend the authoritative `## {heading}` from the outline.
pub fn clean_section_markdown(raw: &str, heading: &str) -> String {
    let cleaned = postprocess_markdown(raw);
    if cleaned.is_empty() {
        return String::new();
    }

    let mut lines: Vec<&str> = cleaned.lines().collect();
    while let Some(&first) = lines.first() {
        let t = first.trim();
        if t.is_empty() {
            lines.remove(0);
            continue;
        }
        let is_preamble = t.chars().count() <= 40
            && (t.starts_with("好的")
                || t.starts_with("当然")
                || t.starts_with("以下是")
                || t.starts_with("下面是")
                || t.starts_with("为您")
                || t.starts_with("为你"));
        if is_preamble || t.starts_with("# ") || t.starts_with("## ") || t.starts_with("### ") {
            lines.remove(0);
            continue;
        }
        break;
    }

    let body = lines.join("\n").trim().to_string();
    if body.is_empty() {
        return String::new();
    }
    postprocess_markdown(&format!("## {}\n\n{}", heading.trim(), body))
}

/// Parse outline JSON, deduplicate cross-section `capsule_ids`, and enforce 100% capsule coverage
/// locally by assigning any omitted capsule to the most lexically similar section (tie-break: fewest capsules).
pub fn parse_and_repair_outline(raw_output: &str, ctx: &TopicMinimalContext) -> Option<ArticleOutline> {
    let val = extract_json_value(raw_output)?;
    let valid_ids: HashSet<&str> = ctx.capsules.iter().map(|c| c.capsule_id.as_str()).collect();
    let cap_by_id: HashMap<&str, &Capsule> = ctx
        .capsules
        .iter()
        .map(|c| (c.capsule_id.as_str(), c))
        .collect();

    let title = val
        .get("title")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(&ctx.topic.title)
        .to_string();
    let thesis = val
        .get("thesis")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("")
        .to_string();

    let arr = val.get("sections")?.as_array()?;
    let mut sections: Vec<ArticleOutlineSection> = Vec::new();
    let mut covered: HashSet<String> = HashSet::new();

    for item in arr.iter().take(4) {
        let heading = item
            .get("heading")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .unwrap_or("")
            .trim_start_matches('#')
            .trim()
            .to_string();
        let point = item
            .get("point")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .unwrap_or("")
            .to_string();
        let mut ids: Vec<String> = Vec::new();
        if let Some(a) = item.get("capsule_ids").and_then(|v| v.as_array()) {
            for x in a {
                if let Some(id) = x.as_str().map(str::trim) {
                    if valid_ids.contains(id) && covered.insert(id.to_string()) {
                        ids.push(id.to_string());
                    }
                }
            }
        }

        if heading.is_empty() || ids.is_empty() {
            continue;
        }
        sections.push(ArticleOutlineSection {
            heading,
            point,
            capsule_ids: ids,
        });
    }

    if sections.is_empty() {
        return None;
    }

    // Locally repair any omitted capsules by picking the section with highest lexical overlap
    // (heading + point + assigned capsules), breaking ties by fewest assigned capsules.
    for cap in &ctx.capsules {
        if !covered.contains(&cap.capsule_id) {
            let cap_chars = content_char_set(&cap.raw_content);
            let mut best_idx = 0usize;
            let mut best_score: Option<(usize, std::cmp::Reverse<usize>)> = None;

            for (idx, sec) in sections.iter().enumerate() {
                let mut sec_text = format!("{} {}", sec.heading, sec.point);
                for cid in &sec.capsule_ids {
                    if let Some(c) = cap_by_id.get(cid.as_str()) {
                        sec_text.push(' ');
                        sec_text.push_str(&c.raw_content);
                    }
                }
                let sec_chars = content_char_set(&sec_text);
                let overlap = cap_chars.intersection(&sec_chars).count();
                let candidate = (overlap, std::cmp::Reverse(sec.capsule_ids.len()));
                if best_score.map_or(true, |cur| candidate > cur) {
                    best_score = Some(candidate);
                    best_idx = idx;
                }
            }
            sections[best_idx].capsule_ids.push(cap.capsule_id.clone());
            covered.insert(cap.capsule_id.clone());
        }
    }

    Some(ArticleOutline {
        title,
        thesis,
        sections,
    })
}

/// Step 2 of Quality-First FORMAL_ARTICLE: write one section cleanly in pure Markdown,
/// carrying the full outline & previous section's ending for zero-seam coherence.
pub fn build_section_write_messages(
    ctx: &TopicMinimalContext,
    outline: &ArticleOutline,
    section_idx: usize,
    section_caps: &[&Capsule],
    prev_section_tail: Option<&str>,
    target_section_chars: usize,
) -> Vec<ChatMessage> {
    let sec = &outline.sections[section_idx];
    let style_anchor = compute_style_anchor(&ctx.capsules);
    let outline_headings: Vec<String> = outline
        .sections
        .iter()
        .enumerate()
        .map(|(i, s)| {
            if i == section_idx {
                format!("{}. {}（当前要写这节）", i + 1, s.heading)
            } else {
                format!("{}. {}", i + 1, s.heading)
            }
        })
        .collect();

    let base = build_writing_base_core(
        "小节内胶囊按本节最顺畅的逻辑组织",
        "每段 80–180 字，段与段之间空一行；本节出现 2 条及以上并列原因、缺陷、对比或步骤时自然使用 `- ` 或 `1. ` 列表；对核心判断或列表项领起词适度使用 `**加粗**`",
    );

    let system = format!(
        r#"{base}

## 本次任务：撰写文章的其中一节
要求：
1. 第一行直接写 `## {heading}`，空一行后进入正文（首句不要复读小标题）。
2. 本节分配到的每一条胶囊的核心信息都要写到，尽量保留作者原话里的关键词与语气，不编造胶囊外的新事实。
3. 若提供了「上一节末尾」，自然承接语气但不重复上一节已经讲过的内容，也不写“前面我们讲了……接下来看看……”类串场废话。
4. 目标篇幅约 {target_section_chars} 字；核心观点可酌情用 `> ` 引用块突出。
5. 直接输出本节纯 Markdown 文本，不要主标题 `#`，不要代码围栏或额外说明。"#,
        heading = sec.heading,
        target_section_chars = target_section_chars
    );

    let prev_block = match prev_section_tail {
        Some(tail) if !tail.trim().is_empty() => {
            format!("\n【上一节末尾（仅供衔接语境，严禁重复）】\n{}\n", tail.trim())
        }
        _ => String::new(),
    };

    let user = format!(
        "【全文信息】\n- 主标题：{}\n- 核心主旨：{}\n- 全文小节结构：\n  {}\n\n【原话口吻锚点】\n{}\n{}\n【本节目标】\n- 小标题：{}\n- 本节要讲清：{}\n\n【本节灵感胶囊】\n{}",
        outline.title,
        outline.thesis,
        outline_headings.join("\n  "),
        style_anchor,
        prev_block,
        sec.heading,
        sec.point,
        format_capsules_payload(ctx, section_caps)
    );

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

/// Build Minimal-Edit Pass 2 messages (pure Markdown in, pure Markdown out).
pub fn build_polish_pass_messages(
    ctx: &TopicMinimalContext,
    style_tier: &str,
    first_pass_markdown: &str,
    lint_hints: &[String],
) -> Vec<ChatMessage> {
    let style_anchor = compute_style_anchor(&ctx.capsules);
    let all_refs: Vec<&Capsule> = ctx.capsules.iter().collect();
    let orig_caps = format_capsules_payload(ctx, &all_refs);

    let tier_note = if style_tier == "FORMAL_ARTICLE" {
        "当前档位：输出文章（保留 `#` 主标题、`##` 小标题、空行、列表与 `**加粗**`）。"
    } else {
        "当前档位：输出段落（保持原始顺序，不加 `#` 大标题，保留原有空行、列表与 `**加粗**`）。"
    };

    let lint_section = if lint_hints.is_empty() {
        "本地扫描未命中明显黑话；请只微调朗读起来略生硬的个别句子，其余原样保留。".to_string()
    } else {
        format!(
            "本地扫描命中的 AI 味问题清单（请定点修改这些位置，清单外通顺句子尽量不动）：\n- {}",
            lint_hints.join("\n- ")
        )
    };

    let user = format!(
        "{}\n\n【原话口吻锚点】\n{}\n\n{}\n\n【原始素材（灵感胶囊，仅作事实边界核对）】\n{}\n\n【初稿（请做最小改动，直接输出改好的纯 Markdown 全文）】\n{}",
        tier_note, style_anchor, lint_section, orig_caps, first_pass_markdown
    );

    vec![
        ChatMessage {
            role: "system".to_string(),
            content: PASS2_MINIMAL_EDIT_CORE.to_string(),
        },
        ChatMessage {
            role: "user".to_string(),
            content: user,
        },
    ]
}

#[derive(Debug, Clone)]
pub struct SynthesisPipelineOutput {
    pub spans: Vec<TextSpan>,
    pub used_concat_fallback: bool,
    pub retried_low_temp: bool,
    pub pass2_fallback: bool,
    pub latency_ms: i64,
}

/// Complete F005/PSD-013 Pure-Markdown Synthesis Pipeline:
/// - `CONCAT_ONLY` (轻度顺句): Pure Markdown Pass 1 -> local attribution -> >= 75% USER_RAW floor (with proper assistant-history retry -> local fallback).
/// - `LIGHT_SMOOTH` (输出段落): Pure Markdown Pass 1 -> postprocess -> local tone_lint -> Mandatory Minimal-Edit Pass 2 -> postprocess -> local attribution.
/// - `FORMAL_ARTICLE` (输出文章, Quality-First): Step 1 Outline JSON (100% local capsule coverage repair) -> Step 2 Sequential Section Writing -> postprocess -> local tone_lint -> Mandatory Minimal-Edit Pass 2 -> postprocess -> local attribution.
pub async fn run_article_synthesis_pipeline(
    ctx: &TopicMinimalContext,
    style_tier: &str,
    base_url: &str,
    model_name: &str,
    api_key: &str,
    timeout_sec: u64,
) -> AppResult<SynthesisPipelineOutput> {
    let mut total_latency = 0i64;

    // ---- Tier 1: CONCAT_ONLY (轻度顺句) ----
    if style_tier == "CONCAT_ONLY" {
        let (messages, temp) = build_article_messages(ctx, "CONCAT_ONLY");
        let req = ChatCompletionRequest {
            base_url: base_url.to_string(),
            api_key: api_key.to_string(),
            model_name: model_name.to_string(),
            messages: messages.clone(),
            temperature: temp,
            max_tokens: None,
            timeout_sec,
            json_mode: false,
        };
        let resp = call_chat_completions(&req, "ERR-AR-004").await?;
        total_latency += resp.latency_ms;

        let md1 = postprocess_markdown(&resp.content);
        let spans1 = attribute_markdown_to_spans(&md1, &ctx.capsules);
        if !spans1.is_empty() && compute_raw_retention_ratio(&spans1, &ctx.capsules) >= 0.75 {
            return Ok(SynthesisPipelineOutput {
                spans: spans1,
                used_concat_fallback: false,
                retried_low_temp: false,
                pass2_fallback: false,
                latency_ms: total_latency,
            });
        }

        // Identify which capsules lost too many original characters so retry is specific and grounded
        let retained_ids: HashSet<&str> = spans1
            .iter()
            .filter(|s| s.origin_type == "USER_RAW")
            .filter_map(|s| s.source_capsule_id.as_deref())
            .collect();
        let missing_hints: Vec<String> = ctx
            .capsules
            .iter()
            .filter(|c| !retained_ids.contains(c.capsule_id.as_str()))
            .map(|c| format!("{}（「{}」）", c.capsule_id, c.raw_content.trim()))
            .collect();
        let missing_note = if missing_hints.is_empty() {
            "请原样保留每条胶囊的原话措辞，只在句间补标点和极短过渡。".to_string()
        } else {
            format!(
                "以下胶囊的原话改动过多或被遗漏，请原样保留其措辞：{}",
                missing_hints.join("；")
            )
        };

        let mut retry_msgs = messages;
        retry_msgs.push(ChatMessage {
            role: "assistant".to_string(),
            content: resp.content,
        });
        retry_msgs.push(ChatMessage {
            role: "user".to_string(),
            content: format!(
                "注意：上一次输出改动过多。轻度顺句档必须尽量原样保留创作者原话，只做标点整理与不超过 10 字的句间衔接。{} 直接输出修改后的纯文本。",
                missing_note
            ),
        });

        let retry_req = ChatCompletionRequest {
            base_url: base_url.to_string(),
            api_key: api_key.to_string(),
            model_name: model_name.to_string(),
            messages: retry_msgs,
            temperature: 0.20,
            max_tokens: None,
            timeout_sec,
            json_mode: false,
        };
        let retry_resp = call_chat_completions(&retry_req, "ERR-AR-004").await?;
        total_latency += retry_resp.latency_ms;

        let md2 = postprocess_markdown(&retry_resp.content);
        let spans2 = attribute_markdown_to_spans(&md2, &ctx.capsules);
        if !spans2.is_empty() && compute_raw_retention_ratio(&spans2, &ctx.capsules) >= 0.75 {
            return Ok(SynthesisPipelineOutput {
                spans: spans2,
                used_concat_fallback: false,
                retried_low_temp: true,
                pass2_fallback: false,
                latency_ms: total_latency,
            });
        }

        let fallback_spans = deterministic_concat_fallback(&ctx.capsules, &ctx.confirmed_links);
        return Ok(SynthesisPipelineOutput {
            spans: fallback_spans,
            used_concat_fallback: true,
            retried_low_temp: true,
            pass2_fallback: false,
            latency_ms: total_latency,
        });
    }

    // ---- Tier 2 (LIGHT_SMOOTH) & Tier 3 (FORMAL_ARTICLE): Generate Pure-Markdown Pass 1 Draft ----
    let pass1_markdown = if style_tier == "FORMAL_ARTICLE" {
        // Quality-First Step 1: Structured Outline JSON (with local 100% capsule coverage repair)
        let outline_req = ChatCompletionRequest {
            base_url: base_url.to_string(),
            api_key: api_key.to_string(),
            model_name: model_name.to_string(),
            messages: build_outline_messages(ctx),
            temperature: 0.35,
            max_tokens: None,
            timeout_sec,
            json_mode: true,
        };
        let outline_resp = call_chat_completions(&outline_req, "ERR-AR-004").await?;
        total_latency += outline_resp.latency_ms;

        if let Some(outline) = parse_and_repair_outline(&outline_resp.content, ctx) {
            let cap_by_id: HashMap<&str, &Capsule> = ctx
                .capsules
                .iter()
                .map(|c| (c.capsule_id.as_str(), c))
                .collect();
            let total_target = ((ctx.total_capsule_chars() as f32 * 1.55).round() as usize).max(180);
            let per_sec_target = (total_target / outline.sections.len().max(1)).max(90);

            // Quality-First Step 2: Sequential section-by-section pure Markdown writing
            // with per-section retry & local capsule fallback so 0 capsules are dropped and
            // earlier completed sections are never discarded if one section times out.
            let mut rendered_sections: Vec<String> = Vec::with_capacity(outline.sections.len());
            let mut prev_tail: Option<String> = None;
            let mut llm_succeeded_sections = 0usize;

            for (sec_idx, sec) in outline.sections.iter().enumerate() {
                let sec_caps: Vec<&Capsule> = sec
                    .capsule_ids
                    .iter()
                    .filter_map(|id| cap_by_id.get(id.as_str()).copied())
                    .collect();
                let sec_msgs = build_section_write_messages(
                    ctx,
                    &outline,
                    sec_idx,
                    &sec_caps,
                    prev_tail.as_deref(),
                    per_sec_target,
                );
                let sec_req = ChatCompletionRequest {
                    base_url: base_url.to_string(),
                    api_key: api_key.to_string(),
                    model_name: model_name.to_string(),
                    messages: sec_msgs.clone(),
                    temperature: 0.48,
                    max_tokens: None,
                    timeout_sec,
                    json_mode: false,
                };

                let mut sec_md = match call_chat_completions(&sec_req, "ERR-AR-004").await {
                    Ok(sec_resp) => {
                        total_latency += sec_resp.latency_ms;
                        clean_section_markdown(&sec_resp.content, &sec.heading)
                    }
                    Err(_) => String::new(),
                };

                // Retry failed/empty section once at lower temperature before falling back locally
                if sec_md.is_empty() {
                    let retry_req = ChatCompletionRequest {
                        base_url: base_url.to_string(),
                        api_key: api_key.to_string(),
                        model_name: model_name.to_string(),
                        messages: sec_msgs,
                        temperature: 0.35,
                        max_tokens: None,
                        timeout_sec,
                        json_mode: false,
                    };
                    if let Ok(retry_resp) = call_chat_completions(&retry_req, "ERR-AR-004").await {
                        total_latency += retry_resp.latency_ms;
                        sec_md = clean_section_markdown(&retry_resp.content, &sec.heading);
                    }
                }

                if !sec_md.is_empty() {
                    llm_succeeded_sections += 1;
                } else if !sec_caps.is_empty() {
                    // Preserve every capsule in this section locally instead of silently dropping it
                    let fallback_body = sec_caps
                        .iter()
                        .map(|c| c.raw_content.trim())
                        .filter(|s| !s.is_empty())
                        .collect::<Vec<_>>()
                        .join("\n\n");
                    if !fallback_body.is_empty() {
                        sec_md = postprocess_markdown(&format!("## {}\n\n{}", sec.heading, fallback_body));
                    }
                }

                if !sec_md.is_empty() {
                    let tail_chars: Vec<char> = sec_md.chars().collect();
                    let tail_start = tail_chars.len().saturating_sub(140);
                    prev_tail = Some(tail_chars[tail_start..].iter().collect());
                    rendered_sections.push(sec_md);
                }
            }

            if llm_succeeded_sections > 0 && !rendered_sections.is_empty() {
                postprocess_markdown(&format!(
                    "# {}\n\n{}",
                    outline.title,
                    rendered_sections.join("\n\n")
                ))
            } else {
                // Fallback to single-pass FORMAL_ARTICLE if all sections failed LLM generation
                let (msgs, temp) = build_article_messages(ctx, "FORMAL_ARTICLE");
                let req = ChatCompletionRequest {
                    base_url: base_url.to_string(),
                    api_key: api_key.to_string(),
                    model_name: model_name.to_string(),
                    messages: msgs,
                    temperature: temp,
                    max_tokens: None,
                    timeout_sec,
                    json_mode: false,
                };
                let resp = call_chat_completions(&req, "ERR-AR-004").await?;
                total_latency += resp.latency_ms;
                postprocess_markdown(&resp.content)
            }
        } else {
            // Outline JSON didn't parse -> gracefully fall back to single-pass pure Markdown
            let (msgs, temp) = build_article_messages(ctx, "FORMAL_ARTICLE");
            let req = ChatCompletionRequest {
                base_url: base_url.to_string(),
                api_key: api_key.to_string(),
                model_name: model_name.to_string(),
                messages: msgs,
                temperature: temp,
                max_tokens: None,
                timeout_sec,
                json_mode: false,
            };
            let resp = call_chat_completions(&req, "ERR-AR-004").await?;
            total_latency += resp.latency_ms;
            postprocess_markdown(&resp.content)
        }
    } else {
        // LIGHT_SMOOTH (输出段落) Pass 1
        let (messages, temp) = build_article_messages(ctx, "LIGHT_SMOOTH");
        let req = ChatCompletionRequest {
            base_url: base_url.to_string(),
            api_key: api_key.to_string(),
            model_name: model_name.to_string(),
            messages,
            temperature: temp,
            max_tokens: None,
            timeout_sec,
            json_mode: false,
        };
        let resp = call_chat_completions(&req, "ERR-AR-004").await?;
        total_latency += resp.latency_ms;
        postprocess_markdown(&resp.content)
    };

    if pass1_markdown.trim().is_empty() {
        return Err(AppError::new("ERR-AR-004", "模型未返回有效成文内容，请重试"));
    }

    // ---- Mandatory Minimal-Edit Pass 2 (oil-tone + local 34-rule scan_ai_flavor_hints) ----
    let lint_hints = scan_ai_flavor_hints(&pass1_markdown);
    let polish_msgs = build_polish_pass_messages(ctx, style_tier, &pass1_markdown, &lint_hints);
    let polish_req = ChatCompletionRequest {
        base_url: base_url.to_string(),
        api_key: api_key.to_string(),
        model_name: model_name.to_string(),
        messages: polish_msgs,
        temperature: 0.35,
        max_tokens: None,
        timeout_sec,
        json_mode: false,
    };

    let (final_markdown, pass2_fallback) = match call_chat_completions(&polish_req, "ERR-AR-004").await
    {
        Ok(polish_resp) => {
            total_latency += polish_resp.latency_ms;
            let cleaned = postprocess_markdown(&polish_resp.content);
            // Local 4-gram overlap guard (Audit 1.4): reject Pass 2 if it over-rewrote Pass 1 (< 0.58 overlap)
            if cleaned.trim().is_empty() || compute_4gram_overlap(&pass1_markdown, &cleaned) < 0.58 {
                (pass1_markdown, true)
            } else {
                (cleaned, false)
            }
        }
        Err(_) => (pass1_markdown, true),
    };

    let final_spans = attribute_markdown_to_spans(&final_markdown, &ctx.capsules);
    Ok(SynthesisPipelineOutput {
        spans: final_spans,
        used_concat_fallback: false,
        retried_low_temp: false,
        pass2_fallback,
        latency_ms: total_latency,
    })
}

// ---- F006 Sandwich Protocol Local Span & Range Refinement ----

pub fn build_sandwich_refine_messages(
    prev_context: &str,
    target_text: &str,
    next_context: &str,
    instruction: &str,
) -> Vec<ChatMessage> {
    let prev_chars: Vec<char> = prev_context.chars().collect();
    let prev_slice: String = if prev_chars.len() > 200 {
        prev_chars[prev_chars.len() - 200..].iter().collect()
    } else {
        prev_context.to_string()
    };
    let next_slice: String = next_context.chars().take(200).collect();

    let user = format!(
        "<PREV>{}</PREV>\n<TARGET>{}</TARGET>\n<NEXT>{}</NEXT>\n<INSTRUCTION>{}</INSTRUCTION>\n\n请严格按照 <INSTRUCTION> 的要求改写 <TARGET> 中的内容，仅输出改写后的纯文本。",
        prev_slice, target_text, next_slice, instruction
    );

    vec![
        ChatMessage {
            role: "system".to_string(),
            content: OIL_TONE_REFINE_CORE.to_string(),
        },
        ChatMessage {
            role: "user".to_string(),
            content: user,
        },
    ]
}

/// Run sandwich refinement with automatic retry (temperature 0.62) if the model echoes back unchanged text.
pub async fn run_sandwich_refine(
    base_url: &str,
    api_key: &str,
    model_name: &str,
    timeout_sec: u64,
    prev_ctx: &str,
    target_text: &str,
    next_ctx: &str,
    instruction: &str,
) -> AppResult<(String, i64)> {
    let messages = build_sandwich_refine_messages(prev_ctx, target_text, next_ctx, instruction);
    let req = ChatCompletionRequest {
        base_url: base_url.to_string(),
        api_key: api_key.to_string(),
        model_name: model_name.to_string(),
        messages: messages.clone(),
        temperature: 0.50,
        max_tokens: None,
        timeout_sec,
        json_mode: false,
    };

    let resp = call_chat_completions(&req, "ERR-AR-004").await?;
    let mut total_latency = resp.latency_ms;
    let cleaned = clean_refined_output(&resp.content, target_text, prev_ctx, next_ctx);

    if !cleaned.trim().is_empty() && cleaned.trim() != target_text.trim() {
        return Ok((cleaned, total_latency));
    }

    // Auto-retry once at calibrated temperature 0.62 when model echoed back identical/empty text
    let mut retry_msgs = messages;
    retry_msgs.push(ChatMessage {
        role: "assistant".to_string(),
        content: resp.content,
    });
    retry_msgs.push(ChatMessage {
        role: "user".to_string(),
        content: format!(
            "注意：你刚才返回的内容为空或与原句完全一样，没有发生修改。请务必按用户要求「{}」对 <TARGET> 做出清晰改写，不要原样照搬，直接输出改写后的文本。",
            instruction
        ),
    });

    let retry_req = ChatCompletionRequest {
        base_url: base_url.to_string(),
        api_key: api_key.to_string(),
        model_name: model_name.to_string(),
        messages: retry_msgs,
        temperature: 0.62,
        max_tokens: None,
        timeout_sec,
        json_mode: false,
    };

    let retry_resp = call_chat_completions(&retry_req, "ERR-AR-004").await?;
    total_latency += retry_resp.latency_ms;
    let retry_cleaned = clean_refined_output(&retry_resp.content, target_text, prev_ctx, next_ctx);

    if retry_cleaned.trim().is_empty() {
        return Err(AppError::new("ERR-AR-004", "模型未返回有效微调文本，已保留原句"));
    }
    if retry_cleaned.trim() == target_text.trim() {
        return Err(AppError::new(
            "ERR-AR-004",
            "模型返回的内容与原文相同，请尝试更具体的修改建议",
        ));
    }

    Ok((retry_cleaned, total_latency))
}

/// Replace an arbitrary Unicode-char range `[start_char, end_char)` across `TextSpan[]`
/// with a single AI_BRIDGE replacement span while preserving untouched prefix/suffix spans.
pub fn splice_spans_by_char_range(
    spans: &[TextSpan],
    start_char: usize,
    end_char: usize,
    replacement: &str,
) -> AppResult<(Vec<TextSpan>, String, usize, usize)> {
    let total_chars: usize = spans.iter().map(|s| s.content.chars().count()).sum();
    if start_char >= end_char || end_char > total_chars {
        return Err(AppError::new("ERR-AR-007", "选区范围无效，请重新划选"));
    }

    let new_span_id = format!("SP-{}", &Uuid::new_v4().simple().to_string()[..8]);
    let mut out: Vec<TextSpan> = Vec::with_capacity(spans.len() + 2);
    let mut cursor = 0usize;
    let mut inserted = false;

    for s in spans {
        let chars: Vec<char> = s.content.chars().collect();
        let span_start = cursor;
        let span_end = cursor + chars.len();
        cursor = span_end;

        if span_end <= start_char || span_start >= end_char {
            out.push(s.clone());
            continue;
        }

        let has_before = start_char > span_start;
        let has_after = end_char < span_end;

        if has_before {
            let before_text: String = chars[..(start_char - span_start)].iter().collect();
            if !before_text.is_empty() {
                out.push(TextSpan {
                    span_id: s.span_id.clone(),
                    seq_no: 0,
                    content: before_text,
                    origin_type: s.origin_type.clone(),
                    source_capsule_id: s.source_capsule_id.clone(),
                });
            }
        }

        if !inserted {
            let exact_single_span = span_start == start_char && span_end == end_char;
            out.push(TextSpan {
                span_id: new_span_id.clone(),
                seq_no: 0,
                content: replacement.to_string(),
                origin_type: "AI_BRIDGE".to_string(),
                source_capsule_id: if exact_single_span {
                    s.source_capsule_id.clone()
                } else {
                    None
                },
            });
            inserted = true;
        }

        if has_after {
            let after_text: String = chars[(end_char - span_start)..].iter().collect();
            if !after_text.is_empty() {
                let suffix_id = if has_before {
                    format!("SP-{}", &Uuid::new_v4().simple().to_string()[..8])
                } else {
                    s.span_id.clone()
                };
                out.push(TextSpan {
                    span_id: suffix_id,
                    seq_no: 0,
                    content: after_text,
                    origin_type: s.origin_type.clone(),
                    source_capsule_id: s.source_capsule_id.clone(),
                });
            }
        }
    }

    for (i, s) in out.iter_mut().enumerate() {
        s.seq_no = (i + 1) as i64;
    }

    let new_end_char = start_char + replacement.chars().count();
    Ok((out, new_span_id, start_char, new_end_char))
}

pub fn clean_refined_output(raw_model_out: &str, orig_target: &str, prev_ctx: &str, next_ctx: &str) -> String {
    let leading_nl: String = orig_target.chars().take_while(|&c| c == '\n').collect();
    let trailing_nl: String = orig_target
        .chars()
        .rev()
        .take_while(|&c| c == '\n')
        .collect::<String>()
        .chars()
        .rev()
        .collect();

    let mut s = raw_model_out.trim().to_string();
    for tag in ["<TARGET>", "</TARGET>", "<PREV>", "</PREV>", "<NEXT>", "</NEXT>"] {
        s = s.replace(tag, "");
    }
    s = s.trim().to_string();

    let quote_pairs = [('"', '"'), ('“', '”'), ('「', '」'), ('\'', '\'')];
    for (open_q, close_q) in quote_pairs {
        let orig_t = orig_target.trim();
        if !orig_t.starts_with(open_q) && s.starts_with(open_q) && s.ends_with(close_q) && s.chars().count() >= 2 {
            let chars: Vec<char> = s.chars().collect();
            s = chars[1..chars.len() - 1].iter().collect();
        }
    }

    let prev_tail: String = prev_ctx
        .trim()
        .chars()
        .rev()
        .take(24)
        .collect::<String>()
        .chars()
        .rev()
        .collect();
    if prev_tail.chars().count() >= 6 && s.starts_with(&prev_tail) {
        s = s[prev_tail.len()..].trim_start().to_string();
    }
    let next_head: String = next_ctx.trim().chars().take(24).collect();
    if next_head.chars().count() >= 6 && s.ends_with(&next_head) {
        s = s[..s.len() - next_head.len()].trim_end().to_string();
    }

    format!("{}{}{}", leading_nl, s.trim(), trailing_nl)
}
