use crate::error::{AppError, AppResult};
use crate::models::{Capsule, Tag, Topic, TrashItem};
use crate::storage::audit::write_audit_log;
use crate::storage::id_gen::{next_entity_id, now_iso};
use crate::storage::link::ClearedLinkSnap;
use crate::storage::SavepointGuard;
use chrono::{Duration, Local, NaiveDateTime};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use uuid::Uuid;

pub const INBOX_TOPIC_ID: &str = "TP-INBOX";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MoveCapsuleResult {
    pub capsule: Capsule,
    pub disconnected_link_ids: Vec<String>,
    pub disconnected_links: Vec<ClearedLinkSnap>,
    pub dismissed_gap_ids: Vec<String>,
    pub completed_interview_ids: Vec<String>,
    pub orig_topic_id: String,
    pub orig_x: f64,
    pub orig_y: f64,
}

pub fn list_topics(conn: &Connection) -> AppResult<Vec<Topic>> {
    let mut stmt = conn.prepare(
        "SELECT topic_id, title, is_inbox, status, sort_order, archived_at, created_at, updated_at, version
         FROM topics WHERE status IN ('SYSTEM_PINNED', 'ACTIVE', 'ARCHIVED')
         ORDER BY is_inbox DESC, sort_order ASC, created_at DESC",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(Topic {
            topic_id: r.get(0)?,
            title: r.get(1)?,
            is_inbox: r.get::<_, i64>(2)? != 0,
            status: r.get(3)?,
            sort_order: r.get(4)?,
            archived_at: r.get(5)?,
            created_at: r.get(6)?,
            updated_at: r.get(7)?,
            version: r.get(8)?,
        })
    })?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

pub fn get_topic(conn: &Connection, topic_id: &str) -> AppResult<Topic> {
    conn.query_row(
        "SELECT topic_id, title, is_inbox, status, sort_order, archived_at, created_at, updated_at, version
         FROM topics WHERE topic_id = ?1",
        params![topic_id],
        |r| {
            Ok(Topic {
                topic_id: r.get(0)?,
                title: r.get(1)?,
                is_inbox: r.get::<_, i64>(2)? != 0,
                status: r.get(3)?,
                sort_order: r.get(4)?,
                archived_at: r.get(5)?,
                created_at: r.get(6)?,
                updated_at: r.get(7)?,
                version: r.get(8)?,
            })
        },
    )
    .optional()?
    .ok_or_else(|| AppError::new("ERR-WK-003", "未找到对应主题"))
}

pub fn list_tags(conn: &Connection) -> AppResult<Vec<Tag>> {
    let mut stmt = conn.prepare("SELECT tag_id, name, created_at FROM tags ORDER BY name ASC")?;
    let rows = stmt.query_map([], |r| {
        Ok(Tag {
            tag_id: r.get(0)?,
            name: r.get(1)?,
            created_at: r.get(2)?,
        })
    })?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

pub fn get_or_create_tags(conn: &Connection, tag_names: &[String]) -> AppResult<Vec<String>> {
    let mut unique: Vec<String> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();
    for raw in tag_names {
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            continue;
        }
        let key = trimmed.to_lowercase();
        if seen.insert(key) {
            unique.push(trimmed.to_string());
        }
    }
    if unique.len() > 10 {
        return Err(AppError::new("ERR-WK-006", "单条胶囊最多添加 10 个标签"));
    }

    let now = now_iso();
    let mut ids = Vec::with_capacity(unique.len());
    for name in unique {
        let existing: Option<String> = conn
            .query_row(
                "SELECT tag_id FROM tags WHERE name = ?1",
                params![name],
                |r| r.get(0),
            )
            .optional()?;
        if let Some(tid) = existing {
            ids.push(tid);
        } else {
            let tid = format!("TG-{}", &Uuid::new_v4().simple().to_string()[..8]);
            conn.execute(
                "INSERT INTO tags (tag_id, name, created_at) VALUES (?1, ?2, ?3)",
                params![tid, name, now],
            )?;
            ids.push(tid);
        }
    }
    Ok(ids)
}

