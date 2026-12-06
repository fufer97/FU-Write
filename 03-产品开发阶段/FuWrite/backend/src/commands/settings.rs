use crate::ai::{probe_connection, ConnectionTestResult};
use crate::error::{AppError, AppResult};
use crate::models::{AppPref, BootstrapPayload, LLMProfile, LocalAuditLog, RelWord, Tag};
use crate::storage::audit::{list_recent_audit_logs, write_audit_log};
use crate::storage::id_gen::now_iso;
use crate::storage::settings;
use crate::AppState;
use serde::Deserialize;
use tauri::{Emitter, State};

#[tauri::command]
pub fn bootstrap_app(state: State<'_, AppState>) -> AppResult<BootstrapPayload> {
    state.db.bootstrap()
}

#[derive(Deserialize)]
pub struct SaveLlmProfileInput {
    pub profile_id: Option<String>,
    pub preset_key: Option<String>,
    pub provider_name: String,
    pub base_url: String,
    pub model_name: String,
    pub api_key: Option<String>,
    pub activate: bool,
}

#[tauri::command]
pub fn save_llm_profile(
    state: State<'_, AppState>,
    input: SaveLlmProfileInput,
) -> AppResult<LLMProfile> {
    let conn = state.db.conn.lock().unwrap();
    settings::save_llm_profile(
        &conn,
        state.secrets.as_ref(),
        input.profile_id.as_deref(),
        input.preset_key.as_deref(),
        &input.provider_name,
        &input.base_url,
        &input.model_name,
        input.api_key.as_deref(),
        input.activate,
    )
}

#[tauri::command]
pub fn activate_llm_profile(
    state: State<'_, AppState>,
    profile_id: String,
) -> AppResult<Vec<LLMProfile>> {
    let conn = state.db.conn.lock().unwrap();
    settings::set_active_llm_profile(&conn, state.secrets.as_ref(), &profile_id)
}

#[tauri::command]
pub fn clear_llm_profile_key(
    state: State<'_, AppState>,
    profile_id: String,
) -> AppResult<LLMProfile> {
    let conn = state.db.conn.lock().unwrap();
    settings::clear_llm_profile_key(&conn, state.secrets.as_ref(), &profile_id)
}

#[tauri::command]
pub fn delete_llm_profile(
    state: State<'_, AppState>,
    profile_id: String,
) -> AppResult<Vec<LLMProfile>> {
    let conn = state.db.conn.lock().unwrap();
    settings::delete_llm_profile(&conn, state.secrets.as_ref(), &profile_id)
}

#[tauri::command]
pub fn restore_default_llm_presets(state: State<'_, AppState>) -> AppResult<Vec<LLMProfile>> {
    let conn = state.db.conn.lock().unwrap();
    settings::restore_default_llm_presets(&conn)
}

#[derive(Deserialize)]
pub struct TestLlmProfileInput {
    pub profile_id: String,
    pub override_base_url: Option<String>,
    pub override_model_name: Option<String>,
    pub override_api_key: Option<String>,
}

#[derive(serde::Serialize)]
pub struct TestLlmProfileOutput {
    pub profile: LLMProfile,
    pub result: ConnectionTestResult,
}

