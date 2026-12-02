use crate::error::{AppError, AppResult};
use crate::models::{LayoutUndoSnap, Link, Position};
use crate::storage::audit::write_audit_log;
use crate::storage::id_gen::{next_entity_id, now_iso};
use crate::storage::settings::list_rel_words;
use crate::storage::workspace::{get_capsule, get_topic, INBOX_TOPIC_ID};
use rusqlite::{params, Connection, OptionalExtension};
use std::collections::{HashMap, HashSet};
use uuid::Uuid;

pub fn list_links(conn: &Connection) -> AppResult<Vec<Link>> {
    let mut stmt = conn.prepare(
        "SELECT link_id, topic_id, source_capsule_id, target_capsule_id, relation_label,
                is_custom_word, origin_type, confirm_status, ai_batch_id, created_at, updated_at
         FROM links WHERE confirm_status != 'DISCONNECTED' ORDER BY created_at ASC, rowid ASC",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(Link {
            link_id: r.get(0)?,
            topic_id: r.get(1)?,
            source_capsule_id: r.get(2)?,
            target_capsule_id: r.get(3)?,
            relation_label: r.get(4)?,
            is_custom_word: r.get::<_, i64>(5)? != 0,
            origin_type: r.get(6)?,
            confirm_status: r.get(7)?,
            ai_batch_id: r.get(8)?,
            created_at: r.get(9)?,
            updated_at: r.get(10)?,
        })
    })?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

pub fn list_topic_links(conn: &Connection, topic_id: &str) -> AppResult<Vec<Link>> {
    Ok(list_links(conn)?
        .into_iter()
        .filter(|l| l.topic_id == topic_id)
        .collect())
}

pub fn get_link(conn: &Connection, link_id: &str) -> AppResult<Link> {
    conn.query_row(
        "SELECT link_id, topic_id, source_capsule_id, target_capsule_id, relation_label,
                is_custom_word, origin_type, confirm_status, ai_batch_id, created_at, updated_at
         FROM links WHERE link_id = ?1",
        params![link_id],
        |r| {
            Ok(Link {
                link_id: r.get(0)?,
                topic_id: r.get(1)?,
                source_capsule_id: r.get(2)?,
                target_capsule_id: r.get(3)?,
                relation_label: r.get(4)?,
                is_custom_word: r.get::<_, i64>(5)? != 0,
                origin_type: r.get(6)?,
                confirm_status: r.get(7)?,
                ai_batch_id: r.get(8)?,
                created_at: r.get(9)?,
                updated_at: r.get(10)?,
            })
        },
    )
    .optional()?
    .ok_or_else(|| AppError::new("ERR-CV-004", "未找到对应连线"))
}

pub fn ensure_writable_canvas_topic(conn: &Connection, topic_id: &str) -> AppResult<()> {
    if topic_id == INBOX_TOPIC_ID {
        return Err(AppError::new("ERR-CV-012", "自由暂存区不支持画布连线与 AI 操作"));
    }
    let topic = get_topic(conn, topic_id)?;
    if topic.status == "ARCHIVED" {
        return Err(AppError::new("ERR-CV-004", "已归档主题只读，请先恢复"));
    }
    if topic.status != "ACTIVE" {
        return Err(AppError::new("ERR-CV-004", "目标主题不可操作"));
    }
    Ok(())
}

pub fn validate_relation_label(raw: &str) -> AppResult<String> {
    let trimmed = raw.trim();
    let len = trimmed.chars().count();
    if len > 12 {
        return Err(AppError::new("ERR-CV-008", "关系词长度不能超过 12 个字符"));
    }
    Ok(trimmed.to_string())
}