pub fn list_capsules(conn: &Connection) -> AppResult<Vec<Capsule>> {
    let mut stmt = conn.prepare(
        "SELECT capsule_id, topic_id, raw_content, char_count, source_type, origin_capsule_id,
                pos_x, pos_y, is_folded_origin, status, created_at, updated_at, version
         FROM capsules WHERE status = 'ACTIVE' ORDER BY created_at ASC, rowid ASC",
    )?;
    let mut capsules: Vec<Capsule> = stmt
        .query_map([], |r| {
            Ok(Capsule {
                capsule_id: r.get(0)?,
                topic_id: r.get(1)?,
                raw_content: r.get(2)?,
                char_count: r.get(3)?,
                tag_ids: Vec::new(),
                source_type: r.get(4)?,
                origin_capsule_id: r.get(5)?,
                pos_x: r.get(6)?,
                pos_y: r.get(7)?,
                is_folded_origin: r.get::<_, i64>(8)? != 0,
                status: r.get(9)?,
                created_at: r.get(10)?,
                updated_at: r.get(11)?,
                version: r.get(12)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;

    for cap in &mut capsules {
        cap.tag_ids = load_capsule_tag_ids(conn, &cap.capsule_id)?;
    }
    Ok(capsules)
}

pub fn load_capsule_tag_ids(conn: &Connection, capsule_id: &str) -> AppResult<Vec<String>> {
    let mut stmt =
        conn.prepare("SELECT tag_id FROM capsule_tags WHERE capsule_id = ?1 ORDER BY rowid ASC")?;
    let ids = stmt
        .query_map(params![capsule_id], |r| r.get(0))?
        .collect::<Result<Vec<String>, _>>()?;
    Ok(ids)
}

pub fn get_capsule(conn: &Connection, capsule_id: &str) -> AppResult<Capsule> {
    let mut cap = conn
        .query_row(
            "SELECT capsule_id, topic_id, raw_content, char_count, source_type, origin_capsule_id,
                    pos_x, pos_y, is_folded_origin, status, created_at, updated_at, version
             FROM capsules WHERE capsule_id = ?1",
            params![capsule_id],
            |r| {
                Ok(Capsule {
                    capsule_id: r.get(0)?,
                    topic_id: r.get(1)?,
                    raw_content: r.get(2)?,
                    char_count: r.get(3)?,
                    tag_ids: Vec::new(),
                    source_type: r.get(4)?,
                    origin_capsule_id: r.get(5)?,
                    pos_x: r.get(6)?,
                    pos_y: r.get(7)?,
                    is_folded_origin: r.get::<_, i64>(8)? != 0,
                    status: r.get(9)?,
                    created_at: r.get(10)?,
                    updated_at: r.get(11)?,
                    version: r.get(12)?,
                })
            },
        )
        .optional()?
        .ok_or_else(|| AppError::new("ERR-WK-003", "未找到对应灵感胶囊"))?;
    cap.tag_ids = load_capsule_tag_ids(conn, &cap.capsule_id)?;
    Ok(cap)
}

/// New/restored active topics receive min(sort_order) - 1 so they insert right beneath TP-INBOX (slot #2).
fn next_top_topic_sort_order(conn: &Connection) -> i64 {
    let min_order: Option<i64> = conn
        .query_row(
            "SELECT MIN(sort_order) FROM topics WHERE is_inbox = 0 AND status = 'ACTIVE'",
            [],
            |r| r.get(0),
        )
        .ok()
        .flatten();
    min_order.map(|m| m - 1).unwrap_or(0)
}

pub fn create_topic(conn: &Connection, raw_title: &str) -> AppResult<Topic> {
    let title = raw_title.trim();
    let final_title = if title.is_empty() { "未命名主题" } else { title };
    if final_title.chars().count() > 60 {
        return Err(AppError::new("ERR-WK-005", "主题标题不能超过 60 个字符"));
    }
    let topic_id = next_entity_id(conn, "TP")?;
    let sort_order = next_top_topic_sort_order(conn);
    let now = now_iso();
    conn.execute(
        "INSERT INTO topics (topic_id, title, is_inbox, status, sort_order, archived_at, created_at, updated_at, version)
         VALUES (?1, ?2, 0, 'ACTIVE', ?3, NULL, ?4, ?4, 1)",
        params![topic_id, final_title, sort_order, now],
    )?;
    write_audit_log(conn, "WK", "TP_CREATED", Some(&topic_id), None, None, "新建活跃主题")?;
    get_topic(conn, &topic_id)
}

pub fn rename_topic(
    conn: &Connection,
    topic_id: &str,
    new_title: &str,
    expected_version: Option<i64>,
) -> AppResult<Topic> {
    if topic_id == INBOX_TOPIC_ID {
        return Err(AppError::new("ERR-WK-002", "自由暂存区不可重命名"));
    }
    let topic = get_topic(conn, topic_id)?;
    if topic.status == "ARCHIVED" {
        return Err(AppError::new("ERR-WK-003", "已归档主题只读，请先恢复"));
    }
    if let Some(v) = expected_version {
        if topic.version != v {
            return Err(AppError::new("ERR-WK-007", "主题状态已变更，请重试"));
        }
    }
    let trimmed = new_title.trim();
    if trimmed.is_empty() {
        return Err(AppError::new("ERR-WK-001", "主题标题不能为空"));
    }
    if trimmed.chars().count() > 60 {
        return Err(AppError::new("ERR-WK-005", "主题标题不能超过 60 个字符"));
    }
    conn.execute(
        "UPDATE topics SET title = ?1, updated_at = ?2, version = version + 1 WHERE topic_id = ?3",
        params![trimmed, now_iso(), topic_id],
    )?;
    write_audit_log(conn, "WK", "TP_RENAMED", Some(topic_id), None, None, "重命名主题")?;
    get_topic(conn, topic_id)
}

pub fn reorder_topics(conn: &Connection, ordered_topic_ids: &[String]) -> AppResult<Vec<Topic>> {
    for (idx, tid) in ordered_topic_ids.iter().enumerate() {
        if tid == INBOX_TOPIC_ID {
            continue;
        }
        conn.execute(
            "UPDATE topics SET sort_order = ?1 WHERE topic_id = ?2 AND is_inbox = 0",
            params![idx as i64, tid],
        )?;
    }
    write_audit_log(conn, "WK", "TP_REORDERED", None, None, None, "调整活跃主题排序")?;
    list_topics(conn)
}

pub fn archive_topic(conn: &Connection, topic_id: &str) -> AppResult<Topic> {
    if topic_id == INBOX_TOPIC_ID {
        return Err(AppError::new("ERR-WK-002", "自由暂存区不可归档"));
    }
    let now = now_iso();
    conn.execute(
        "UPDATE topics SET status = 'ARCHIVED', archived_at = ?1, updated_at = ?1, version = version + 1 WHERE topic_id = ?2",
        params![now, topic_id],
    )?;
    // Sync ArticleDoc to READ_ONLY
    conn.execute(
        "UPDATE article_docs SET doc_status = 'READ_ONLY', updated_at = ?1 WHERE topic_id = ?2",
        params![now, topic_id],
    )?;
    write_audit_log(conn, "WK", "TP_ARCHIVED", Some(topic_id), None, None, "归档主题为只读")?;
    get_topic(conn, topic_id)
}

pub fn restore_archived_topic(conn: &Connection, topic_id: &str) -> AppResult<Topic> {
    if topic_id == INBOX_TOPIC_ID {
        return Err(AppError::new("ERR-WK-002", "自由暂存区无需恢复"));
    }
    let now = now_iso();
    let top_order = next_top_topic_sort_order(conn);
    conn.execute(
        "UPDATE topics SET status = 'ACTIVE', archived_at = NULL, sort_order = ?1, updated_at = ?2, version = version + 1 WHERE topic_id = ?3",
        params![top_order, now, topic_id],
    )?;
    // Restore ArticleDoc status (READY if spans exist, else EMPTY)
    conn.execute(
        "UPDATE article_docs
         SET doc_status = CASE WHEN plain_markdown != '' THEN 'READY' ELSE 'EMPTY' END, updated_at = ?1
         WHERE topic_id = ?2",
        params![now, topic_id],
    )?;
    write_audit_log(conn, "WK", "TP_RESTORED", Some(topic_id), None, None, "从归档恢复主题")?;
    get_topic(conn, topic_id)
}

pub fn compute_non_overlapping_pos(conn: &Connection, topic_id: &str) -> AppResult<(f64, f64)> {
    let mut stmt = conn.prepare(
        "SELECT pos_x, pos_y FROM capsules WHERE topic_id = ?1 AND status = 'ACTIVE' ORDER BY created_at ASC",
    )?;
    let existing: Vec<(f64, f64)> = stmt
        .query_map(params![topic_id], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<Vec<_>, _>>()?;

    // 3-column clean grid placement avoiding overlaps
    for idx in 0..500usize {
        let col = (idx % 3) as f64;
        let row = (idx / 3) as f64;
        let cx = 64.0 + col * 296.0;
        let cy = 64.0 + row * 176.0;
        let collides = existing
            .iter()
            .any(|(ex, ey)| (ex - cx).abs() < 220.0 && (ey - cy).abs() < 120.0);
        if !collides {
            return Ok((cx, cy));
        }
    }
    Ok((64.0, 64.0 + existing.len() as f64 * 160.0))
}

pub fn create_capsule(
    conn: &Connection,
    topic_id: &str,
    raw_content: &str,
    tag_names: &[String],
    source_type: &str,
    origin_capsule_id: Option<&str>,
    pos: Option<(f64, f64)>,
) -> AppResult<Capsule> {
    let trimmed = raw_content.trim();
    if trimmed.is_empty() {
        return Err(AppError::new("ERR-WK-001", "灵感内容不能为空"));
    }
    let char_count = trimmed.chars().count() as i64;
    if char_count > 5000 {
        return Err(AppError::new("ERR-WK-005", "单条灵感正文不能超过 5000 字"));
    }

    let topic = get_topic(conn, topic_id)?;
    if topic.status == "ARCHIVED" {
        return Err(AppError::new("ERR-WK-003", "已归档主题只读，不可写入胶囊"));
    }
    if topic.status != "ACTIVE" && topic.status != "SYSTEM_PINNED" {
        return Err(AppError::new("ERR-WK-003", "目标主题不可写入"));
    }

    let tag_ids = get_or_create_tags(conn, tag_names)?;
    let (px, py) = match pos {
        Some(p) => p,
        None => compute_non_overlapping_pos(conn, topic_id)?,
    };

    let capsule_id = next_entity_id(conn, "CP")?;
    let now = now_iso();
    conn.execute(
        "INSERT INTO capsules (capsule_id, topic_id, raw_content, char_count, source_type, origin_capsule_id, pos_x, pos_y, is_folded_origin, status, created_at, updated_at, version)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 0, 'ACTIVE', ?9, ?9, 1)",
        params![
            capsule_id,
            topic_id,
            trimmed,
            char_count,
            source_type,
            origin_capsule_id,
            px,
            py,
            now
        ],
    )?;
    for tid in &tag_ids {
        conn.execute(
            "INSERT OR IGNORE INTO capsule_tags (capsule_id, tag_id) VALUES (?1, ?2)",
            params![capsule_id, tid],
        )?;
    }

    write_audit_log(
        conn,
        "WK",
        "CP_CREATED",
        Some(&capsule_id),
        None,
        None,
        &format!("创建灵感胶囊 (topic={}, chars={})", topic_id, char_count),
    )?;
    get_capsule(conn, &capsule_id)
}

pub fn update_capsule(
    conn: &Connection,
    capsule_id: &str,
    raw_content: Option<&str>,
    tag_names: Option<&[String]>,
    pos: Option<(f64, f64)>,
    expected_version: Option<i64>,
) -> AppResult<Capsule> {
    let cap = get_capsule(conn, capsule_id)?;
    let topic = get_topic(conn, &cap.topic_id)?;
    if topic.status == "ARCHIVED" {
        return Err(AppError::new("ERR-WK-003", "已归档主题只读，不可编辑胶囊"));
    }
    if let Some(v) = expected_version {
        if cap.version != v {
            return Err(AppError::new("ERR-WK-007", "胶囊版本冲突，请刷新后重试"));
        }
    }

    let next_content = match raw_content {
        Some(c) => {
            let trimmed = c.trim();
            if trimmed.is_empty() {
                return Err(AppError::new("ERR-WK-001", "灵感内容不能为空"));
            }
            if trimmed.chars().count() > 5000 {
                return Err(AppError::new("ERR-WK-005", "单条灵感正文不能超过 5000 字"));
            }
            trimmed.to_string()
        }
        None => cap.raw_content.clone(),
    };
    let next_chars = next_content.chars().count() as i64;
    let (next_x, next_y) = pos.unwrap_or((cap.pos_x, cap.pos_y));

    if let Some(names) = tag_names {
        let tag_ids = get_or_create_tags(conn, names)?;
        conn.execute("DELETE FROM capsule_tags WHERE capsule_id = ?1", params![capsule_id])?;
        for tid in tag_ids {
            conn.execute(
                "INSERT OR IGNORE INTO capsule_tags (capsule_id, tag_id) VALUES (?1, ?2)",
                params![capsule_id, tid],
            )?;
        }
    }

    conn.execute(
        "UPDATE capsules SET raw_content = ?1, char_count = ?2, pos_x = ?3, pos_y = ?4, updated_at = ?5, version = version + 1
         WHERE capsule_id = ?6",
        params![next_content, next_chars, next_x, next_y, now_iso(), capsule_id],
    )?;

    write_audit_log(conn, "WK", "CP_UPDATED", Some(capsule_id), None, None, "更新灵感胶囊")?;
    get_capsule(conn, capsule_id)
}

/// Atomic cross-zone move (canvas <-> inbox or topic <-> topic):
/// Automatically disconnects all links, dismisses open GapMarks, and completes active InterviewSessions (PSC-004).
pub fn move_capsule(
    conn: &Connection,
    capsule_id: &str,
    to_topic_id: &str,
    target_pos: Option<(f64, f64)>,
    expected_version: Option<i64>,
) -> AppResult<MoveCapsuleResult> {
    let cap = get_capsule(conn, capsule_id)?;
    let from_topic = get_topic(conn, &cap.topic_id)?;
    let to_topic = get_topic(conn, to_topic_id)?;

    if from_topic.status == "ARCHIVED" || to_topic.status == "ARCHIVED" {
        return Err(AppError::new("ERR-WK-003", "已归档主题只读，禁止迁入或迁出"));
    }
    if let Some(v) = expected_version {
        if cap.version != v {
            return Err(AppError::new("ERR-WK-007", "胶囊版本冲突，请刷新后重试"));
        }
    }

    let orig_topic_id = cap.topic_id.clone();
    let orig_x = cap.pos_x;
    let orig_y = cap.pos_y;
    let now = now_iso();

    let mut disconnected_links: Vec<ClearedLinkSnap> = Vec::new();
    let mut disconnected_link_ids: Vec<String> = Vec::new();
    let mut dismissed_gap_ids = Vec::new();
    let mut completed_interview_ids = Vec::new();

    if orig_topic_id != to_topic_id {
        // Cascade unbind links (recording exact prior confirm_status for lossless Undo)
        {
            let mut stmt = conn.prepare(
                "SELECT link_id, confirm_status FROM links WHERE topic_id = ?1 AND confirm_status != 'DISCONNECTED'
                 AND (source_capsule_id = ?2 OR target_capsule_id = ?2)",
            )?;
            disconnected_links = stmt
                .query_map(params![orig_topic_id, capsule_id], |r| {
                    Ok(ClearedLinkSnap {
                        link_id: r.get(0)?,
                        prev_status: r.get(1)?,
                    })
                })?
                .collect::<Result<Vec<_>, _>>()?;
            disconnected_link_ids = disconnected_links
                .iter()
                .map(|l| l.link_id.clone())
                .collect();
        }
        for lid in &disconnected_link_ids {
            conn.execute(
                "UPDATE links SET confirm_status = 'DISCONNECTED', updated_at = ?1 WHERE link_id = ?2",
                params![now, lid],
            )?;
        }

        // Cascade dismiss OPEN gap_marks referencing this capsule
        {
            let mut stmt = conn.prepare(
                "SELECT gap_id, anchor_capsule_ids_json FROM gap_marks WHERE topic_id = ?1 AND status = 'OPEN'",
            )?;
            let rows: Vec<(String, String)> = stmt
                .query_map(params![orig_topic_id], |r| Ok((r.get(0)?, r.get(1)?)))?
                .collect::<Result<Vec<_>, _>>()?;
            for (gid, json_str) in rows {
                let ids: Vec<String> = serde_json::from_str(&json_str).unwrap_or_default();
                if ids.iter().any(|id| id == capsule_id) {
                    dismissed_gap_ids.push(gid);
                }
            }
        }
        for gid in &dismissed_gap_ids {
            conn.execute(
                "UPDATE gap_marks SET status = 'DISMISSED' WHERE gap_id = ?1",
                params![gid],
            )?;
        }

        // Cascade complete ACTIVE interview_sessions targeting this capsule
        {
            let mut stmt = conn.prepare(
                "SELECT interview_id FROM interview_sessions WHERE topic_id = ?1 AND target_capsule_id = ?2 AND status = 'ACTIVE'",
            )?;
            completed_interview_ids = stmt
                .query_map(params![orig_topic_id, capsule_id], |r| r.get(0))?
                .collect::<Result<Vec<String>, _>>()?;
        }
        for iv_id in &completed_interview_ids {
            conn.execute(
                "UPDATE interview_sessions SET status = 'COMPLETED', updated_at = ?1 WHERE interview_id = ?2",
                params![now, iv_id],
            )?;
        }
    }

    let (nx, ny) = match target_pos {
        Some(p) => p,
        None => compute_non_overlapping_pos(conn, to_topic_id)?,
    };

    conn.execute(
        "UPDATE capsules SET topic_id = ?1, pos_x = ?2, pos_y = ?3, updated_at = ?4, version = version + 1 WHERE capsule_id = ?5",
        params![to_topic_id, nx, ny, now, capsule_id],
    )?;

    write_audit_log(
        conn,
        "WK",
        "CP_MOVED",
        Some(capsule_id),
        None,
        None,
        &format!(
            "跨区移动 {} -> {} (解绑连线 {}, 缺口 {})",
            orig_topic_id,
            to_topic_id,
            disconnected_link_ids.len(),
            dismissed_gap_ids.len()
        ),
    )?;

    Ok(MoveCapsuleResult {
        capsule: get_capsule(conn, capsule_id)?,
        disconnected_link_ids,
        disconnected_links,
        dismissed_gap_ids,
        completed_interview_ids,
        orig_topic_id,
        orig_x,
        orig_y,
    })
}

pub fn copy_capsule(
    conn: &Connection,
    capsule_id: &str,
    target_topic_id: &str,
    target_pos: Option<(f64, f64)>,
) -> AppResult<Capsule> {
    let orig = get_capsule(conn, capsule_id)?;
    let target = get_topic(conn, target_topic_id)?;
    if target.status == "ARCHIVED" {
        return Err(AppError::new("ERR-WK-003", "已归档主题只读，不可复制副本"));
    }

    let tag_names: Vec<String> = {
        let mut stmt = conn.prepare(
            "SELECT t.name FROM tags t JOIN capsule_tags ct ON t.tag_id = ct.tag_id WHERE ct.capsule_id = ?1",
        )?;
        let res = stmt.query_map(params![capsule_id], |r| r.get(0))?
            .collect::<Result<Vec<String>, _>>()?;
        res
    };

    let pos = match target_pos {
        Some(p) => Some(p),
        None if orig.topic_id == target_topic_id => Some((orig.pos_x + 28.0, orig.pos_y + 28.0)),
        None => None,
    };

    create_capsule(
        conn,
        target_topic_id,
        &orig.raw_content,
        &tag_names,
        "COPY",
        Some(&orig.capsule_id),
        pos,
    )
}

pub fn create_topic_from_capsules(
    conn: &Connection,
    title: &str,
    capsule_ids: &[String],
) -> AppResult<(Topic, Vec<MoveCapsuleResult>)> {
    if capsule_ids.is_empty() {
        return Err(AppError::new("ERR-WK-004", "请先选择至少 1 条灵感胶囊"));
    }
    let topic = create_topic(conn, title)?;
    let mut moved = Vec::new();
    for (idx, cid) in capsule_ids.iter().enumerate() {
        let col = (idx % 3) as f64;
        let row = (idx / 3) as f64;
        let res = move_capsule(
            conn,
            cid,
            &topic.topic_id,
            Some((64.0 + col * 296.0, 64.0 + row * 176.0)),
            None,
        )?;
        moved.push(res);
    }
    Ok((topic, moved))
}

// ---- Trash (30-day reversible soft delete) ----

fn get_retention_days(conn: &Connection) -> i64 {
    conn.query_row(
        "SELECT trash_retention_days FROM app_prefs WHERE pref_id = 'default'",
        [],
        |r| r.get(0),
    )
    .unwrap_or(30)
}

pub fn soft_delete_topic(conn: &Connection, topic_id: &str) -> AppResult<TrashItem> {
    if topic_id == INBOX_TOPIC_ID {
        return Err(AppError::new("ERR-WK-002", "自由暂存区不可删除"));
    }
    let topic = get_topic(conn, topic_id)?;
    let now = Local::now();
    let retention = get_retention_days(conn);
    let now_s = now.format("%Y-%m-%d %H:%M:%S").to_string();
    let exp_s = (now + Duration::days(retention))
        .format("%Y-%m-%d %H:%M:%S")
        .to_string();

    conn.execute(
        "UPDATE topics SET status = 'TRASHED', updated_at = ?1, version = version + 1 WHERE topic_id = ?2",
        params![now_s, topic_id],
    )?;
    let trash_id = format!("TR-{}", &Uuid::new_v4().simple().to_string()[..10]);
    conn.execute(
        "INSERT INTO trash_items (trash_id, entity_type, entity_id, summary, origin_topic_id, prev_status, deleted_at, expire_at)
         VALUES (?1, 'TOPIC', ?2, ?3, NULL, ?4, ?5, ?6)",
        params![trash_id, topic_id, topic.title, topic.status, now_s, exp_s],
    )?;

    write_audit_log(conn, "WK", "TP_TRASHED", Some(topic_id), None, None, "主题软删除入废纸篓")?;
    get_trash_item(conn, &trash_id)
}

pub fn soft_delete_capsule(
    conn: &Connection,
    capsule_id: &str,
) -> AppResult<(TrashItem, Vec<ClearedLinkSnap>)> {
    let cap = get_capsule(conn, capsule_id)?;
    let topic = get_topic(conn, &cap.topic_id)?;
    if topic.status == "ARCHIVED" {
        return Err(AppError::new("ERR-WK-003", "已归档主题只读，不可删除胶囊"));
    }

    let now = Local::now();
    let retention = get_retention_days(conn);
    let now_s = now.format("%Y-%m-%d %H:%M:%S").to_string();
    let exp_s = (now + Duration::days(retention))
        .format("%Y-%m-%d %H:%M:%S")
        .to_string();

    // Cascade disconnect links (preserving prior status for undo) & dismiss gaps & complete interviews
    let disconnected_links: Vec<ClearedLinkSnap> = {
        let mut stmt = conn.prepare(
            "SELECT link_id, confirm_status FROM links WHERE topic_id = ?1 AND confirm_status != 'DISCONNECTED'
             AND (source_capsule_id = ?2 OR target_capsule_id = ?2)",
        )?;
        let res = stmt
            .query_map(params![cap.topic_id, capsule_id], |r| {
                Ok(ClearedLinkSnap {
                    link_id: r.get(0)?,
                    prev_status: r.get(1)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        res
    };
    for snap in &disconnected_links {
        conn.execute(
            "UPDATE links SET confirm_status = 'DISCONNECTED', updated_at = ?1 WHERE link_id = ?2",
            params![now_s, snap.link_id],
        )?;
    }
    conn.execute(
        "UPDATE interview_sessions SET status = 'COMPLETED', updated_at = ?1 WHERE target_capsule_id = ?2 AND status = 'ACTIVE'",
        params![now_s, capsule_id],
    )?;

    conn.execute(
        "UPDATE capsules SET status = 'TRASHED', updated_at = ?1, version = version + 1 WHERE capsule_id = ?2",
        params![now_s, capsule_id],
    )?;

    let summary: String = cap.raw_content.chars().take(42).collect();
    let trash_id = format!("TR-{}", &Uuid::new_v4().simple().to_string()[..10]);
    conn.execute(
        "INSERT INTO trash_items (trash_id, entity_type, entity_id, summary, origin_topic_id, prev_status, deleted_at, expire_at)
         VALUES (?1, 'CAPSULE', ?2, ?3, ?4, 'ACTIVE', ?5, ?6)",
        params![trash_id, capsule_id, summary, cap.topic_id, now_s, exp_s],
    )?;

    write_audit_log(conn, "WK", "CP_TRASHED", Some(capsule_id), None, None, "胶囊软删除入废纸篓")?;
    Ok((get_trash_item(conn, &trash_id)?, disconnected_links))
}

fn calc_days_remaining(expire_at: &str) -> i64 {
    let now = Local::now().naive_local();
    if let Ok(exp) = NaiveDateTime::parse_from_str(expire_at, "%Y-%m-%d %H:%M:%S") {
        let secs = (exp - now).num_seconds();
        if secs <= 0 {
            0
        } else {
            (secs + 86399) / 86400
        }
    } else {
        30
    }
}

pub fn get_trash_item(conn: &Connection, trash_id: &str) -> AppResult<TrashItem> {
    conn.query_row(
        "SELECT trash_id, entity_type, entity_id, summary, origin_topic_id, deleted_at, expire_at
         FROM trash_items WHERE trash_id = ?1",
        params![trash_id],
        |r| {
            let expire_at: String = r.get(6)?;
            let days = calc_days_remaining(&expire_at);
            Ok(TrashItem {
                trash_id: r.get(0)?,
                entity_type: r.get(1)?,
                entity_id: r.get(2)?,
                summary: r.get(3)?,
                origin_topic_id: r.get(4)?,
                deleted_at: r.get(5)?,
                expire_at,
                days_remaining: days,
            })
        },
    )
    .optional()?
    .ok_or_else(|| AppError::new("ERR-WK-003", "废纸篓条目不存在"))
}

pub fn list_trash_items(conn: &Connection) -> AppResult<Vec<TrashItem>> {
    let mut stmt = conn.prepare(
        "SELECT trash_id, entity_type, entity_id, summary, origin_topic_id, deleted_at, expire_at
         FROM trash_items ORDER BY deleted_at DESC, rowid DESC",
    )?;
    let rows = stmt.query_map([], |r| {
        let expire_at: String = r.get(6)?;
        let days = calc_days_remaining(&expire_at);
        Ok(TrashItem {
            trash_id: r.get(0)?,
            entity_type: r.get(1)?,
            entity_id: r.get(2)?,
            summary: r.get(3)?,
            origin_topic_id: r.get(4)?,
            deleted_at: r.get(5)?,
            expire_at,
            days_remaining: days,
        })
    })?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RestoreTrashResult {
    pub entity_type: String,
    pub entity_id: String,
    pub fell_back_to_inbox: bool,
}

pub fn restore_trash_item(conn: &Connection, trash_id: &str) -> AppResult<RestoreTrashResult> {
    let (entity_type, entity_id, origin_topic_id, prev_status): (
        String,
        String,
        Option<String>,
        String,
    ) = conn
        .query_row(
            "SELECT entity_type, entity_id, origin_topic_id, prev_status FROM trash_items WHERE trash_id = ?1",
            params![trash_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )
        .optional()?
        .ok_or_else(|| AppError::new("ERR-WK-003", "废纸篓条目不存在"))?;

    let now = now_iso();
    let mut fell_back_to_inbox = false;

    if entity_type == "TOPIC" {
        let target_status = if prev_status == "ARCHIVED" { "ARCHIVED" } else { "ACTIVE" };
        let sort_order = if target_status == "ACTIVE" {
            next_top_topic_sort_order(conn)
        } else {
            0
        };
        conn.execute(
            "UPDATE topics SET status = ?1, sort_order = ?2, updated_at = ?3, version = version + 1 WHERE topic_id = ?4",
            params![target_status, sort_order, now, entity_id],
        )?;
    } else {
        // Capsule restore: if origin topic is no longer ACTIVE/SYSTEM_PINNED, fall back to TP-INBOX (PSC-004)
        let target_tid = match origin_topic_id.as_deref() {
            Some(tid) => match get_topic(conn, tid) {
                Ok(t) if t.status == "ACTIVE" || t.status == "SYSTEM_PINNED" => tid.to_string(),
                _ => {
                    fell_back_to_inbox = true;
                    INBOX_TOPIC_ID.to_string()
                }
            },
            None => {
                fell_back_to_inbox = true;
                INBOX_TOPIC_ID.to_string()
            }
        };
        conn.execute(
            "UPDATE capsules SET status = 'ACTIVE', topic_id = ?1, updated_at = ?2, version = version + 1 WHERE capsule_id = ?3",
            params![target_tid, now, entity_id],
        )?;
    }

    conn.execute("DELETE FROM trash_items WHERE trash_id = ?1", params![trash_id])?;
    write_audit_log(
        conn,
        "WK",
        "TRASH_RESTORED",
        Some(&entity_id),
        None,
        None,
        &format!("恢复废纸篓条目 ({})", entity_type),
    )?;
    Ok(RestoreTrashResult {
        entity_type,
        entity_id,
        fell_back_to_inbox,
    })
}

/// Physically delete a purged TOPIC (and all dependent rows) or CAPSULE from SQLite.
/// `id_sequences` retains monotonic counters independently so entity IDs are never reused.
pub fn hard_delete_entity(conn: &Connection, entity_type: &str, entity_id: &str) -> AppResult<()> {
    if entity_type == "TOPIC" {
        conn.execute("DELETE FROM refine_ops WHERE topic_id = ?1", params![entity_id])?;
        conn.execute("DELETE FROM article_versions WHERE topic_id = ?1", params![entity_id])?;
        conn.execute("DELETE FROM style_cache_entries WHERE topic_id = ?1", params![entity_id])?;
        conn.execute("DELETE FROM article_docs WHERE topic_id = ?1", params![entity_id])?;
        conn.execute("DELETE FROM layout_undo_snaps WHERE topic_id = ?1", params![entity_id])?;
        conn.execute("DELETE FROM interview_sessions WHERE topic_id = ?1", params![entity_id])?;
        conn.execute("DELETE FROM gap_marks WHERE topic_id = ?1", params![entity_id])?;
        conn.execute("DELETE FROM links WHERE topic_id = ?1", params![entity_id])?;
        conn.execute("DELETE FROM capsules WHERE topic_id = ?1", params![entity_id])?;
        conn.execute("DELETE FROM topics WHERE topic_id = ?1", params![entity_id])?;
    } else if entity_type == "CAPSULE" {
        conn.execute(
            "DELETE FROM links WHERE source_capsule_id = ?1 OR target_capsule_id = ?1",
            params![entity_id],
        )?;
        conn.execute(
            "DELETE FROM interview_sessions WHERE target_capsule_id = ?1",
            params![entity_id],
        )?;
        conn.execute("DELETE FROM capsules WHERE capsule_id = ?1", params![entity_id])?;
    }
    Ok(())
}

pub fn purge_trash_item(conn: &Connection, trash_id: &str) -> AppResult<()> {
    let item = get_trash_item(conn, trash_id)?;
    let sp = SavepointGuard::begin(conn, "sp_purge_trash_item")?;
    hard_delete_entity(conn, &item.entity_type, &item.entity_id)?;
    conn.execute("DELETE FROM trash_items WHERE trash_id = ?1", params![trash_id])?;
    write_audit_log(
        conn,
        "WK",
        "TRASH_PURGED",
        Some(&item.entity_id),
        None,
        None,
        "彻底物理清除废纸篓条目（编码永不复用）",
    )?;
    sp.commit()?;
    Ok(())
}

pub fn empty_trash(conn: &Connection) -> AppResult<usize> {
    let items = list_trash_items(conn)?;
    let count = items.len();
    let sp = SavepointGuard::begin(conn, "sp_empty_trash")?;
    for item in items {
        purge_trash_item(conn, &item.trash_id)?;
    }
    sp.commit()?;
    Ok(count)
}
