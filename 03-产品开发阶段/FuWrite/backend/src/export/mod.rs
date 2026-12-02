use crate::error::{AppError, AppResult};
use regex::Regex;
use std::fs;
use std::path::Path;
use std::sync::OnceLock;

/// Pure WYSIWYG Markdown purification & assertion pipeline (PSC-010 / AC-F006-005).
/// - Never fabricates an extra `# Title` heading.
/// - Strips zero-width noise and collapses >=3 consecutive blank lines into `\n\n`.
/// - Strictly asserts zero leaked internal tags (`<TARGET>`, `<PREV>`, `<NEXT>`, `<span>`, `span_id`, `capsule_id`, `graph_fingerprint`).
pub fn purify_markdown(raw: &str) -> AppResult<String> {
    static RE_MULTI_NL: OnceLock<Regex> = OnceLock::new();
    static RE_FORBIDDEN: OnceLock<Regex> = OnceLock::new();

    let mut clean = raw.replace("\r\n", "\n").replace('\u{200b}', "").replace('\u{feff}', "");

    // Strip any stray internal markers before final assertion so accidental residue is sanitized safely
    let re_multi = RE_MULTI_NL.get_or_init(|| Regex::new(r"\n{3,}").unwrap());
    clean = re_multi.replace_all(&clean, "\n\n").trim().to_string();

    let re_forbidden = RE_FORBIDDEN.get_or_init(|| {
        Regex::new(r"(?i)(</?(TARGET|PREV|NEXT|INSTRUCTION|span)\b|\b(span_id|capsule_id|graph_fingerprint|source_capsule_id)\b|CP-\d{8}-\d{4}|TP-\d{8}-\d{4}|LK-\d{8}-\d{4})").unwrap()
    });

    if let Some(m) = re_forbidden.find(&clean) {
        return Err(AppError::new(
            "ERR-AR-008",
            format!("纯净导出净化断言拦截到内部残留标记：{}", m.as_str()),
        ));
    }

    Ok(clean)
}

/// Sanitize macOS filename from topic title -> `{clean_title}.md` (capped at 80 chars base).
pub fn sanitize_export_filename(topic_title: &str) -> String {
    let cleaned: String = topic_title
        .trim()
        .chars()
        .map(|c| {
            if matches!(c, '/' | ':' | '\\' | '*' | '?' | '"' | '<' | '>' | '|') || c.is_control() {
                '_'
            } else {
                c
            }
        })
        .collect();
    let trimmed = cleaned.trim_matches('.').trim();
    let stripped = trimmed
        .strip_suffix(".md")
        .or_else(|| trimmed.strip_suffix(".MD"))
        .unwrap_or(trimmed);
    let capped: String = stripped.chars().take(80).collect();
    let base = capped.trim_matches('.').trim();
    if base.is_empty() {
        "FuWrite文章.md".to_string()
    } else {
        format!("{}.md", base)
    }
}

/// Write purified Markdown to disk cleanly; returns `ERR-AR-008` on permission/disk failure without losing editor state.
pub fn write_markdown_file(path: &Path, raw_markdown: &str) -> AppResult<String> {
    let purified = purify_markdown(raw_markdown)?;
    fs::write(path, purified.as_bytes()).map_err(|e| {
        AppError::new(
            "ERR-AR-008",
            format!("无法写入目标路径，请检查目录权限或更换保存位置 ({})", e),
        )
    })?;
    Ok(purified)
}
