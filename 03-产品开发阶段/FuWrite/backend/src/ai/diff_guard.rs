use crate::models::{Capsule, Link, TextSpan};
use std::collections::{HashMap, HashSet};
use uuid::Uuid;

#[derive(Debug, Clone)]
pub struct ModelSpanInput {
    pub span_type: String, // "raw" | "bridge"
    pub capsule_id: Option<String>,
    pub text: String,
}

fn is_minor_punct(c: char) -> bool {
    matches!(
        c,
        '，' | '。' | '、' | '；' | '：' | '！' | '？' | ',' | '.' | ';' | ':' | '!' | '?' | ' ' | '\n' | '\t'
    )
}

/// Character-level LCS match index pairs between `a` (model output) and `b` (local authoritative text).
fn lcs_pairs(a: &[char], b: &[char]) -> Vec<(usize, usize)> {
    let n = a.len();
    let m = b.len();
    if n == 0 || m == 0 {
        return Vec::new();
    }
    // Guard against quadratic blowup on huge inputs by falling back to prefix/suffix match
    if n * m > 2_500_000 {
        let mut pairs = Vec::new();
        let mut prefix = 0;
        while prefix < n && prefix < m && a[prefix] == b[prefix] {
            pairs.push((prefix, prefix));
            prefix += 1;
        }
        return pairs;
    }

    let mut dp = vec![vec![0u32; m + 1]; n + 1];
    for i in (0..n).rev() {
        for j in (0..m).rev() {
            if a[i] == b[j] {
                dp[i][j] = dp[i + 1][j + 1] + 1;
            } else {
                dp[i][j] = dp[i + 1][j].max(dp[i][j + 1]);
            }
        }
    }

    let mut pairs = Vec::new();
    let (mut i, mut j) = (0, 0);
    while i < n && j < m {
        if a[i] == b[j] {
            pairs.push((i, j));
            i += 1;
            j += 1;
        } else if dp[i + 1][j] >= dp[i][j + 1] {
            i += 1;
        } else {
            j += 1;
        }
    }
    pairs
}