#[tauri::command]
pub async fn test_llm_profile(
    state: State<'_, AppState>,
    input: TestLlmProfileInput,
) -> AppResult<TestLlmProfileOutput> {
    let (profile, api_key, timeout_sec) = {
        let conn = state.db.conn.lock().unwrap();
        let p = settings::get_llm_profile(&conn, &input.profile_id)?;
        let pref = settings::get_app_pref(&conn, &state.db.data_dir_str())?;
        let key = match input.override_api_key.as_deref().map(str::trim).filter(|k| !k.is_empty()) {
            Some(k) => k.to_string(),
            None => state
                .secrets
                .get_secret(&p.keychain_ref)?
                .unwrap_or_default(),
        };
        (p, key, pref.api_timeout_sec.clamp(5, 120) as u64)
    };

    let url = input
        .override_base_url
        .as_deref()
        .unwrap_or(&profile.base_url);
    let model = input
        .override_model_name
        .as_deref()
        .unwrap_or(&profile.model_name);

    let res = probe_connection(url, model, &api_key, timeout_sec).await;

    let updated = {
        let conn = state.db.conn.lock().unwrap();
        let updated = settings::update_llm_conn_status(
            &conn,
            &profile.profile_id,
            &res.conn_status,
            &now_iso(),
            Some(res.latency_ms),
        )?;
        write_audit_log(
            &conn,
            "ST",
            "LLM_CONN_TESTED",
            Some(&profile.profile_id),
            res.status_code.map(|c| c as i64),
            Some(res.latency_ms),
            &format!("连通测试结果: {}", res.conn_status),
        )?;
        updated
    };

    Ok(TestLlmProfileOutput {
        profile: updated,
        result: res,
    })
}

#[tauri::command]
pub fn add_rel_word(state: State<'_, AppState>, label: String) -> AppResult<Vec<RelWord>> {
    let conn = state.db.conn.lock().unwrap();
    settings::add_rel_word(&conn, &label)
}

#[tauri::command]
pub fn delete_rel_word(state: State<'_, AppState>, word_id: String) -> AppResult<Vec<RelWord>> {
    let conn = state.db.conn.lock().unwrap();
    settings::delete_rel_word(&conn, &word_id)
}

#[tauri::command]
pub fn reorder_rel_words(
    state: State<'_, AppState>,
    ordered_ids: Vec<String>,
) -> AppResult<Vec<RelWord>> {
    let conn = state.db.conn.lock().unwrap();
    settings::reorder_rel_words(&conn, &ordered_ids)
}

#[tauri::command]
pub fn reset_default_rel_words(state: State<'_, AppState>) -> AppResult<Vec<RelWord>> {
    let conn = state.db.conn.lock().unwrap();
    settings::reset_default_rel_words(&conn)
}

#[tauri::command]
pub fn delete_tag(state: State<'_, AppState>, tag_id: String) -> AppResult<Vec<Tag>> {
    let conn = state.db.conn.lock().unwrap();
    settings::delete_tag(&conn, &tag_id)
}

#[derive(Deserialize)]
pub struct UpdateAppPrefInput {
    pub theme_mode: Option<String>,
    pub sound_enabled: Option<bool>,
    pub trash_retention_days: Option<i64>,
    pub api_timeout_sec: Option<i64>,
    pub auto_fit_canvas: Option<bool>,
    pub auto_expand_article: Option<bool>,
    pub onboarding_completed: Option<bool>,
}

#[tauri::command]
pub fn update_app_pref(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    input: UpdateAppPrefInput,
) -> AppResult<AppPref> {
    let pref = {
        let conn = state.db.conn.lock().unwrap();
        settings::update_app_pref(
            &conn,
            &state.db.data_dir_str(),
            input.theme_mode.as_deref(),
            input.sound_enabled,
            input.trash_retention_days,
            input.api_timeout_sec,
            input.auto_fit_canvas,
            input.auto_expand_article,
            input.onboarding_completed,
        )?
    };
    let _ = app.emit("fuwrite://pref-changed", &pref);
    Ok(pref)
}

#[tauri::command]
pub fn open_data_dir(state: State<'_, AppState>) -> AppResult<()> {
    crate::macos::open_directory_in_finder(&state.db.data_dir)
}

#[tauri::command]
pub fn list_audit_logs(
    state: State<'_, AppState>,
    limit: Option<i64>,
) -> AppResult<Vec<LocalAuditLog>> {
    let conn = state.db.conn.lock().unwrap();
    list_recent_audit_logs(&conn, limit.unwrap_or(50).clamp(1, 200))
        .map_err(|e| AppError::new(e.code, e.message))
}
