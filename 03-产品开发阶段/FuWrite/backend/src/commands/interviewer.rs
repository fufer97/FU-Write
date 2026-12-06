use crate::ai::context::build_topic_minimal_context;
use crate::ai::interviewer_ai::{
    build_gap_find_messages, build_interview_followup_messages, build_interview_start_messages,
    build_split_messages, parse_gap_findings, parse_interview_followup, parse_single_question,
    parse_split_drafts,
};
use crate::ai::{call_chat_completions, ChatCompletionRequest};
use crate::commands::resolve_active_byok;
use crate::error::{AppError, AppResult};
use crate::models::{GapMark, InterviewSession, SplitDraftItem, SplitPreview};
use crate::storage::id_gen::now_iso;
use crate::storage::interviewer::{self, AnswerInterviewResult, ConfirmSplitResult, MAX_INTERVIEW_ROUNDS};
use crate::storage::link::ensure_writable_canvas_topic;
use crate::storage::settings::update_llm_conn_status;
use crate::storage::workspace::get_capsule;
use crate::AppState;
use tauri::State;
use uuid::Uuid;

/// F007: Independent "帮我查漏" (completely decoupled from AI Link).
#[tauri::command]
pub async fn find_canvas_gaps(
    state: State<'_, AppState>,
    topic_id: String,
) -> AppResult<Vec<GapMark>> {
    let (ctx, profile, api_key, timeout_sec) = {
        let conn = state.db.conn.lock().unwrap();
        ensure_writable_canvas_topic(&conn, &topic_id)?;
        let ctx = build_topic_minimal_context(&conn, &topic_id, false)?;
        if ctx.capsules.len() < 2 {
            return Err(AppError::new("ERR-CV-003", "至少需要 2 张灵感胶囊才能查漏"));
        }
        let (profile, api_key, timeout_sec) = resolve_active_byok(
            &conn,
            state.secrets.as_ref(),
            &state.db.data_dir_str(),
            "ERR-CV-001",
        )?;
        (ctx, profile, api_key, timeout_sec)
    };

    let _lock = state.ai_lock.try_acquire(&topic_id, "ERR-CV-007")?;

    let req = ChatCompletionRequest {
        base_url: profile.base_url.clone(),
        api_key,
        model_name: profile.model_name.clone(),
        messages: build_gap_find_messages(&ctx),
        temperature: 0.3,
        max_tokens: None,
        timeout_sec,
        json_mode: true,
    };

    let resp = match call_chat_completions(&req, "ERR-CV-002").await {
        Ok(o) => o,
        Err(err) => {
            if err.code == "ERR-ST-003" {
                let conn = state.db.conn.lock().unwrap();
                let _ = update_llm_conn_status(&conn, &profile.profile_id, "AUTH_FAILED", &now_iso(), None);
            }
            return Err(err);
        }
    };

    let findings = parse_gap_findings(&resp.content, &ctx);
    let conn = state.db.conn.lock().unwrap();
    let _ = update_llm_conn_status(
        &conn,
        &profile.profile_id,
        "CONNECTED",
        &now_iso(),
        Some(resp.latency_ms),
    );
    interviewer::replace_topic_gaps(&conn, &topic_id, &findings)
}

#[tauri::command]
pub fn dismiss_gap_mark(state: State<'_, AppState>, gap_id: String) -> AppResult<()> {
    let conn = state.db.conn.lock().unwrap();
    interviewer::dismiss_gap_mark(&conn, &gap_id)
}