/// Anti-drift character-level Diff calibration (PSC-006 / AC-F005-003):
/// Guarantees every single `USER_RAW` span on screen genuinely comes from local read-only `CP.raw_content`
/// (allowing only minor leading/trailing punctuation adjustment). Any model-altered or expanded substring
/// is split out and downgraded to `AI_BRIDGE` (`source_capsule_id = None`).
pub fn calibrate_model_spans(
    raw_spans: &[ModelSpanInput],
    participating_capsules: &[Capsule],
) -> Vec<TextSpan> {
    let cap_map: HashMap<&str, &Capsule> = participating_capsules
        .iter()
        .map(|c| (c.capsule_id.as_str(), c))
        .collect();

    let mut out: Vec<TextSpan> = Vec::new();

    for item in raw_spans {
        if item.text.is_empty() {
            continue;
        }
        let claimed_raw = item.span_type.eq_ignore_ascii_case("raw")
            || item.span_type.eq_ignore_ascii_case("user_raw");

        if !claimed_raw {
            push_or_merge(&mut out, &item.text, "AI_BRIDGE", None);
            continue;
        }

        let Some(cid) = item.capsule_id.as_deref() else {
            push_or_merge(&mut out, &item.text, "AI_BRIDGE", None);
            continue;
        };
        let Some(cap) = cap_map.get(cid) else {
            // Invalid or cross-topic capsule_id -> strictly downgrade to AI_BRIDGE
            push_or_merge(&mut out, &item.text, "AI_BRIDGE", None);
            continue;
        };

        let raw_trimmed = cap.raw_content.trim();
        let text_trimmed = item.text.trim();

        // Fast path: exact match or substring of author's raw_content
        if !text_trimmed.is_empty() && raw_trimmed.contains(text_trimmed) {
            push_or_merge(&mut out, &item.text, "USER_RAW", Some(cid.to_string()));
            continue;
        }

        // Fast path: only leading/trailing minor punctuation differs
        let core_model = text_trimmed.trim_matches(is_minor_punct);
        let core_raw = raw_trimmed.trim_matches(is_minor_punct);
        if !core_model.is_empty() && core_raw.contains(core_model) {
            push_or_merge(&mut out, &item.text, "USER_RAW", Some(cid.to_string()));
            continue;
        }

        // Character-level LCS calibration: only contiguous runs (>= 2 matched chars or exact matched tokens)
        // stay USER_RAW; model rewrites/insertions are split and downgraded to AI_BRIDGE.
        let model_chars: Vec<char> = item.text.chars().collect();
        let raw_chars: Vec<char> = cap.raw_content.chars().collect();
        let pairs = lcs_pairs(&model_chars, &raw_chars);

        let mut is_matched = vec![false; model_chars.len()];
        // Mark contiguous matching runs in both strings
        let mut idx = 0;
        while idx < pairs.len() {
            let start = idx;
            while idx + 1 < pairs.len()
                && pairs[idx + 1].0 == pairs[idx].0 + 1
                && pairs[idx + 1].1 == pairs[idx].1 + 1
            {
                idx += 1;
            }
            let run_len = idx - start + 1;
            // Require >= 2 contiguous identical characters (or 1 char if total raw <= 2) so single stray
            // coincidental chars like "的" inside an AI hallucination don't falsely glow green.
            if run_len >= 2 || raw_chars.len() <= 2 {
                for &(mi, _) in &pairs[start..=idx] {
                    is_matched[mi] = true;
                }
            }
            idx += 1;
        }

        // Allow leading/trailing single punctuation attached to a matched run
        for i in 0..model_chars.len() {
            if !is_matched[i] && is_minor_punct(model_chars[i]) {
                let adj_matched = (i > 0 && is_matched[i - 1])
                    || (i + 1 < model_chars.len() && is_matched[i + 1]);
                if adj_matched && !model_chars[i].is_whitespace() {
                    is_matched[i] = true;
                }
            }
        }

        let mut cur = String::new();
        let mut cur_matched = is_matched.first().copied().unwrap_or(false);
        for (i, &ch) in model_chars.iter().enumerate() {
            if is_matched[i] != cur_matched && !cur.is_empty() {
                if cur_matched {
                    push_or_merge(&mut out, &cur, "USER_RAW", Some(cid.to_string()));
                } else {
                    push_or_merge(&mut out, &cur, "AI_BRIDGE", None);
                }
                cur.clear();
                cur_matched = is_matched[i];
            }
            cur.push(ch);
        }
        if !cur.is_empty() {
            if cur_matched {
                push_or_merge(&mut out, &cur, "USER_RAW", Some(cid.to_string()));
            } else {
                push_or_merge(&mut out, &cur, "AI_BRIDGE", None);
            }
        }
    }

    reindex_spans(out)
}

fn push_or_merge(
    out: &mut Vec<TextSpan>,
    text: &str,
    origin_type: &str,
    source_capsule_id: Option<String>,
) {
    if text.is_empty() {
        return;
    }
    if let Some(last) = out.last_mut() {
        if last.origin_type == origin_type && last.source_capsule_id == source_capsule_id {
            last.content.push_str(text);
            return;
        }
    }
    out.push(TextSpan {
        span_id: format!("SP-{}", &Uuid::new_v4().simple().to_string()[..8]),
        seq_no: out.len() as i64 + 1,
        content: text.to_string(),
        origin_type: origin_type.to_string(),
        source_capsule_id,
    });
}

fn reindex_spans(mut spans: Vec<TextSpan>) -> Vec<TextSpan> {
    spans.retain(|s| !s.content.is_empty());
    for (i, s) in spans.iter_mut().enumerate() {
        s.seq_no = i as i64 + 1;
    }
    spans
}

/// Compute CONCAT_ONLY retention ratio: calibrated USER_RAW non-whitespace chars / total participating capsule non-whitespace chars.
pub fn compute_raw_retention_ratio(spans: &[TextSpan], participating_capsules: &[Capsule]) -> f64 {
    let expected_chars: usize = participating_capsules
        .iter()
        .map(|c| c.raw_content.chars().filter(|ch| !ch.is_whitespace()).count())
        .sum();
    if expected_chars == 0 {
        return 1.0;
    }
    let retained_chars: usize = spans
        .iter()
        .filter(|s| s.origin_type == "USER_RAW")
        .map(|s| s.content.chars().filter(|ch| !ch.is_whitespace()).count())
        .sum();
    (retained_chars as f64 / expected_chars as f64).min(1.0)
}

