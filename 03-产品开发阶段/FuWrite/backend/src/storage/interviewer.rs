use crate::error::{AppError, AppResult};
use crate::models::{Capsule, GapMark, InterviewSession, InterviewTurn, Link, SplitDraftItem};
use crate::storage::audit::write_audit_log;
use crate::storage::id_gen::{next_entity_id, now_iso};
use crate::storage::link::{ensure_writable_canvas_topic, get_link, validate_relation_label};
use crate::storage::settings::list_rel_words;
use crate::storage::workspace::{create_capsule, get_capsule};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

pub const MAX_INTERVIEW_ROUNDS: i64 = 5;

pub fn list_gap_marks(conn: &Connection) -> AppResult<Vec<GapMark>> {
    let mut stmt = conn.prepare(
        "SELECT gap_id, topic_id, anchor_type, anchor_capsule_ids_json, gap_summary, status, ai_batch_id
         FROM gap_marks WHERE status = 'OPEN' ORDER BY created_at ASC, rowid ASC",
    )?;
    let rows = stmt.query_map([], |r| {
        let ids_json: String = r.get(3)?;
        let ids: Vec<String> = serde_json::from_str(&ids_json).unwrap_or_default();
        Ok(GapMark {
            gap_id: r.get(0)?,
            topic_id: r.get(1)?,
            anchor_type: r.get(2)?,
            anchor_capsule_ids: ids,
            gap_summary: r.get(4)?,
            status: r.get(5)?,
            ai_batch_id: r.get(6)?,
        })
    })?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

pub fn get_gap_mark(conn: &Connection, gap_id: &str) -> AppResult<GapMark> {
    conn.query_row(
        "SELECT gap_id, topic_id, anchor_type, anchor_capsule_ids_json, gap_summary, status, ai_batch_id
         FROM gap_marks WHERE gap_id = ?1",
        params![gap_id],
        |r| {
            let ids_json: String = r.get(3)?;
            let ids: Vec<String> = serde_json::from_str(&ids_json).unwrap_or_default();
            Ok(GapMark {
                gap_id: r.get(0)?,
                topic_id: r.get(1)?,
                anchor_type: r.get(2)?,
                anchor_capsule_ids: ids,
                gap_summary: r.get(4)?,
                status: r.get(5)?,
                ai_batch_id: r.get(6)?,
            })
        },
    )
    .optional()?
    .ok_or_else(|| AppError::new("ERR-CV-004", "未找到对应逻辑缺口"))
}

#[derive(Debug, Clone)]
pub struct NewGapInput {
    pub anchor_type: String,
    pub anchor_capsule_ids: Vec<String>,
    pub gap_summary: String,
}

/// Replace OPEN gaps for a topic with fresh findings from independent "帮我查漏".
pub fn replace_topic_gaps(
    conn: &Connection,
    topic_id: &str,
    gaps: &[NewGapInput],
) -> AppResult<Vec<GapMark>> {
    ensure_writable_canvas_topic(conn, topic_id)?;
    let now = now_iso();
    let batch_id = format!("GAPB-{}", &Uuid::new_v4().simple().to_string()[..8]);

    conn.execute(
        "UPDATE gap_marks SET status = 'DISMISSED' WHERE topic_id = ?1 AND status = 'OPEN'",
        params![topic_id],
    )?;

    let mut created = Vec::new();
    for g in gaps.iter().take(3) {
        let gap_id = format!("GAP-{}", &Uuid::new_v4().simple().to_string()[..8]);
        let summary: String = g.gap_summary.trim().chars().take(18).collect();
        if summary.is_empty() || g.anchor_capsule_ids.is_empty() {
            continue;
        }
        conn.execute(
            "INSERT INTO gap_marks (gap_id, topic_id, anchor_type, anchor_capsule_ids_json, gap_summary, status, ai_batch_id, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, 'OPEN', ?6, ?7)",
            params![
                gap_id,
                topic_id,
                g.anchor_type,
                serde_json::to_string(&g.anchor_capsule_ids)?,
                summary,
                batch_id,
                now
            ],
        )?;
        created.push(get_gap_mark(conn, &gap_id)?);
    }

    write_audit_log(
        conn,
        "CV",
        "GAPS_FOUND",
        Some(topic_id),
        None,
        None,
        &format!("主动查漏标记 {} 处缺口", created.len()),
    )?;
    Ok(created)
}

pub fn dismiss_gap_mark(conn: &Connection, gap_id: &str) -> AppResult<()> {
    let gap = get_gap_mark(conn, gap_id)?;
    ensure_writable_canvas_topic(conn, &gap.topic_id)?;
    conn.execute(
        "UPDATE gap_marks SET status = 'DISMISSED' WHERE gap_id = ?1",
        params![gap_id],
    )?;
    Ok(())
}

// ---- Interviews ----

pub fn list_interviews(conn: &Connection) -> AppResult<Vec<InterviewSession>> {
    let mut stmt = conn.prepare(
        "SELECT interview_id, topic_id, gap_id, target_capsule_id, status, round_count
         FROM interview_sessions WHERE status = 'ACTIVE' ORDER BY created_at DESC",
    )?;
    let mut sessions: Vec<InterviewSession> = stmt
        .query_map([], |r| {
            Ok(InterviewSession {
                interview_id: r.get(0)?,
                topic_id: r.get(1)?,
                gap_id: r.get(2)?,
                target_capsule_id: r.get(3)?,
                status: r.get(4)?,
                round_count: r.get(5)?,
                turns: Vec::new(),
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;

    for s in &mut sessions {
        s.turns = load_interview_turns(conn, &s.interview_id)?;
    }
    Ok(sessions)
}

pub fn load_interview_turns(conn: &Connection, interview_id: &str) -> AppResult<Vec<InterviewTurn>> {
    let mut stmt = conn.prepare(
        "SELECT turn_id, round_no, question_text, answer_text, generated_capsule_id, turn_status
         FROM interview_turns WHERE interview_id = ?1 ORDER BY round_no ASC, rowid ASC",
    )?;
    let turns = stmt
        .query_map(params![interview_id], |r| {
            Ok(InterviewTurn {
                turn_id: r.get(0)?,
                round_no: r.get(1)?,
                question_text: r.get(2)?,
                answer_text: r.get(3)?,
                generated_capsule_id: r.get(4)?,
                turn_status: r.get(5)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(turns)
}

pub fn get_interview_session(conn: &Connection, interview_id: &str) -> AppResult<InterviewSession> {
    let mut s = conn
        .query_row(
            "SELECT interview_id, topic_id, gap_id, target_capsule_id, status, round_count
             FROM interview_sessions WHERE interview_id = ?1",
            params![interview_id],
            |r| {
                Ok(InterviewSession {
                    interview_id: r.get(0)?,
                    topic_id: r.get(1)?,
                    gap_id: r.get(2)?,
                    target_capsule_id: r.get(3)?,
                    status: r.get(4)?,
                    round_count: r.get(5)?,
                    turns: Vec::new(),
                })
            },
        )
        .optional()?
        .ok_or_else(|| AppError::new("ERR-CV-010", "采访会话不存在"))?;
    s.turns = load_interview_turns(conn, &s.interview_id)?;
    Ok(s)
}

pub fn create_interview_session(
    conn: &Connection,
    topic_id: &str,
    gap_id: Option<&str>,
    target_capsule_id: &str,
    first_question: &str,
) -> AppResult<InterviewSession> {
    ensure_writable_canvas_topic(conn, topic_id)?;
    let now = now_iso();
    // Close any prior active interview on the same topic
    conn.execute(
        "UPDATE interview_sessions SET status = 'COMPLETED', updated_at = ?1 WHERE topic_id = ?2 AND status = 'ACTIVE'",
        params![now, topic_id],
    )?;

    let interview_id = next_entity_id(conn, "IV")?;
    conn.execute(
        "INSERT INTO interview_sessions (interview_id, topic_id, gap_id, target_capsule_id, status, round_count, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, 'ACTIVE', 1, ?5, ?5)",
        params![interview_id, topic_id, gap_id, target_capsule_id, now],
    )?;
    let turn_id = format!("TRN-{}", &Uuid::new_v4().simple().to_string()[..8]);
    conn.execute(
        "INSERT INTO interview_turns (turn_id, interview_id, round_no, question_text, answer_text, generated_capsule_id, turn_status, created_at)
         VALUES (?1, ?2, 1, ?3, NULL, NULL, 'ASKING', ?4)",
        params![turn_id, interview_id, first_question.trim(), now],
    )?;
    get_interview_session(conn, &interview_id)
}

fn find_avoidance_pos(conn: &Connection, topic_id: &str, base_x: f64, base_y: f64) -> (f64, f64) {
    let existing: Vec<(f64, f64)> = conn
        .prepare("SELECT pos_x, pos_y FROM capsules WHERE topic_id = ?1 AND status = 'ACTIVE'")
        .and_then(|mut s| {
            s.query_map(params![topic_id], |r| Ok((r.get(0)?, r.get(1)?)))
                .map(|iter| iter.filter_map(Result::ok).collect())
        })
        .unwrap_or_default();

    let offsets = [
        (0.0, 0.0),
        (0.0, 148.0),
        (292.0, 0.0),
        (292.0, 148.0),
        (-292.0, 148.0),
        (0.0, -148.0),
        (160.0, 260.0),
    ];
    for (dx, dy) in offsets {
        let cx = (base_x + dx).max(32.0);
        let cy = (base_y + dy).max(32.0);
        let hit = existing
            .iter()
            .any(|(ex, ey)| (ex - cx).abs() < 210.0 && (ey - cy).abs() < 110.0);
        if !hit {
            return (cx, cy);
        }
    }
    ((base_x + 48.0).max(32.0), (base_y + 180.0).max(32.0))
}

fn insert_bridge_link_if_absent(
    conn: &Connection,
    topic_id: &str,
    src_id: &str,
    tgt_id: &str,
    preferred_label: Option<&str>,
) -> AppResult<Option<Link>> {
    if src_id == tgt_id {
        return Ok(None);
    }
    let exists: Option<String> = conn
        .query_row(
            "SELECT link_id FROM links WHERE topic_id = ?1 AND source_capsule_id = ?2 AND target_capsule_id = ?3 AND confirm_status != 'DISCONNECTED'",
            params![topic_id, src_id, tgt_id],
            |r| r.get(0),
        )
        .optional()?;
    if exists.is_some() {
        return Ok(None);
    }

    let fallback = list_rel_words(conn)?
        .first()
        .map(|w| w.label.clone())
        .unwrap_or_else(|| "进一步".to_string());
    let label = preferred_label
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .and_then(|l| validate_relation_label(l).ok())
        .unwrap_or(fallback);

    let link_id = next_entity_id(conn, "LK")?;
    let now = now_iso();
    conn.execute(
        "INSERT INTO links (link_id, topic_id, source_capsule_id, target_capsule_id, relation_label, is_custom_word, origin_type, confirm_status, ai_batch_id, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, 0, 'INTERVIEW_FILL', 'CONFIRMED', NULL, ?6, ?6)",
        params![link_id, topic_id, src_id, tgt_id, label, now],
    )?;
    Ok(Some(get_link(conn, &link_id)?))
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AnswerInterviewResult {
    pub session: InterviewSession,
    pub new_capsule: Capsule,
    pub added_links: Vec<Link>,
    pub resolved_gap_id: Option<String>,
    pub auto_completed: bool,
}

/// Persist user's interview answer immediately as a new CP(INTERVIEW) with bridge solid links:
/// - BETWEEN_CAPSULES(A, B) gap -> A -> M and M -> B (2 solid links)
/// - ON_CAPSULE or single-card interview -> target -> M (1 solid link)
pub fn record_interview_answer(
    conn: &Connection,
    interview_id: &str,
    answer_text: &str,
    rel_in: Option<&str>,
    rel_out: Option<&str>,
    next_question: Option<&str>,
    is_resolved: bool,
) -> AppResult<AnswerInterviewResult> {
    let trimmed = answer_text.trim();
    if trimmed.is_empty() {
        return Err(AppError::new("ERR-CV-010", "请输入回答后再贴入画布"));
    }
    let session = get_interview_session(conn, interview_id)?;
    ensure_writable_canvas_topic(conn, &session.topic_id)?;
    if session.status != "ACTIVE" {
        return Err(AppError::new("ERR-CV-010", "该采访会话已结束"));
    }

    let asking_turn = session
        .turns
        .iter()
        .rev()
        .find(|t| t.turn_status == "ASKING")
        .ok_or_else(|| AppError::new("ERR-CV-010", "当前没有待回答的问题"))?;

    // Compute collision-avoiding placement position
    let gap_opt = match &session.gap_id {
        Some(gid) => get_gap_mark(conn, gid).ok(),
        None => None,
    };

    let (base_x, base_y) = if let Some(ref gap) = gap_opt {
        if gap.anchor_type == "BETWEEN_CAPSULES" && gap.anchor_capsule_ids.len() >= 2 {
            let ca = get_capsule(conn, &gap.anchor_capsule_ids[0]).ok();
            let cb = get_capsule(conn, &gap.anchor_capsule_ids[1]).ok();
            match (ca, cb) {
                (Some(a), Some(b)) => ((a.pos_x + b.pos_x) / 2.0, (a.pos_y + b.pos_y) / 2.0 + 70.0),
                _ => (240.0, 240.0),
            }
        } else {
            let t = get_capsule(conn, &session.target_capsule_id)?;
            (t.pos_x + 280.0, t.pos_y + 72.0)
        }
    } else {
        let t = get_capsule(conn, &session.target_capsule_id)?;
        (t.pos_x + 280.0, t.pos_y + 72.0)
    };
    let pos = find_avoidance_pos(conn, &session.topic_id, base_x, base_y);

    // 1. Create new CP(INTERVIEW)
    let new_cap = create_capsule(
        conn,
        &session.topic_id,
        trimmed,
        &[],
        "INTERVIEW",
        Some(&session.target_capsule_id),
        Some(pos),
    )?;

    // 2. Create bridge CONFIRMED solid link(s)
    let mut added_links = Vec::new();
    let mut resolved_gap_id = None;
    if let Some(ref gap) = gap_opt {
        if gap.anchor_type == "BETWEEN_CAPSULES" && gap.anchor_capsule_ids.len() >= 2 {
            if let Some(l1) = insert_bridge_link_if_absent(
                conn,
                &session.topic_id,
                &gap.anchor_capsule_ids[0],
                &new_cap.capsule_id,
                rel_in,
            )? {
                added_links.push(l1);
            }
            if let Some(l2) = insert_bridge_link_if_absent(
                conn,
                &session.topic_id,
                &new_cap.capsule_id,
                &gap.anchor_capsule_ids[1],
                rel_out,
            )? {
                added_links.push(l2);
            }
        } else if let Some(l1) = insert_bridge_link_if_absent(
            conn,
            &session.topic_id,
            &session.target_capsule_id,
            &new_cap.capsule_id,
            rel_in,
        )? {
            added_links.push(l1);
        }
        if gap.status == "OPEN" {
            conn.execute(
                "UPDATE gap_marks SET status = 'RESOLVED' WHERE gap_id = ?1",
                params![gap.gap_id],
            )?;
            resolved_gap_id = Some(gap.gap_id.clone());
        }
    } else if let Some(l1) = insert_bridge_link_if_absent(
        conn,
        &session.topic_id,
        &session.target_capsule_id,
        &new_cap.capsule_id,
        rel_in,
    )? {
        added_links.push(l1);
    }

    // 3. Update turn as ANSWERED
    conn.execute(
        "UPDATE interview_turns SET answer_text = ?1, generated_capsule_id = ?2, turn_status = 'ANSWERED' WHERE turn_id = ?3",
        params![trimmed, new_cap.capsule_id, asking_turn.turn_id],
    )?;

    // 4. Advance round or auto-complete at round 5 or when resolved
    let now = now_iso();
    let reached_cap = session.round_count >= MAX_INTERVIEW_ROUNDS;
    let should_complete = reached_cap || is_resolved || next_question.map(|q| q.trim().is_empty()).unwrap_or(true);

    if should_complete {
        conn.execute(
            "UPDATE interview_sessions SET status = 'COMPLETED', updated_at = ?1 WHERE interview_id = ?2",
            params![now, interview_id],
        )?;
    } else {
        let next_round = session.round_count + 1;
        let next_turn_id = format!("TRN-{}", &Uuid::new_v4().simple().to_string()[..8]);
        conn.execute(
            "INSERT INTO interview_turns (turn_id, interview_id, round_no, question_text, answer_text, generated_capsule_id, turn_status, created_at)
             VALUES (?1, ?2, ?3, ?4, NULL, NULL, 'ASKING', ?5)",
            params![next_turn_id, interview_id, next_round, next_question.unwrap().trim(), now],
        )?;
        conn.execute(
            "UPDATE interview_sessions SET round_count = ?1, updated_at = ?2 WHERE interview_id = ?3",
            params![next_round, now, interview_id],
        )?;
    }

    write_audit_log(
        conn,
        "CV",
        "IV_ANSWER_CAPTURED",
        Some(&new_cap.capsule_id),
        None,
        None,
        &format!("采访第 {} 轮回答落位新卡（桥接 {} 条实线）", session.round_count, added_links.len()),
    )?;

    Ok(AnswerInterviewResult {
        session: get_interview_session(conn, interview_id)?,
        new_capsule: new_cap,
        added_links,
        resolved_gap_id,
        auto_completed: should_complete,
    })
}

pub fn replace_asking_question(
    conn: &Connection,
    interview_id: &str,
    new_question: &str,
) -> AppResult<InterviewSession> {
    let session = get_interview_session(conn, interview_id)?;
    ensure_writable_canvas_topic(conn, &session.topic_id)?;
    if session.status != "ACTIVE" {
        return Err(AppError::new("ERR-CV-010", "该采访会话已结束"));
    }
    if let Some(asking) = session.turns.iter().rev().find(|t| t.turn_status == "ASKING") {
        conn.execute(
            "UPDATE interview_turns SET turn_status = 'SKIPPED' WHERE turn_id = ?1",
            params![asking.turn_id],
        )?;
    }
    let next_turn_id = format!("TRN-{}", &Uuid::new_v4().simple().to_string()[..8]);
    let now = now_iso();
    conn.execute(
        "INSERT INTO interview_turns (turn_id, interview_id, round_no, question_text, answer_text, generated_capsule_id, turn_status, created_at)
         VALUES (?1, ?2, ?3, ?4, NULL, NULL, 'ASKING', ?5)",
        params![next_turn_id, interview_id, session.round_count, new_question.trim(), now],
    )?;
    get_interview_session(conn, interview_id)
}

pub fn close_interview_session(conn: &Connection, interview_id: &str) -> AppResult<InterviewSession> {
    let session = get_interview_session(conn, interview_id)?;
    conn.execute(
        "UPDATE interview_sessions SET status = 'COMPLETED', updated_at = ?1 WHERE interview_id = ?2",
        params![now_iso(), interview_id],
    )?;
    let _ = session;
    get_interview_session(conn, interview_id)
}

// ---- Non-destructive Long Capsule Split (> 80 chars, 2~5 drafts, fold parent without touching raw_content) ----

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConfirmSplitResult {
    pub parent: Capsule,
    pub children: Vec<Capsule>,
    pub disconnected_parent_link_ids: Vec<String>,
}

pub fn confirm_capsule_split(
    conn: &Connection,
    parent_capsule_id: &str,
    drafts: &[SplitDraftItem],
) -> AppResult<ConfirmSplitResult> {
    let parent = get_capsule(conn, parent_capsule_id)?;
    ensure_writable_canvas_topic(conn, &parent.topic_id)?;

    if parent.char_count <= 80 {
        return Err(AppError::new("ERR-CV-009", "仅超过 80 字的长胶囊支持拆解"));
    }

    let valid_drafts: Vec<&SplitDraftItem> = drafts
        .iter()
        .filter(|d| !d.suggested_text.trim().is_empty())
        .collect();
    if valid_drafts.len() < 2 || valid_drafts.len() > 5 {
        return Err(AppError::new("ERR-CV-009", "拆解确认至少保留 2 条、最多 5 条非空子胶囊"));
    }

    let now = now_iso();
    // Disconnect parent's active links so folded parent does not duplicate in article synthesis
    let disconnected_links: Vec<String> = {
        let mut stmt = conn.prepare(
            "SELECT link_id FROM links WHERE topic_id = ?1 AND confirm_status != 'DISCONNECTED'
             AND (source_capsule_id = ?2 OR target_capsule_id = ?2)",
        )?;
        let res = stmt.query_map(params![parent.topic_id, parent_capsule_id], |r| r.get(0))?
            .collect::<Result<Vec<String>, _>>()?;
        res
    };
    for lid in &disconnected_links {
        conn.execute(
            "UPDATE links SET confirm_status = 'DISCONNECTED', updated_at = ?1 WHERE link_id = ?2",
            params![now, lid],
        )?;
    }

    // Fold parent WITHOUT EVER modifying parent.raw_content (DOC-01 / AC-F007-002)
    conn.execute(
        "UPDATE capsules SET is_folded_origin = 1, updated_at = ?1, version = version + 1 WHERE capsule_id = ?2",
        params![now, parent_capsule_id],
    )?;

    // Resolve parent capsule's exact tags so children strictly inherit parent tags without creating extra tags
    let all_tags = crate::storage::workspace::list_tags(conn)?;
    let inherited_tag_names: Vec<String> = parent
        .tag_ids
        .iter()
        .filter_map(|tid| all_tags.iter().find(|t| &t.tag_id == tid).map(|t| t.name.clone()))
        .collect();

    let mut children = Vec::new();
    for (idx, item) in valid_drafts.iter().enumerate() {
        let target_x = parent.pos_x + 288.0;
        let target_y = parent.pos_y + (idx as f64) * 148.0;
        let pos = find_avoidance_pos(conn, &parent.topic_id, target_x, target_y);
        let child = create_capsule(
            conn,
            &parent.topic_id,
            item.suggested_text.trim(),
            &inherited_tag_names,
            "SPLIT",
            Some(parent_capsule_id),
            Some(pos),
        )?;
        children.push(child);
    }

    write_audit_log(
        conn,
        "CV",
        "CP_SPLIT_CONFIRMED",
        Some(parent_capsule_id),
        None,
        None,
        &format!("非破坏性拆解生成 {} 条子胶囊，母卡保留原话并收折", children.len()),
    )?;

    Ok(ConfirmSplitResult {
        parent: get_capsule(conn, parent_capsule_id)?,
        children,
        disconnected_parent_link_ids: disconnected_links,
    })
}