pub fn create_manual_link(
    conn: &Connection,
    topic_id: &str,
    source_capsule_id: &str,
    target_capsule_id: &str,
    relation_label: Option<&str>,
) -> AppResult<Link> {
    ensure_writable_canvas_topic(conn, topic_id)?;
    if source_capsule_id == target_capsule_id {
        return Err(AppError::new("ERR-CV-005", "不能将胶囊连接到自身"));
    }

    let src = get_capsule(conn, source_capsule_id)?;
    let tgt = get_capsule(conn, target_capsule_id)?;
    if src.topic_id != topic_id || tgt.topic_id != topic_id || src.status != "ACTIVE" || tgt.status != "ACTIVE" {
        return Err(AppError::new("ERR-CV-004", "连线两端的胶囊必须同属当前活跃主题"));
    }

    // Check duplicate directed link (source -> target)
    let existing_id: Option<String> = conn
        .query_row(
            "SELECT link_id FROM links WHERE topic_id = ?1 AND source_capsule_id = ?2 AND target_capsule_id = ?3 AND confirm_status != 'DISCONNECTED'",
            params![topic_id, source_capsule_id, target_capsule_id],
            |r| r.get(0),
        )
        .optional()?;
    if let Some(eid) = existing_id {
        return Err(AppError::with_detail("ERR-CV-006", "两张胶囊间已存在同向连线", eid));
    }

    // Default to empty order-only relation ("") when not explicitly specified
    let label = match relation_label {
        Some(l) => validate_relation_label(l)?,
        None => String::new(),
    };

    let link_id = next_entity_id(conn, "LK")?;
    let now = now_iso();
    conn.execute(
        "INSERT INTO links (link_id, topic_id, source_capsule_id, target_capsule_id, relation_label, is_custom_word, origin_type, confirm_status, ai_batch_id, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, 0, 'MANUAL', 'CONFIRMED', NULL, ?6, ?6)",
        params![link_id, topic_id, source_capsule_id, target_capsule_id, label, now],
    )?;

    write_audit_log(conn, "CV", "LK_CREATED", Some(&link_id), None, None, "手动建立已确认实线")?;
    get_link(conn, &link_id)
}

pub fn update_link_label(
    conn: &Connection,
    link_id: &str,
    raw_label: &str,
    is_custom_word: bool,
) -> AppResult<Link> {
    let link = get_link(conn, link_id)?;
    ensure_writable_canvas_topic(conn, &link.topic_id)?;
    let label = validate_relation_label(raw_label)?;
    // Modifying label on an AI_SUGGESTED link also confirms it into a solid CONFIRMED link (PSC-002 / F004)
    conn.execute(
        "UPDATE links SET relation_label = ?1, is_custom_word = ?2, confirm_status = 'CONFIRMED', updated_at = ?3 WHERE link_id = ?4",
        params![label, if is_custom_word { 1 } else { 0 }, now_iso(), link_id],
    )?;
    write_audit_log(conn, "CV", "LK_UPDATED", Some(link_id), None, None, "修改连线关系词")?;
    get_link(conn, link_id)
}

pub fn reverse_link_direction(conn: &Connection, link_id: &str) -> AppResult<Link> {
    let link = get_link(conn, link_id)?;
    ensure_writable_canvas_topic(conn, &link.topic_id)?;

    let reverse_exists: Option<String> = conn
        .query_row(
            "SELECT link_id FROM links WHERE topic_id = ?1 AND source_capsule_id = ?2 AND target_capsule_id = ?3 AND confirm_status != 'DISCONNECTED' AND link_id != ?4",
            params![link.topic_id, link.target_capsule_id, link.source_capsule_id, link_id],
            |r| r.get(0),
        )
        .optional()?;
    if let Some(eid) = reverse_exists {
        return Err(AppError::with_detail("ERR-CV-006", "反向连线已存在，无法调换方向", eid));
    }

    // Reversing an AI_SUGGESTED link also confirms it to CONFIRMED (F004)
    conn.execute(
        "UPDATE links SET source_capsule_id = ?1, target_capsule_id = ?2, confirm_status = 'CONFIRMED', updated_at = ?3 WHERE link_id = ?4",
        params![link.target_capsule_id, link.source_capsule_id, now_iso(), link_id],
    )?;
    write_audit_log(conn, "CV", "LK_UPDATED", Some(link_id), None, None, "调换连线方向")?;
    get_link(conn, link_id)
}