/// Deterministic local CONCAT_ONLY circuit-breaker fallback (PSC-006 / AC-F005-003):
/// Preserves 100% of every participating capsule's raw_content as USER_RAW and joins them with confirmed link labels.
pub fn deterministic_concat_fallback(
    ordered_capsules: &[Capsule],
    confirmed_links: &[Link],
) -> Vec<TextSpan> {
    let mut out = Vec::new();
    let mut link_lookup: HashMap<(&str, &str), &str> = HashMap::new();
    for l in confirmed_links {
        if l.confirm_status == "CONFIRMED" {
            link_lookup.insert(
                (l.source_capsule_id.as_str(), l.target_capsule_id.as_str()),
                l.relation_label.as_str(),
            );
        }
    }

    for (idx, cap) in ordered_capsules.iter().enumerate() {
        if idx > 0 {
            let prev = &ordered_capsules[idx - 1];
            let bridge = match link_lookup.get(&(prev.capsule_id.as_str(), cap.capsule_id.as_str())) {
                Some(label) if !label.trim().is_empty() => format!("\n\n{}，", label.trim()),
                _ => "\n\n".to_string(),
            };
            out.push(TextSpan {
                span_id: format!("SP-{}", &Uuid::new_v4().simple().to_string()[..8]),
                seq_no: 0,
                content: bridge,
                origin_type: "AI_BRIDGE".to_string(),
                source_capsule_id: None,
            });
        }
        out.push(TextSpan {
            span_id: format!("SP-{}", &Uuid::new_v4().simple().to_string()[..8]),
            seq_no: 0,
            content: cap.raw_content.clone(),
            origin_type: "USER_RAW".to_string(),
            source_capsule_id: Some(cap.capsule_id.clone()),
        });
    }

    reindex_spans(out)
}

/// Character-level diff for F006 Source View direct edit (AC-F006-003):
/// Preserves untouched spans' original `origin_type` & `source_capsule_id` and tags user-edited/inserted chars as `USER_EDITED`.
pub fn diff_source_edit(old_spans: &[TextSpan], new_markdown: &str) -> Vec<TextSpan> {
    if new_markdown.is_empty() {
        return Vec::new();
    }
    if old_spans.is_empty() {
        return vec![TextSpan {
            span_id: format!("SP-{}", &Uuid::new_v4().simple().to_string()[..8]),
            seq_no: 1,
            content: new_markdown.to_string(),
            origin_type: "USER_EDITED".to_string(),
            source_capsule_id: None,
        }];
    }

    // Flatten old characters with metadata (origin_type, source_capsule_id, old_span_idx)
    let mut old_chars: Vec<char> = Vec::new();
    let mut old_meta: Vec<(String, Option<String>)> = Vec::new();
    for s in old_spans {
        for ch in s.content.chars() {
            old_chars.push(ch);
            old_meta.push((s.origin_type.clone(), s.source_capsule_id.clone()));
        }
    }

    let new_chars: Vec<char> = new_markdown.chars().collect();
    if old_chars == new_chars {
        return old_spans.to_vec();
    }

    // For very long texts, fall back cleanly to segment-level or whole USER_EDITED without losing any char
    if old_chars.len() * new_chars.len() > 2_500_000 {
        return fallback_line_diff(old_spans, new_markdown);
    }

    let pairs = lcs_pairs(&new_chars, &old_chars);
    let mut matched_old: HashMap<usize, usize> = HashMap::new();
    for (ni, oi) in pairs {
        matched_old.insert(ni, oi);
    }

    let mut out: Vec<TextSpan> = Vec::new();
    for (ni, &ch) in new_chars.iter().enumerate() {
        let (origin, cid) = if let Some(&oi) = matched_old.get(&ni) {
            old_meta[oi].clone()
        } else {
            ("USER_EDITED".to_string(), None)
        };
        let mut s = String::with_capacity(4);
        s.push(ch);
        push_or_merge(&mut out, &s, &origin, cid);
    }

    // Clean up tiny isolated 1-char matched fragments sandwiched between USER_EDITED spans
    let mut merged: Vec<TextSpan> = Vec::new();
    for i in 0..out.len() {
        let cur = &out[i];
        let is_sandwiched_tiny = cur.content.chars().count() <= 1
            && cur.origin_type != "USER_EDITED"
            && i > 0
            && i + 1 < out.len()
            && out[i - 1].origin_type == "USER_EDITED"
            && out[i + 1].origin_type == "USER_EDITED";
        if is_sandwiched_tiny {
            push_or_merge(&mut merged, &cur.content, "USER_EDITED", None);
        } else {
            push_or_merge(
                &mut merged,
                &cur.content,
                &cur.origin_type,
                cur.source_capsule_id.clone(),
            );
        }
    }

    // Preserve existing span_ids where exact content+origin match to avoid unnecessary UI flicker
    let mut used_ids: HashSet<String> = HashSet::new();
    for m in &mut merged {
        if let Some(old) = old_spans.iter().find(|o| {
            o.content == m.content
                && o.origin_type == m.origin_type
                && o.source_capsule_id == m.source_capsule_id
                && !used_ids.contains(&o.span_id)
        }) {
            m.span_id = old.span_id.clone();
            used_ids.insert(old.span_id.clone());
        }
    }

    reindex_spans(merged)
}