/// F007: Start local interview bubble from a GapMark OR single-card right-click "发起追问".
#[tauri::command]
pub async fn start_interview(
    state: State<'_, AppState>,
    topic_id: String,
    target_capsule_id: String,
    gap_id: Option<String>,
) -> AppResult<InterviewSession> {
    let (ctx, target_cap, gap_summary, profile, api_key, timeout_sec) = {
        let conn = state.db.conn.lock().unwrap();
        ensure_writable_canvas_topic(&conn, &topic_id)?;
        let ctx = build_topic_minimal_context(&conn, &topic_id, false)?;
        let target_cap = get_capsule(&conn, &target_capsule_id)?;
        let gap_summary = match gap_id.as_deref() {
            Some(gid) => interviewer::get_gap_mark(&conn, gid)
                .ok()
                .map(|g| g.gap_summary),
            None => None,
        };
        let (profile, api_key, timeout_sec) = resolve_active_byok(
            &conn,
            state.secrets.as_ref(),
            &state.db.data_dir_str(),
            "ERR-CV-001",
        )?;
        (ctx, target_cap, gap_summary, profile, api_key, timeout_sec)
    };

    let _lock = state.ai_lock.try_acquire(&topic_id, "ERR-CV-007")?;

    let req = ChatCompletionRequest {
        base_url: profile.base_url.clone(),
        api_key,
        model_name: profile.model_name.clone(),
        messages: build_interview_start_messages(&ctx, &target_cap, gap_summary.as_deref(), &[]),
        temperature: 0.45,
        max_tokens: Some(120),
        timeout_sec,
        json_mode: true,
    };

    let resp = match call_chat_completions(&req, "ERR-CV-002").await {
        Ok(o) => o,
        Err(err) => {
            if err.code == "ERR-ST-003" {
                let conn = state.db.conn.lock().unwrap();
                let _ = update_llm_conn_status(&conn, &profile.profile_id, "AUTH_FAILED", &now_iso(), None);
            }
            return Err(err);
        }
    };

    let question = parse_single_question(&resp.content);
    let conn = state.db.conn.lock().unwrap();
    let _ = update_llm_conn_status(
        &conn,
        &profile.profile_id,
        "CONNECTED",
        &now_iso(),
        Some(resp.latency_ms),
    );
    interviewer::create_interview_session(
        &conn,
        &topic_id,
        gap_id.as_deref(),
        &target_capsule_id,
        &question,
    )
}

/// F007: Submit interview answer -> immediately persist new CP + bridge solid links + evaluate next turn (max 5).
#[tauri::command]
pub async fn answer_interview(
    state: State<'_, AppState>,
    interview_id: String,
    answer_text: String,
) -> AppResult<AnswerInterviewResult> {
    let trimmed = answer_text.trim();
    if trimmed.is_empty() {
        return Err(AppError::new("ERR-CV-010", "请输入回答后再贴入画布"));
    }

    let (session, ctx, target_cap, is_between_gap, profile, api_key, timeout_sec) = {
        let conn = state.db.conn.lock().unwrap();
        let session = interviewer::get_interview_session(&conn, &interview_id)?;
        if session.status != "ACTIVE" {
            return Err(AppError::new("ERR-CV-010", "本次采访已结束"));
        }
        ensure_writable_canvas_topic(&conn, &session.topic_id)?;
        let ctx = build_topic_minimal_context(&conn, &session.topic_id, false)?;
        let target_cap = get_capsule(&conn, &session.target_capsule_id)?;
        let is_between = session
            .gap_id
            .as_deref()
            .and_then(|gid| interviewer::get_gap_mark(&conn, gid).ok())
            .map(|g| g.anchor_type == "BETWEEN_CAPSULES")
            .unwrap_or(false);
        let (profile, api_key, timeout_sec) = resolve_active_byok(
            &conn,
            state.secrets.as_ref(),
            &state.db.data_dir_str(),
            "ERR-CV-001",
        )?;
        (session, ctx, target_cap, is_between, profile, api_key, timeout_sec)
    };

    let _lock = state.ai_lock.try_acquire(&session.topic_id, "ERR-CV-007")?;

    let reached_cap = session.round_count >= MAX_INTERVIEW_ROUNDS;
    let req = ChatCompletionRequest {
        base_url: profile.base_url.clone(),
        api_key,
        model_name: profile.model_name.clone(),
        messages: build_interview_followup_messages(
            &ctx,
            &target_cap,
            &session.turns,
            trimmed,
            session.round_count,
            is_between_gap,
        ),
        temperature: 0.4,
        max_tokens: Some(180),
        timeout_sec,
        json_mode: true,
    };

    // Even if follow-up AI call times out, record the user's answer locally?
    // Wait: AC-F007-001 says timeout preserves already-generated capsules & releases lock (ERR-CV-002).
    // Let's call AI first for relation labels + next question; if network fails, propagate ERR-CV-002 cleanly
    // while keeping any previously generated capsules intact.
    let resp = match call_chat_completions(&req, "ERR-CV-002").await {
        Ok(o) => o,
        Err(err) => {
            if err.code == "ERR-ST-003" {
                let conn = state.db.conn.lock().unwrap();
                let _ = update_llm_conn_status(&conn, &profile.profile_id, "AUTH_FAILED", &now_iso(), None);
            }
            return Err(err);
        }
    };

    let followup = parse_interview_followup(&resp.content, reached_cap);
    let conn = state.db.conn.lock().unwrap();
    let _ = update_llm_conn_status(
        &conn,
        &profile.profile_id,
        "CONNECTED",
        &now_iso(),
        Some(resp.latency_ms),
    );

    interviewer::record_interview_answer(
        &conn,
        &interview_id,
        trimmed,
        followup.suggested_relation_in.as_deref(),
        followup.suggested_relation_out.as_deref(),
        followup.next_question.as_deref(),
        followup.is_resolved,
    )
}