pub fn disconnect_link(conn: &Connection, link_id: &str) -> AppResult<Link> {
    let link = get_link(conn, link_id)?;
    ensure_writable_canvas_topic(conn, &link.topic_id)?;
    conn.execute(
        "UPDATE links SET confirm_status = 'DISCONNECTED', updated_at = ?1 WHERE link_id = ?2",
        params![now_iso(), link_id],
    )?;
    write_audit_log(conn, "CV", "LK_DISCONNECTED", Some(link_id), None, None, "断开连线")?;
    get_link(conn, link_id)
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct ClearedLinkSnap {
    pub link_id: String,
    pub prev_status: String,
}

/// Clear all active (CONFIRMED + AI_SUGGESTED) links on a topic in one atomic step, returning snapshot for 1-click Undo.
pub fn clear_all_topic_links(conn: &Connection, topic_id: &str) -> AppResult<Vec<ClearedLinkSnap>> {
    ensure_writable_canvas_topic(conn, topic_id)?;
    let items: Vec<ClearedLinkSnap> = {
        let mut stmt = conn.prepare(
            "SELECT link_id, confirm_status FROM links WHERE topic_id = ?1 AND confirm_status != 'DISCONNECTED'",
        )?;
        let res = stmt
            .query_map(params![topic_id], |r| {
                Ok(ClearedLinkSnap {
                    link_id: r.get(0)?,
                    prev_status: r.get(1)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        res
    };

    if items.is_empty() {
        return Ok(items);
    }

    let now = now_iso();
    conn.execute(
        "UPDATE links SET confirm_status = 'DISCONNECTED', updated_at = ?1 WHERE topic_id = ?2 AND confirm_status != 'DISCONNECTED'",
        params![now, topic_id],
    )?;
    write_audit_log(
        conn,
        "CV",
        "LK_CLEARED_ALL",
        Some(topic_id),
        None,
        None,
        &format!("一键清空画布全部 {} 条连线", items.len()),
    )?;
    Ok(items)
}

pub fn confirm_link(conn: &Connection, link_id: &str) -> AppResult<Link> {
    let link = get_link(conn, link_id)?;
    ensure_writable_canvas_topic(conn, &link.topic_id)?;
    conn.execute(
        "UPDATE links SET confirm_status = 'CONFIRMED', updated_at = ?1 WHERE link_id = ?2",
        params![now_iso(), link_id],
    )?;
    write_audit_log(conn, "CV", "LK_CONFIRMED", Some(link_id), None, None, "确认 AI 虚线转为实线")?;
    get_link(conn, link_id)
}

pub fn confirm_all_topic_links(conn: &Connection, topic_id: &str) -> AppResult<Vec<String>> {
    ensure_writable_canvas_topic(conn, topic_id)?;
    let mut stmt = conn.prepare(
        "SELECT link_id FROM links WHERE topic_id = ?1 AND confirm_status = 'AI_SUGGESTED'",
    )?;
    let ids: Vec<String> = stmt
        .query_map(params![topic_id], |r| r.get(0))?
        .collect::<Result<Vec<String>, _>>()?;
    let now = now_iso();
    for id in &ids {
        conn.execute(
            "UPDATE links SET confirm_status = 'CONFIRMED', updated_at = ?1 WHERE link_id = ?2",
            params![now, id],
        )?;
    }
    if !ids.is_empty() {
        write_audit_log(
            conn,
            "CV",
            "LK_ALL_CONFIRMED",
            Some(topic_id),
            None,
            None,
            &format!("批量确认 {} 条 AI 虚线为实线", ids.len()),
        )?;
    }
    Ok(ids)
}

#[derive(Debug, Clone)]
pub struct SuggestedLinkInput {
    pub source_capsule_id: String,
    pub target_capsule_id: String,
    pub relation_label: String,
}

/// Apply validated AI link suggestions in place (never moving capsule positions or modifying raw_content or CONFIRMED links).
/// Clears prior unconfirmed AI_SUGGESTED links first and stores LayoutUndoSnap.
pub fn apply_ai_suggested_links(
    conn: &Connection,
    topic_id: &str,
    suggestions: &[SuggestedLinkInput],
) -> AppResult<(Vec<Link>, LayoutUndoSnap)> {
    ensure_writable_canvas_topic(conn, topic_id)?;
    let now = now_iso();
    let snap_id = format!("SNAP-{}", &Uuid::new_v4().simple().to_string()[..10]);

    // Capture current capsule positions (unchanged, recorded for LayoutUndoSnap contract)
    let mut before_positions: HashMap<String, Position> = HashMap::new();
    {
        let mut stmt = conn.prepare(
            "SELECT capsule_id, pos_x, pos_y FROM capsules WHERE topic_id = ?1 AND status = 'ACTIVE'",
        )?;
        let rows = stmt.query_map(params![topic_id], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, f64>(1)?, r.get::<_, f64>(2)?))
        })?;
        for r in rows {
            let (cid, x, y) = r?;
            before_positions.insert(cid, Position { x, y });
        }
    }

    // Clear previous unconfirmed AI_SUGGESTED links
    let replaced_link_ids: Vec<String> = {
        let mut stmt = conn.prepare(
            "SELECT link_id FROM links WHERE topic_id = ?1 AND confirm_status = 'AI_SUGGESTED'",
        )?;
        let res = stmt.query_map(params![topic_id], |r| r.get(0))?
            .collect::<Result<Vec<String>, _>>()?;
        res
    };
    for lid in &replaced_link_ids {
        conn.execute(
            "UPDATE links SET confirm_status = 'DISCONNECTED', updated_at = ?1 WHERE link_id = ?2",
            params![now, lid],
        )?;
    }

    let builtin_labels: HashSet<String> = list_rel_words(conn)?
        .into_iter()
        .map(|w| w.label)
        .collect();

    let mut added_links = Vec::new();
    let mut added_link_ids = Vec::new();
    for s in suggestions {
        let link_id = next_entity_id(conn, "LK")?;
        let is_custom = !s.relation_label.is_empty() && !builtin_labels.contains(&s.relation_label);
        conn.execute(
            "INSERT INTO links (link_id, topic_id, source_capsule_id, target_capsule_id, relation_label, is_custom_word, origin_type, confirm_status, ai_batch_id, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'AI_LINK', 'AI_SUGGESTED', ?7, ?8, ?8)",
            params![
                link_id,
                topic_id,
                s.source_capsule_id,
                s.target_capsule_id,
                s.relation_label,
                if is_custom { 1 } else { 0 },
                snap_id,
                now
            ],
        )?;
        added_link_ids.push(link_id.clone());
        added_links.push(get_link(conn, &link_id)?);
    }

    let snap = LayoutUndoSnap {
        snap_id: snap_id.clone(),
        topic_id: topic_id.to_string(),
        before_positions: before_positions.clone(),
        added_link_ids: added_link_ids.clone(),
        replaced_link_ids: replaced_link_ids.clone(),
        added_gap_ids: Vec::new(),
        is_reverted: false,
    };

    conn.execute(
        "INSERT INTO layout_undo_snaps (snap_id, topic_id, before_positions_json, added_link_ids_json, replaced_link_ids_json, added_gap_ids_json, is_reverted, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, '[]', 0, ?6)",
        params![
            snap_id,
            topic_id,
            serde_json::to_string(&before_positions)?,
            serde_json::to_string(&added_link_ids)?,
            serde_json::to_string(&replaced_link_ids)?,
            now
        ],
    )?;

    write_audit_log(
        conn,
        "CV",
        "AI_LAYOUT_APPLIED",
        Some(topic_id),
        None,
        None,
        &format!("原地生成 {} 条 AI 虚线建议", added_links.len()),
    )?;

    Ok((added_links, snap))
}

/// Protective revert of latest AI Link batch:
/// ONLY disconnects links in `added_link_ids` that are STILL `AI_SUGGESTED`!
/// Any link the user manually confirmed/edited/reversed into `CONFIRMED` is strictly preserved (F004 AC-F004-003).
pub fn revert_latest_ai_layout(conn: &Connection, topic_id: &str) -> AppResult<Option<LayoutUndoSnap>> {
    ensure_writable_canvas_topic(conn, topic_id)?;
    let row: Option<(String, String, String, String, String)> = conn
        .query_row(
            "SELECT snap_id, before_positions_json, added_link_ids_json, replaced_link_ids_json, added_gap_ids_json
             FROM layout_undo_snaps WHERE topic_id = ?1 AND is_reverted = 0
             ORDER BY created_at DESC, rowid DESC LIMIT 1",
            params![topic_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
        )
        .optional()?;

    let Some((snap_id, pos_json, added_json, replaced_json, gap_json)) = row else {
        // Fallback: disconnect any lingering AI_SUGGESTED links
        let now = now_iso();
        conn.execute(
            "UPDATE links SET confirm_status = 'DISCONNECTED', updated_at = ?1 WHERE topic_id = ?2 AND confirm_status = 'AI_SUGGESTED'",
            params![now, topic_id],
        )?;
        return Ok(None);
    };

    let before_positions: HashMap<String, Position> =
        serde_json::from_str(&pos_json).unwrap_or_default();
    let added_link_ids: Vec<String> = serde_json::from_str(&added_json).unwrap_or_default();
    let replaced_link_ids: Vec<String> = serde_json::from_str(&replaced_json).unwrap_or_default();
    let added_gap_ids: Vec<String> = serde_json::from_str(&gap_json).unwrap_or_default();
    let now = now_iso();

    // Disconnect ONLY unconfirmed AI_SUGGESTED links from this batch
    for lid in &added_link_ids {
        conn.execute(
            "UPDATE links SET confirm_status = 'DISCONNECTED', updated_at = ?1
             WHERE link_id = ?2 AND confirm_status = 'AI_SUGGESTED'",
            params![now, lid],
        )?;
    }

    // Restore previously replaced unconfirmed links if no directed conflict exists
    for old_lid in &replaced_link_ids {
        if let Ok(old_link) = get_link(conn, old_lid) {
            let conflict: Option<String> = conn
                .query_row(
                    "SELECT link_id FROM links WHERE topic_id = ?1 AND source_capsule_id = ?2 AND target_capsule_id = ?3 AND confirm_status != 'DISCONNECTED'",
                    params![topic_id, old_link.source_capsule_id, old_link.target_capsule_id],
                    |r| r.get(0),
                )
                .optional()?;
            if conflict.is_none() {
                conn.execute(
                    "UPDATE links SET confirm_status = 'AI_SUGGESTED', updated_at = ?1 WHERE link_id = ?2",
                    params![now, old_lid],
                )?;
            }
        }
    }

    // Dismiss any attached gaps from this batch
    for gid in &added_gap_ids {
        conn.execute(
            "UPDATE gap_marks SET status = 'DISMISSED' WHERE gap_id = ?1",
            params![gid],
        )?;
    }

    conn.execute(
        "UPDATE layout_undo_snaps SET is_reverted = 1 WHERE snap_id = ?1",
        params![snap_id],
    )?;

    write_audit_log(
        conn,
        "CV",
        "AI_LAYOUT_REVERTED",
        Some(topic_id),
        None,
        None,
        "保护式撤销本次 AI 关联（保留已确认实线）",
    )?;

    Ok(Some(LayoutUndoSnap {
        snap_id,
        topic_id: topic_id.to_string(),
        before_positions,
        added_link_ids,
        replaced_link_ids,
        added_gap_ids,
        is_reverted: true,
    }))
}

pub fn list_layout_snaps(conn: &Connection) -> AppResult<Vec<LayoutUndoSnap>> {
    let mut stmt = conn.prepare(
        "SELECT snap_id, topic_id, before_positions_json, added_link_ids_json, replaced_link_ids_json, added_gap_ids_json, is_reverted
         FROM layout_undo_snaps WHERE is_reverted = 0 ORDER BY created_at DESC",
    )?;
    let rows = stmt.query_map([], |r| {
        let pos_json: String = r.get(2)?;
        let added_json: String = r.get(3)?;
        let replaced_json: String = r.get(4)?;
        let gap_json: String = r.get(5)?;
        Ok(LayoutUndoSnap {
            snap_id: r.get(0)?,
            topic_id: r.get(1)?,
            before_positions: serde_json::from_str(&pos_json).unwrap_or_default(),
            added_link_ids: serde_json::from_str(&added_json).unwrap_or_default(),
            replaced_link_ids: serde_json::from_str(&replaced_json).unwrap_or_default(),
            added_gap_ids: serde_json::from_str(&gap_json).unwrap_or_default(),
            is_reverted: r.get::<_, i64>(6)? != 0,
        })
    })?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}