fn fallback_line_diff(old_spans: &[TextSpan], new_markdown: &str) -> Vec<TextSpan> {
    let old_by_text: HashMap<&str, &TextSpan> =
        old_spans.iter().map(|s| (s.content.as_str(), s)).collect();
    let mut out = Vec::new();
    for part in new_markdown.split_inclusive('\n') {
        if let Some(orig) = old_by_text.get(part) {
            push_or_merge(&mut out, part, &orig.origin_type, orig.source_capsule_id.clone());
        } else {
            push_or_merge(&mut out, part, "USER_EDITED", None);
        }
    }
    reindex_spans(out)
}

// ---- PSD-013: Deterministic Pure-Markdown Post-Processing & Local Dual-Color Attribution ----

fn is_cjk(c: char) -> bool {
    let u = c as u32;
    (0x4E00..=0x9FFF).contains(&u) || (0x3400..=0x4DBF).contains(&u)
}

fn is_heading_line(trimmed: &str) -> bool {
    trimmed.starts_with("# ") || trimmed.starts_with("## ") || trimmed.starts_with("### ")
}

fn is_list_line(trimmed: &str) -> bool {
    if trimmed.starts_with("- ") || trimmed.starts_with("* ") {
        return true;
    }
    let bytes = trimmed.as_bytes();
    let mut i = 0;
    while i < bytes.len() && bytes[i].is_ascii_digit() {
        i += 1;
    }
    i > 0 && i + 1 < bytes.len() && (bytes[i] == b'.' || bytes[i] == b')') && bytes[i + 1] == b' '
}

fn is_quote_line(trimmed: &str) -> bool {
    trimmed.starts_with("> ") || trimmed == ">"
}

/// Insert a single half-width space between CJK characters and ASCII alphanumerics
/// while leaving inline code `` `...` `` and URLs (`http://` / `https://`) untouched.
fn apply_cjk_ascii_spacing(line: &str) -> String {
    let chars: Vec<char> = line.chars().collect();
    let mut out = String::with_capacity(line.len() + 8);
    let mut in_code = false;
    let mut i = 0;

    while i < chars.len() {
        let ch = chars[i];
        if ch == '`' {
            in_code = !in_code;
            out.push(ch);
            i += 1;
            continue;
        }
        if !in_code {
            // Preserve raw URLs verbatim
            let rest: String = chars[i..].iter().take(8).collect();
            if rest.starts_with("https://") || rest.starts_with("http://") {
                if let Some(prev) = out.chars().last() {
                    if is_cjk(prev) {
                        out.push(' ');
                    }
                }
                while i < chars.len()
                    && !chars[i].is_whitespace()
                    && !matches!(chars[i], ')' | '）' | ']' | '】' | '，' | '。')
                {
                    out.push(chars[i]);
                    i += 1;
                }
                continue;
            }
            if let Some(prev) = out.chars().last() {
                if (is_cjk(prev) && ch.is_ascii_alphanumeric())
                    || (prev.is_ascii_alphanumeric() && is_cjk(ch))
                {
                    out.push(' ');
                }
            }
        }
        out.push(ch);
        i += 1;
    }
    out
}