/// F007: "换一题" — skips current question and asks a different question without repeating skipped ones.
#[tauri::command]
pub async fn skip_interview_question(
    state: State<'_, AppState>,
    interview_id: String,
) -> AppResult<InterviewSession> {
    let (session, ctx, target_cap, gap_summary, skipped, profile, api_key, timeout_sec) = {
        let conn = state.db.conn.lock().unwrap();
        let session = interviewer::get_interview_session(&conn, &interview_id)?;
        ensure_writable_canvas_topic(&conn, &session.topic_id)?;
        let ctx = build_topic_minimal_context(&conn, &session.topic_id, false)?;
        let target_cap = get_capsule(&conn, &session.target_capsule_id)?;
        let gap_summary = session
            .gap_id
            .as_deref()
            .and_then(|gid| interviewer::get_gap_mark(&conn, gid).ok())
            .map(|g| g.gap_summary);
        let skipped: Vec<String> = session
            .turns
            .iter()
            .map(|t| t.question_text.clone())
            .collect();
        let (profile, api_key, timeout_sec) = resolve_active_byok(
            &conn,
            state.secrets.as_ref(),
            &state.db.data_dir_str(),
            "ERR-CV-001",
        )?;
        (session, ctx, target_cap, gap_summary, skipped, profile, api_key, timeout_sec)
    };

    let _lock = state.ai_lock.try_acquire(&session.topic_id, "ERR-CV-007")?;

    let req = ChatCompletionRequest {
        base_url: profile.base_url.clone(),
        api_key,
        model_name: profile.model_name.clone(),
        messages: build_interview_start_messages(
            &ctx,
            &target_cap,
            gap_summary.as_deref(),
            &skipped,
        ),
        temperature: 0.55,
        max_tokens: Some(120),
        timeout_sec,
        json_mode: true,
    };

    let resp = call_chat_completions(&req, "ERR-CV-002").await?;
    let next_q = parse_single_question(&resp.content);
    let conn = state.db.conn.lock().unwrap();
    interviewer::replace_asking_question(&conn, &interview_id, &next_q)
}

#[tauri::command]
pub fn close_interview(
    state: State<'_, AppState>,
    interview_id: String,
) -> AppResult<InterviewSession> {
    let conn = state.db.conn.lock().unwrap();
    interviewer::close_interview_session(&conn, &interview_id)
}

