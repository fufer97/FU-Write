use crate::ai::context::build_topic_minimal_context;
use crate::ai::link_ai::{build_ai_link_messages, parse_and_guard_ai_links};
use crate::ai::{call_chat_completions, ChatCompletionRequest};
use crate::commands::resolve_active_byok;
use crate::error::{AppError, AppResult};
use crate::models::{LayoutUndoSnap, Link};
use crate::storage::audit::write_audit_log;
use crate::storage::id_gen::now_iso;
use crate::storage::link;
use crate::storage::settings::update_llm_conn_status;
use crate::AppState;
use serde::Serialize;
use tauri::State;

#[tauri::command]
pub fn create_manual_link(
    state: State<'_, AppState>,
    topic_id: String,
    source_capsule_id: String,
    target_capsule_id: String,
    relation_label: Option<String>,
) -> AppResult<Link> {
    let conn = state.db.conn.lock().unwrap();
    link::create_manual_link(
        &conn,
        &topic_id,
        &source_capsule_id,
        &target_capsule_id,
        relation_label.as_deref(),
    )
}

#[tauri::command]
pub fn update_link_label(
    state: State<'_, AppState>,
    link_id: String,
    relation_label: String,
    is_custom_word: bool,
) -> AppResult<Link> {
    let conn = state.db.conn.lock().unwrap();
    link::update_link_label(&conn, &link_id, &relation_label, is_custom_word)
}

#[tauri::command]
pub fn reverse_link_direction(state: State<'_, AppState>, link_id: String) -> AppResult<Link> {
    let conn = state.db.conn.lock().unwrap();
    link::reverse_link_direction(&conn, &link_id)
}

#[tauri::command]
pub fn disconnect_link(state: State<'_, AppState>, link_id: String) -> AppResult<Link> {
    let conn = state.db.conn.lock().unwrap();
    link::disconnect_link(&conn, &link_id)
}

#[tauri::command]
pub fn clear_all_topic_links(
    state: State<'_, AppState>,
    topic_id: String,
) -> AppResult<Vec<link::ClearedLinkSnap>> {
    let conn = state.db.conn.lock().unwrap();
    link::clear_all_topic_links(&conn, &topic_id)
}

#[tauri::command]
pub fn confirm_link(state: State<'_, AppState>, link_id: String) -> AppResult<Link> {
    let conn = state.db.conn.lock().unwrap();
    link::confirm_link(&conn, &link_id)
}

#[tauri::command]
pub fn confirm_all_topic_links(
    state: State<'_, AppState>,
    topic_id: String,
) -> AppResult<Vec<String>> {
    let conn = state.db.conn.lock().unwrap();
    link::confirm_all_topic_links(&conn, &topic_id)
}

#[tauri::command]
pub fn revert_ai_layout(
    state: State<'_, AppState>,
    topic_id: String,
) -> AppResult<Option<LayoutUndoSnap>> {
    let conn = state.db.conn.lock().unwrap();
    link::revert_latest_ai_layout(&conn, &topic_id)
}

#[derive(Serialize)]
pub struct RunAiLinkOutput {
    pub added_links: Vec<Link>,
    pub snap: Option<LayoutUndoSnap>,
    pub tamper_detected: bool,
    pub no_suggestions: bool,
}

#[tauri::command]
pub async fn run_ai_link(
    state: State<'_, AppState>,
    topic_id: String,
) -> AppResult<RunAiLinkOutput> {
    // 1. Pre-flight guards & minimal context (strictly isolated to topic_id)
    let (ctx, profile, api_key, timeout_sec) = {
        let conn = state.db.conn.lock().unwrap();
        link::ensure_writable_canvas_topic(&conn, &topic_id)?;
        let ctx = build_topic_minimal_context(&conn, &topic_id, false)?;
        if ctx.capsules.len() < 2 {
            return Err(AppError::new("ERR-CV-003", "至少需要 2 张灵感胶囊才能进行 AI 关联"));
        }
        let (profile, api_key, timeout_sec) = resolve_active_byok(
            &conn,
            state.secrets.as_ref(),
            &state.db.data_dir_str(),
            "ERR-CV-001",
        )?;
        (ctx, profile, api_key, timeout_sec)
    };

    // 2. Topic-level RAII concurrency lock (ERR-CV-007)
    let _lock = state.ai_lock.try_acquire(&topic_id, "ERR-CV-007")?;

    // 3. Stateless BYOK call
    let messages = build_ai_link_messages(&ctx);
    let req = ChatCompletionRequest {
        base_url: profile.base_url.clone(),
        api_key,
        model_name: profile.model_name.clone(),
        messages,
        temperature: 0.25,
        max_tokens: None,
        timeout_sec,
        json_mode: true,
    };

    let output = match call_chat_completions(&req, "ERR-CV-002").await {
        Ok(o) => o,
        Err(err) => {
            if err.code == "ERR-ST-003" {
                let conn = state.db.conn.lock().unwrap();
                let _ = update_llm_conn_status(&conn, &profile.profile_id, "AUTH_FAILED", &now_iso(), None);
            }
            return Err(err);
        }
    };

    // 4. Local iron-gate guard (ERR-CV-011)
    let guarded = parse_and_guard_ai_links(&output.content, &ctx);

    let conn = state.db.conn.lock().unwrap();
    let _ = update_llm_conn_status(
        &conn,
        &profile.profile_id,
        "CONNECTED",
        &now_iso(),
        Some(output.latency_ms),
    );
    if guarded.tamper_detected {
        let _ = write_audit_log(
            &conn,
            "CV",
            "ERR-CV-011",
            Some(&topic_id),
            Some(output.status_code as i64),
            Some(output.latency_ms),
            &format!("本地守卫拦截并丢弃 {} 项非法篡改载荷", guarded.dropped_count),
        );
    }

    if guarded.suggestions.is_empty() {
        return Ok(RunAiLinkOutput {
            added_links: Vec::new(),
            snap: None,
            tamper_detected: guarded.tamper_detected,
            no_suggestions: true,
        });
    }

    let (added_links, snap) = link::apply_ai_suggested_links(&conn, &topic_id, &guarded.suggestions)?;
    Ok(RunAiLinkOutput {
        added_links,
        snap: Some(snap),
        tamper_detected: guarded.tamper_detected,
        no_suggestions: false,
    })
}