/// Deterministic local Markdown post-processor:
/// strips outer code fences, removes full-width space indents, guarantees blank lines around
/// headings/lists/quotes, and adds half-width spaces between CJK & English/digits.
pub fn postprocess_markdown(raw: &str) -> String {
    let mut text = raw.replace("\r\n", "\n").replace('\r', "\n");
    let trimmed = text.trim();

    // Strip wrapping ```markdown ... ``` fence if model wrapped entire article
    if trimmed.starts_with("```") && trimmed.ends_with("```") {
        let lines: Vec<&str> = trimmed.lines().collect();
        if lines.len() >= 3 {
            text = lines[1..lines.len() - 1].join("\n");
        }
    }

    #[derive(PartialEq, Eq, Clone, Copy)]
    enum LineKind {
        Blank,
        Heading,
        List,
        Quote,
        Para,
    }

    let mut out_lines: Vec<String> = Vec::new();
    let mut prev_kind = LineKind::Blank;

    for raw_line in text.lines() {
        let clean = raw_line.trim_start_matches('\u{3000}').trim_end();
        let t = clean.trim();
        if t.is_empty() {
            if prev_kind != LineKind::Blank {
                out_lines.push(String::new());
                prev_kind = LineKind::Blank;
            }
            continue;
        }

        let kind = if is_heading_line(t) {
            LineKind::Heading
        } else if is_list_line(t) {
            LineKind::List
        } else if is_quote_line(t) {
            LineKind::Quote
        } else {
            LineKind::Para
        };

        // Ensure blank lines before headings and around block transitions (list/quote <-> para)
        let need_blank_before = match (prev_kind, kind) {
            (LineKind::Blank, _) => false,
            (_, LineKind::Heading) => true,
            (LineKind::Heading, _) => true,
            (LineKind::List, LineKind::List) => false,
            (LineKind::Quote, LineKind::Quote) => false,
            (LineKind::Para, LineKind::Para) => false,
            _ => true,
        };
        if need_blank_before {
            out_lines.push(String::new());
        }

        out_lines.push(apply_cjk_ascii_spacing(clean));
        prev_kind = kind;
    }

    let mut joined = out_lines.join("\n").trim().to_string();
    while joined.contains("\n\n\n") {
        joined = joined.replace("\n\n\n", "\n\n");
    }
    joined
}

fn is_align_ignored(c: char) -> bool {
    matches!(
        c,
        ' ' | '\t'
            | '，'
            | '。'
            | '、'
            | '；'
            | '：'
            | '！'
            | '？'
            | ','
            | '.'
            | ';'
            | ':'
            | '!'
            | '?'
            | '—'
            | '…'
            | '“'
            | '”'
            | '‘'
            | '’'
            | '"'
            | '\''
            | '（'
            | '）'
            | '('
            | ')'
    )
}

/// Compute 4-gram multiset overlap ratio (`|intersection| / |shingles(a)|`) between two Markdown drafts
/// after stripping whitespace, Markdown markers, and minor punctuation.
/// Used as a fast O(N) Pass 2 over-rewrite guard (replaces quadratic LCS on long articles).
pub fn compute_4gram_overlap(base_md: &str, candidate_md: &str) -> f64 {
    let normalize = |s: &str| -> Vec<char> {
        s.chars()
            .filter(|&c| {
                !c.is_whitespace()
                    && !is_align_ignored(c)
                    && !matches!(c, '#' | '*' | '>' | '-' | '`')
            })
            .collect()
    };
    let a = normalize(base_md);
    let b = normalize(candidate_md);
    if a.is_empty() {
        return 1.0;
    }
    if a.len() < 4 {
        let a_str: String = a.iter().collect();
        let b_str: String = b.iter().collect();
        return if b_str.contains(&a_str) { 1.0 } else { 0.0 };
    }
    if b.len() < 4 {
        return 0.0;
    }

    let mut counts_a: HashMap<[char; 4], usize> = HashMap::with_capacity(a.len());
    for w in a.windows(4) {
        *counts_a.entry([w[0], w[1], w[2], w[3]]).or_insert(0) += 1;
    }
    let mut counts_b: HashMap<[char; 4], usize> = HashMap::with_capacity(b.len());
    for w in b.windows(4) {
        *counts_b.entry([w[0], w[1], w[2], w[3]]).or_insert(0) += 1;
    }

    let total_a = a.len() - 3;
    let mut matched = 0usize;
    for (gram, ca) in &counts_a {
        if let Some(cb) = counts_b.get(gram) {
            matched += (*ca).min(*cb);
        }
    }
    (matched as f64 / total_a as f64).min(1.0)
}