/// F007: Preview non-destructive split for a long capsule (> 80 chars, ERR-CV-009 otherwise).
#[tauri::command]
pub async fn preview_capsule_split(
    state: State<'_, AppState>,
    capsule_id: String,
) -> AppResult<SplitPreview> {
    let (cap, topic_title, parent_tag_names, existing_tags, profile, api_key, timeout_sec) = {
        let conn = state.db.conn.lock().unwrap();
        let cap = get_capsule(&conn, &capsule_id)?;
        ensure_writable_canvas_topic(&conn, &cap.topic_id)?;
        if cap.char_count <= 80 {
            return Err(AppError::new("ERR-CV-009", "仅超过 80 字的长胶囊支持拆解"));
        }
        let all_tags = crate::storage::workspace::list_tags(&conn)?;
        let parent_tag_names: Vec<String> = cap
            .tag_ids
            .iter()
            .filter_map(|tid| all_tags.iter().find(|t| &t.tag_id == tid).map(|t| t.name.clone()))
            .collect();
        let ctx = build_topic_minimal_context(&conn, &cap.topic_id, false)?;
        let existing_tags = ctx.topic_unique_tags();
        let (profile, api_key, timeout_sec) = resolve_active_byok(
            &conn,
            state.secrets.as_ref(),
            &state.db.data_dir_str(),
            "ERR-CV-001",
        )?;
        (cap, ctx.topic.title, parent_tag_names, existing_tags, profile, api_key, timeout_sec)
    };

    let _lock = state.ai_lock.try_acquire(&cap.topic_id, "ERR-CV-007")?;

    let req = ChatCompletionRequest {
        base_url: profile.base_url.clone(),
        api_key,
        model_name: profile.model_name.clone(),
        messages: build_split_messages(&topic_title, &cap, &existing_tags),
        temperature: 0.25,
        max_tokens: None,
        timeout_sec,
        json_mode: true,
    };

    let resp = match call_chat_completions(&req, "ERR-CV-002").await {
        Ok(o) => o,
        Err(err) => {
            if err.code == "ERR-ST-003" {
                let conn = state.db.conn.lock().unwrap();
                let _ = update_llm_conn_status(&conn, &profile.profile_id, "AUTH_FAILED", &now_iso(), None);
            }
            return Err(err);
        }
    };

    let mut drafts = parse_split_drafts(&resp.content);
    if drafts.len() < 2 {
        // Fallback sentence split on malformed JSON only (never alters parent raw_content)
        let parts: Vec<&str> = cap
            .raw_content
            .split(|c| matches!(c, '。' | '！' | '？' | '\n'))
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .collect();
        if parts.len() >= 2 {
            drafts = parts
                .into_iter()
                .take(5)
                .map(|p| SplitDraftItem {
                    id: format!("SD-{}", &Uuid::new_v4().simple().to_string()[..6]),
                    suggested_text: p.to_string(),
                    suggested_tags: Vec::new(),
                })
                .collect();
        }
    }
    if drafts.len() < 2 {
        return Err(AppError::new("ERR-CV-009", "未能拆出至少 2 条独立想法，请重试"));
    }

    // Strict tag inheritance rule: children inherit exact parent tags (or empty if parent has none); never invent extra tags
    for d in &mut drafts {
        d.suggested_tags = parent_tag_names.clone();
    }

    Ok(SplitPreview {
        preview_id: format!("SPV-{}", &Uuid::new_v4().simple().to_string()[..8]),
        parent_capsule_id: cap.capsule_id,
        draft_items: drafts,
        status: "PREVIEWING".to_string(),
    })
}

#[tauri::command]
pub fn confirm_capsule_split(
    state: State<'_, AppState>,
    parent_capsule_id: String,
    drafts: Vec<SplitDraftItem>,
) -> AppResult<ConfirmSplitResult> {
    let conn = state.db.conn.lock().unwrap();
    interviewer::confirm_capsule_split(&conn, &parent_capsule_id, &drafts)
}
