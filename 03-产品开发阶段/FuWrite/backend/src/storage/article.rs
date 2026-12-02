use crate::ai::diff_guard::diff_source_edit;
use crate::error::{AppError, AppResult};
use crate::models::{ArticleDoc, ArticleVersion, StyleCacheEntry, TextSpan};
use crate::storage::audit::write_audit_log;
use crate::storage::graph::{compute_article_origin_ratio, spans_to_plain_markdown};
use crate::storage::id_gen::{next_entity_id, now_iso};
use crate::storage::workspace::get_topic;
use crate::storage::SavepointGuard;
use rusqlite::{params, Connection, OptionalExtension};
use uuid::Uuid;

pub const MAX_VERSIONS_PER_TOPIC: i64 = 20;
/// Bumped whenever synthesis prompt/pipeline semantics change so stale local caches auto-invalidate.
pub const ARTICLE_PIPELINE_VERSION: &str = "v4";

fn active_model_name(conn: &Connection) -> String {
    conn.query_row(
        "SELECT model_name FROM llm_profiles WHERE is_active = 1 LIMIT 1",
        [],
        |r| r.get::<_, String>(0),
    )
    .optional()
    .ok()
    .flatten()
    .map(|s| s.trim().to_string())
    .unwrap_or_default()
}

pub fn list_article_docs(conn: &Connection) -> AppResult<Vec<ArticleDoc>> {
    let mut stmt = conn.prepare(
        "SELECT doc_id, topic_id, doc_status, active_style, view_mode, highlight_enabled,
                graph_fingerprint, spans_json, plain_markdown, user_origin_ratio, is_user_refined, version, updated_at
         FROM article_docs",
    )?;
    let rows = stmt.query_map([], |r| {
        let spans_json: String = r.get(7)?;
        let spans: Vec<TextSpan> = serde_json::from_str(&spans_json).unwrap_or_default();
        Ok(ArticleDoc {
            doc_id: r.get(0)?,
            topic_id: r.get(1)?,
            doc_status: r.get(2)?,
            active_style: r.get(3)?,
            view_mode: r.get(4)?,
            highlight_enabled: r.get::<_, i64>(5)? != 0,
            graph_fingerprint: r.get(6)?,
            spans,
            plain_markdown: r.get(8)?,
            user_origin_ratio: r.get(9)?,
            is_user_refined: r.get::<_, i64>(10)? != 0,
            version: r.get(11)?,
            updated_at: r.get(12)?,
        })
    })?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

pub fn get_article_doc(conn: &Connection, topic_id: &str) -> AppResult<Option<ArticleDoc>> {
    Ok(list_article_docs(conn)?
        .into_iter()
        .find(|d| d.topic_id == topic_id))
}

pub fn list_style_caches(conn: &Connection) -> AppResult<Vec<StyleCacheEntry>> {
    let active_model = active_model_name(conn);
    let mut stmt = conn.prepare(
        "SELECT cache_id, topic_id, graph_fingerprint, style_tier, spans_json, plain_markdown,
                user_origin_ratio, is_user_refined, hit_count, cached_at
         FROM style_cache_entries
         WHERE pipeline_version = ?1 AND (model_name = ?2 OR model_name = '')",
    )?;
    let rows = stmt.query_map(params![ARTICLE_PIPELINE_VERSION, active_model], |r| {
        let spans_json: String = r.get(4)?;
        let spans: Vec<TextSpan> = serde_json::from_str(&spans_json).unwrap_or_default();
        Ok(StyleCacheEntry {
            cache_id: r.get(0)?,
            topic_id: r.get(1)?,
            graph_fingerprint: r.get(2)?,
            style_tier: r.get(3)?,
            spans,
            plain_markdown: r.get(5)?,
            user_origin_ratio: r.get(6)?,
            is_user_refined: r.get::<_, i64>(7)? != 0,
            hit_count: r.get(8)?,
            cached_at: r.get(9)?,
        })
    })?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

pub fn find_style_cache(
    conn: &Connection,
    topic_id: &str,
    graph_fingerprint: &str,
    style_tier: &str,
) -> AppResult<Option<StyleCacheEntry>> {
    let active_model = active_model_name(conn);
    let row = conn
        .query_row(
            "SELECT cache_id, topic_id, graph_fingerprint, style_tier, spans_json, plain_markdown,
                    user_origin_ratio, is_user_refined, hit_count, cached_at
             FROM style_cache_entries
             WHERE topic_id = ?1 AND graph_fingerprint = ?2 AND style_tier = ?3
               AND pipeline_version = ?4 AND (model_name = ?5 OR model_name = '')",
            params![
                topic_id,
                graph_fingerprint,
                style_tier,
                ARTICLE_PIPELINE_VERSION,
                active_model
            ],
            |r| {
                let spans_json: String = r.get(4)?;
                let spans: Vec<TextSpan> = serde_json::from_str(&spans_json).unwrap_or_default();
                Ok(StyleCacheEntry {
                    cache_id: r.get(0)?,
                    topic_id: r.get(1)?,
                    graph_fingerprint: r.get(2)?,
                    style_tier: r.get(3)?,
                    spans,
                    plain_markdown: r.get(5)?,
                    user_origin_ratio: r.get(6)?,
                    is_user_refined: r.get::<_, i64>(7)? != 0,
                    hit_count: r.get(8)?,
                    cached_at: r.get(9)?,
                })
            },
        )
        .optional()?;
    Ok(row)
}

pub fn upsert_style_cache(
    conn: &Connection,
    topic_id: &str,
    graph_fingerprint: &str,
    style_tier: &str,
    spans: &[TextSpan],
    is_user_refined: bool,
) -> AppResult<StyleCacheEntry> {
    let plain = spans_to_plain_markdown(spans);
    let ratio = compute_article_origin_ratio(spans);
    let spans_json = serde_json::to_string(spans)?;
    let now = now_iso();
    let active_model = active_model_name(conn);
    let cache_id = format!("SC-{}", &Uuid::new_v4().simple().to_string()[..10]);

    conn.execute(
        "INSERT INTO style_cache_entries (cache_id, topic_id, graph_fingerprint, style_tier, pipeline_version, model_name, spans_json, plain_markdown, user_origin_ratio, is_user_refined, hit_count, cached_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, 0, ?11)
         ON CONFLICT(topic_id, graph_fingerprint, style_tier)
         DO UPDATE SET pipeline_version = excluded.pipeline_version, model_name = excluded.model_name,
                       spans_json = excluded.spans_json, plain_markdown = excluded.plain_markdown,
                       user_origin_ratio = excluded.user_origin_ratio, is_user_refined = excluded.is_user_refined,
                       cached_at = excluded.cached_at",
        params![
            cache_id,
            topic_id,
            graph_fingerprint,
            style_tier,
            ARTICLE_PIPELINE_VERSION,
            active_model,
            spans_json,
            plain,
            ratio,
            if is_user_refined { 1 } else { 0 },
            now
        ],
    )?;

    find_style_cache(conn, topic_id, graph_fingerprint, style_tier)?
        .ok_or_else(|| AppError::new("ERR-ST-012", "写入缓存失败"))
}

pub fn bump_style_cache_hit(conn: &Connection, cache_id: &str) -> AppResult<()> {
    conn.execute(
        "UPDATE style_cache_entries SET hit_count = hit_count + 1 WHERE cache_id = ?1",
        params![cache_id],
    )?;
    Ok(())
}

/// Save a protective ArticleVersion snapshot and enforce strict per-topic 20-version FIFO eviction (PSC-005 / AC-F006-004).
pub fn create_article_version(
    conn: &Connection,
    topic_id: &str,
    trigger_reason: &str,
    style_tier: &str,
    graph_fingerprint: &str,
    spans: &[TextSpan],
) -> AppResult<ArticleVersion> {
    let version_id = next_entity_id(conn, "AV")?;
    let plain = spans_to_plain_markdown(spans);
    let ratio = compute_article_origin_ratio(spans);
    let spans_json = serde_json::to_string(spans)?;
    let excerpt: String = plain
        .replace('\n', " ")
        .trim()
        .chars()
        .take(44)
        .collect();
    let now = now_iso();

    conn.execute(
        "INSERT INTO article_versions (version_id, topic_id, trigger_reason, style_tier, graph_fingerprint, spans_json, plain_markdown, summary_excerpt, user_origin_ratio, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
        params![
            version_id,
            topic_id,
            trigger_reason,
            style_tier,
            graph_fingerprint,
            spans_json,
            plain,
            excerpt,
            ratio,
            now
        ],
    )?;

    // Enforce independent per-topic 20-version FIFO cap
    conn.execute(
        "DELETE FROM article_versions
         WHERE topic_id = ?1
           AND version_id NOT IN (
               SELECT version_id FROM article_versions
               WHERE topic_id = ?1
               ORDER BY created_at DESC, rowid DESC
               LIMIT ?2
           )",
        params![topic_id, MAX_VERSIONS_PER_TOPIC],
    )?;

    get_article_version(conn, &version_id)?
        .ok_or_else(|| AppError::new("ERR-ST-012", "保存版本快照失败"))
}

pub fn get_article_version(conn: &Connection, version_id: &str) -> AppResult<Option<ArticleVersion>> {
    conn.query_row(
        "SELECT version_id, topic_id, trigger_reason, style_tier, graph_fingerprint, spans_json, plain_markdown, summary_excerpt, user_origin_ratio, created_at
         FROM article_versions WHERE version_id = ?1",
        params![version_id],
        |r| {
            let spans_json: String = r.get(5)?;
            let spans: Vec<TextSpan> = serde_json::from_str(&spans_json).unwrap_or_default();
            Ok(ArticleVersion {
                version_id: r.get(0)?,
                topic_id: r.get(1)?,
                trigger_reason: r.get(2)?,
                style_tier: r.get(3)?,
                graph_fingerprint: r.get(4)?,
                spans,
                plain_markdown: r.get(6)?,
                summary_excerpt: r.get(7)?,
                user_origin_ratio: r.get(8)?,
                created_at: r.get(9)?,
            })
        },
    )
    .optional()
    .map_err(Into::into)
}

pub fn list_article_versions(conn: &Connection) -> AppResult<Vec<ArticleVersion>> {
    let mut stmt = conn.prepare(
        "SELECT version_id, topic_id, trigger_reason, style_tier, graph_fingerprint, spans_json, plain_markdown, summary_excerpt, user_origin_ratio, created_at
         FROM article_versions ORDER BY created_at DESC, rowid DESC",
    )?;
    let rows = stmt.query_map([], |r| {
        let spans_json: String = r.get(5)?;
        let spans: Vec<TextSpan> = serde_json::from_str(&spans_json).unwrap_or_default();
        Ok(ArticleVersion {
            version_id: r.get(0)?,
            topic_id: r.get(1)?,
            trigger_reason: r.get(2)?,
            style_tier: r.get(3)?,
            graph_fingerprint: r.get(4)?,
            spans,
            plain_markdown: r.get(6)?,
            summary_excerpt: r.get(7)?,
            user_origin_ratio: r.get(8)?,
            created_at: r.get(9)?,
        })
    })?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

pub fn save_article_doc(
    conn: &Connection,
    topic_id: &str,
    style_tier: &str,
    graph_fingerprint: &str,
    spans: &[TextSpan],
    is_user_refined: bool,
    save_snapshot_reason: Option<&str>,
) -> AppResult<(ArticleDoc, Option<ArticleVersion>)> {
    let sp = SavepointGuard::begin(conn, "sp_save_article_doc")?;
    let existing = get_article_doc(conn, topic_id)?;
    let mut created_ver = None;

    if let Some(reason) = save_snapshot_reason {
        if let Some(ref old) = existing {
            if !old.spans.is_empty() && !old.plain_markdown.trim().is_empty() {
                let effective_reason = if reason == "PRE_RESTORE_GUARD" {
                    "PRE_RESTORE_GUARD"
                } else if old.is_user_refined {
                    "OVERWRITE_REFINED"
                } else {
                    reason
                };
                created_ver = Some(create_article_version(
                    conn,
                    topic_id,
                    effective_reason,
                    &old.active_style,
                    &old.graph_fingerprint,
                    &old.spans,
                )?);
            }
        }
    }

    let plain = spans_to_plain_markdown(spans);
    let ratio = compute_article_origin_ratio(spans);
    let spans_json = serde_json::to_string(spans)?;
    let now = now_iso();

    let topic = get_topic(conn, topic_id)?;
    let doc_status = if topic.status == "ARCHIVED" {
        "READ_ONLY"
    } else if plain.trim().is_empty() {
        "EMPTY"
    } else {
        "READY"
    };

    if let Some(ref old) = existing {
        conn.execute(
            "UPDATE article_docs
             SET doc_status = ?1, active_style = ?2, graph_fingerprint = ?3, spans_json = ?4,
                 plain_markdown = ?5, user_origin_ratio = ?6, is_user_refined = ?7, version = version + 1, updated_at = ?8
             WHERE topic_id = ?9",
            params![
                doc_status,
                style_tier,
                graph_fingerprint,
                spans_json,
                plain,
                ratio,
                if is_user_refined { 1 } else { 0 },
                now,
                topic_id
            ],
        )?;
        let _ = old;
    } else {
        let doc_id = format!("DOC-{}", &Uuid::new_v4().simple().to_string()[..10]);
        conn.execute(
            "INSERT INTO article_docs (doc_id, topic_id, doc_status, active_style, view_mode, highlight_enabled, graph_fingerprint, spans_json, plain_markdown, user_origin_ratio, is_user_refined, version, updated_at)
             VALUES (?1, ?2, ?3, ?4, 'PREVIEW', 1, ?5, ?6, ?7, ?8, ?9, 1, ?10)",
            params![
                doc_id,
                topic_id,
                doc_status,
                style_tier,
                graph_fingerprint,
                spans_json,
                plain,
                ratio,
                if is_user_refined { 1 } else { 0 },
                now
            ],
        )?;
    }

    upsert_style_cache(conn, topic_id, graph_fingerprint, style_tier, spans, is_user_refined)?;

    let doc = get_article_doc(conn, topic_id)?
        .ok_or_else(|| AppError::new("ERR-ST-012", "保存文章失败"))?;
    sp.commit()?;
    Ok((doc, created_ver))
}

pub fn update_article_ui_prefs(
    conn: &Connection,
    topic_id: &str,
    view_mode: Option<&str>,
    highlight_enabled: Option<bool>,
) -> AppResult<Option<ArticleDoc>> {
    let Some(doc) = get_article_doc(conn, topic_id)? else {
        return Ok(None);
    };
    let next_mode = view_mode.unwrap_or(&doc.view_mode);
    let next_hl = highlight_enabled.unwrap_or(doc.highlight_enabled);
    conn.execute(
        "UPDATE article_docs SET view_mode = ?1, highlight_enabled = ?2, updated_at = ?3 WHERE topic_id = ?4",
        params![next_mode, if next_hl { 1 } else { 0 }, now_iso(), topic_id],
    )?;
    get_article_doc(conn, topic_id)
}

/// Preview double-click inline span manual edit -> marks span as USER_EDITED (preserving source_capsule_id).
pub fn update_span_inline(
    conn: &Connection,
    topic_id: &str,
    span_id: &str,
    new_content: &str,
    expected_version: Option<i64>,
) -> AppResult<ArticleDoc> {
    let topic = get_topic(conn, topic_id)?;
    if topic.status == "ARCHIVED" {
        return Err(AppError::new("ERR-AR-002", "已归档主题只读，不可编辑正文"));
    }
    let doc = get_article_doc(conn, topic_id)?
        .ok_or_else(|| AppError::new("ERR-AR-001", "当前主题尚未生成文章"))?;
    if let Some(v) = expected_version {
        if doc.version != v {
            return Err(AppError::new("ERR-AR-010", "文章状态已更新，请刷新后重试"));
        }
    }

    let mut found = false;
    let mut next_spans = doc.spans.clone();
    for s in &mut next_spans {
        if s.span_id == span_id {
            s.content = new_content.to_string();
            s.origin_type = "USER_EDITED".to_string();
            found = true;
            break;
        }
    }
    if !found {
        return Err(AppError::new("ERR-AR-007", "未找到目标句段"));
    }

    let (updated, _) = save_article_doc(
        conn,
        topic_id,
        &doc.active_style,
        &doc.graph_fingerprint,
        &next_spans,
        true,
        None,
    )?;
    write_audit_log(conn, "AR", "SPAN_EDITED_INLINE", Some(span_id), None, None, "预览内联手改句段")?;
    Ok(updated)
}

/// Source view full-text edit (500ms debounced) using character-level diff to tag edits as USER_EDITED
/// while preserving untouched USER_RAW spans and their source_capsule_id (AC-F006-003).
pub fn update_article_from_source(
    conn: &Connection,
    topic_id: &str,
    new_markdown: &str,
    expected_version: Option<i64>,
) -> AppResult<ArticleDoc> {
    let topic = get_topic(conn, topic_id)?;
    if topic.status == "ARCHIVED" {
        return Err(AppError::new("ERR-AR-002", "已归档主题只读，不可编辑源码"));
    }
    let doc = get_article_doc(conn, topic_id)?
        .ok_or_else(|| AppError::new("ERR-AR-001", "当前主题尚未生成文章"))?;
    if let Some(v) = expected_version {
        if doc.version != v {
            return Err(AppError::new("ERR-AR-010", "文章状态已更新，请刷新后重试"));
        }
    }

    let next_spans = diff_source_edit(&doc.spans, new_markdown);
    let (updated, _) = save_article_doc(
        conn,
        topic_id,
        &doc.active_style,
        &doc.graph_fingerprint,
        &next_spans,
        true,
        None,
    )?;
    write_audit_log(conn, "AR", "SOURCE_EDITED", Some(topic_id), None, None, "源码视图同步手改")?;
    Ok(updated)
}

/// Restore a historical ArticleVersion after automatically guarding current draft as PRE_RESTORE_GUARD (AC-F006-004).
pub fn restore_article_version(
    conn: &Connection,
    topic_id: &str,
    version_id: &str,
) -> AppResult<(ArticleDoc, Option<ArticleVersion>)> {
    let topic = get_topic(conn, topic_id)?;
    if topic.status == "ARCHIVED" {
        return Err(AppError::new("ERR-AR-002", "已归档主题只读，不可恢复历史版本"));
    }
    let target = get_article_version(conn, version_id)?
        .filter(|v| v.topic_id == topic_id)
        .ok_or_else(|| AppError::new("ERR-AR-009", "目标历史版本不存在或不属于当前主题"))?;

    let (doc, guard_ver) = save_article_doc(
        conn,
        topic_id,
        &target.style_tier,
        &target.graph_fingerprint,
        &target.spans,
        true,
        Some("PRE_RESTORE_GUARD"),
    )?;
    write_audit_log(
        conn,
        "AR",
        "AV_RESTORED",
        Some(version_id),
        None,
        None,
        "恢复历史版本快照（已自动保护当前稿）",
    )?;
    Ok((doc, guard_ver))
}

pub fn clear_article_versions(conn: &Connection, topic_id: &str) -> AppResult<usize> {
    let topic = get_topic(conn, topic_id)?;
    if topic.status == "ARCHIVED" {
        return Err(AppError::new("ERR-AR-002", "已归档主题只读，不可清空历史版本"));
    }
    let deleted = conn.execute(
        "DELETE FROM article_versions WHERE topic_id = ?1",
        params![topic_id],
    )?;
    if deleted > 0 {
        write_audit_log(
            conn,
            "AR",
            "AV_CLEARED",
            Some(topic_id),
            None,
            None,
            &format!("清空 {} 条历史版本快照", deleted),
        )?;
    }
    Ok(deleted)
}

pub fn record_refine_op(
    conn: &Connection,
    topic_id: &str,
    span_id: &str,
    action_type: &str,
    custom_instruction: Option<&str>,
    used_api: bool,
) -> AppResult<()> {
    let op_id = format!("ROP-{}", &Uuid::new_v4().simple().to_string()[..10]);
    conn.execute(
        "INSERT INTO refine_ops (op_id, topic_id, span_id, action_type, custom_instruction, used_api, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            op_id,
            topic_id,
            span_id,
            action_type,
            custom_instruction,
            if used_api { 1 } else { 0 },
            now_iso()
        ],
    )?;
    write_audit_log(
        conn,
        "AR",
        "SPAN_REFINED",
        Some(span_id),
        None,
        None,
        &format!("局部微调 ({}, api={})", action_type, used_api),
    )?;
    Ok(())
}