/// Pure-Markdown local dual-color attribution engine (PSD-013 + Audit 1.3/2.6):
/// Single-pass punctuation-tolerant matcher that scans any pure Markdown string against participating
/// local capsules and marks every contiguous original phrase (>= 6 content chars, exact full match
/// for 1..5-char short capsules) as `USER_RAW` with exact `source_capsule_id`, leaving all AI transitions
/// and Markdown structural markers as `AI_BRIDGE`.
pub fn attribute_markdown_to_spans(
    markdown: &str,
    participating_capsules: &[Capsule],
) -> Vec<TextSpan> {
    if markdown.is_empty() {
        return Vec::new();
    }
    let md_chars: Vec<char> = markdown.chars().collect();
    let n = md_chars.len();

    // Mark Markdown structural prefixes (`# `, `## `, `### `, `- `, `1. `, `> `, `**`) so they always stay AI_BRIDGE
    let mut structural = vec![false; n];
    let mut line_start = 0usize;
    while line_start < n {
        let mut line_end = line_start;
        while line_end < n && md_chars[line_end] != '\n' {
            line_end += 1;
        }
        let line_str: String = md_chars[line_start..line_end].iter().collect();
        let trimmed = line_str.trim_start();
        let lead = line_str.chars().count() - trimmed.chars().count();
        let prefix_len = if trimmed.starts_with("### ") {
            4
        } else if trimmed.starts_with("## ") {
            3
        } else if trimmed.starts_with("# ")
            || trimmed.starts_with("- ")
            || trimmed.starts_with("* ")
            || trimmed.starts_with("> ")
        {
            2
        } else if is_list_line(trimmed) {
            trimmed.find(' ').map(|p| p + 1).unwrap_or(0)
        } else {
            0
        };
        for k in line_start..(line_start + lead + prefix_len).min(line_end) {
            structural[k] = true;
        }
        if line_end < n {
            structural[line_end] = true; // '\n'
        }
        line_start = line_end + 1;
    }
    // Mark `**` bold delimiters as structural
    let mut idx = 0;
    while idx + 1 < n {
        if md_chars[idx] == '*' && md_chars[idx + 1] == '*' {
            structural[idx] = true;
            structural[idx + 1] = true;
            idx += 2;
        } else {
            idx += 1;
        }
    }

    // Build punctuation-tolerant alignment view of Markdown (keeping `\n` and structural entries as barriers)
    let mut md_align: Vec<(usize, char, bool)> = Vec::with_capacity(n);
    for (i, &ch) in md_chars.iter().enumerate() {
        if !structural[i] && is_align_ignored(ch) {
            continue;
        }
        md_align.push((i, ch, structural[i]));
    }
    let m = md_align.len();

    let cap_views: Vec<(&str, Vec<char>)> = participating_capsules
        .iter()
        .map(|c| {
            let v: Vec<char> = c
                .raw_content
                .chars()
                .filter(|&ch| ch != '\n' && ch != '\r' && !is_align_ignored(ch))
                .collect();
            (c.capsule_id.as_str(), v)
        })
        .filter(|(_, v)| !v.is_empty())
        .collect();

    // Single-pass candidate match collector across all participating capsules (O(M * sum(K_i)), zero outer rescan)
    // Candidate tuple: (len, md_start, md_end, cid, min_req, is_single_char_capsule)
    let mut candidates: Vec<(usize, usize, usize, &str, usize, bool)> = Vec::new();
    let mut prev_diag: Vec<usize> = Vec::new();
    let mut cur_diag: Vec<usize> = Vec::new();

    for (cid, cap_chars) in &cap_views {
        let k = cap_chars.len();
        let min_req = if k <= 5 { k } else { 6 };
        let is_single = k == 1;

        prev_diag.clear();
        prev_diag.resize(k + 1, 0);
        cur_diag.clear();
        cur_diag.resize(k + 1, 0);

        for mi in 0..m {
            cur_diag.fill(0);
            if !md_align[mi].2 {
                let mc = md_align[mi].1;
                for ci in 0..k {
                    if mc == cap_chars[ci] {
                        let len = prev_diag[ci] + 1;
                        cur_diag[ci + 1] = len;
                        let continues = mi + 1 < m
                            && ci + 1 < k
                            && !md_align[mi + 1].2
                            && md_align[mi + 1].1 == cap_chars[ci + 1];
                        if !continues && len >= min_req {
                            candidates.push((len, mi + 1 - len, mi + 1, *cid, min_req, is_single));
                        }
                    }
                }
            }
            std::mem::swap(&mut prev_diag, &mut cur_diag);
        }
    }

    // Greedy non-overlapping resolution: longest matches claim first; partial remainders >= min_req also claim.
    candidates.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.cmp(&b.1)));

    let mut claimed_align: Vec<Option<&str>> = vec![None; m];
    let mut used_single_char_caps: HashSet<&str> = HashSet::new();

    for &(_, start, end, cid, min_req, is_single) in &candidates {
        if is_single && used_single_char_caps.contains(cid) {
            continue;
        }
        let mut pos = start;
        while pos < end {
            while pos < end && claimed_align[pos].is_some() {
                pos += 1;
            }
            let sub_start = pos;
            while pos < end && claimed_align[pos].is_none() {
                pos += 1;
            }
            if pos - sub_start >= min_req {
                for p in sub_start..pos {
                    claimed_align[p] = Some(cid);
                }
                if is_single {
                    used_single_char_caps.insert(cid);
                    break;
                }
            }
        }
    }

    // Map back to full `md_chars` indices
    let mut owner: Vec<Option<String>> = vec![None; n];
    for (pos, &(orig_idx, _, _)) in md_align.iter().enumerate() {
        if let Some(cid) = claimed_align[pos] {
            owner[orig_idx] = Some(cid.to_string());
        }
    }

    // Bridge internal spaces & minor punctuation strictly inside a single capsule's claimed phrase
    // (never bridging across `\n` or structural Markdown markers like `**`).
    let mut i = 0usize;
    while i < n {
        if owner[i].is_some() {
            let cid = owner[i].clone();
            let mut j = i + 1;
            while j < n && owner[j].is_none() && !structural[j] && is_align_ignored(md_chars[j]) {
                j += 1;
            }
            if j > i + 1 && j < n && owner[j] == cid {
                for slot in &mut owner[(i + 1)..j] {
                    *slot = cid.clone();
                }
            }
            i = j;
        } else {
            i += 1;
        }
    }

    // Emit merged TextSpans
    let mut out: Vec<TextSpan> = Vec::new();
    let mut cur_text = String::new();
    let mut cur_owner: Option<String> = owner.first().cloned().flatten();

    for i in 0..n {
        if owner[i] != cur_owner && !cur_text.is_empty() {
            if let Some(ref cid) = cur_owner {
                push_or_merge(&mut out, &cur_text, "USER_RAW", Some(cid.clone()));
            } else {
                push_or_merge(&mut out, &cur_text, "AI_BRIDGE", None);
            }
            cur_text.clear();
            cur_owner = owner[i].clone();
        }
        cur_text.push(md_chars[i]);
    }
    if !cur_text.is_empty() {
        if let Some(cid) = cur_owner {
            push_or_merge(&mut out, &cur_text, "USER_RAW", Some(cid));
        } else {
            push_or_merge(&mut out, &cur_text, "AI_BRIDGE", None);
        }
    }

    reindex_spans(out)
}
