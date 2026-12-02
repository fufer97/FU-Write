pub mod article;
pub mod canvas;
pub mod interviewer;
pub mod settings;
pub mod workspace;

use crate::error::{AppError, AppResult};
use crate::models::LLMProfile;
use crate::security::SecretStore;
use crate::storage::settings::{get_active_llm_profile, get_app_pref};
use rusqlite::Connection;

/// Resolve active BYOK profile + secret key from macOS Keychain for an AI action.
/// If unconfigured, returns `unconfigured_code` (ERR-CV-001 or ERR-AR-003) to trigger the in-place 3-line overlay.
pub fn resolve_active_byok(
    conn: &Connection,
    secrets: &dyn SecretStore,
    data_dir: &str,
    unconfigured_code: &str,
) -> AppResult<(LLMProfile, String, u64)> {
    let profile = get_active_llm_profile(conn)?
        .ok_or_else(|| AppError::new(unconfigured_code, "请先配置模型 API Key"))?;
    if profile.conn_status == "UNCONFIGURED" {
        return Err(AppError::new(unconfigured_code, "请先配置模型 API Key"));
    }
    let key = secrets
        .get_secret(&profile.keychain_ref)?
        .filter(|k| !k.trim().is_empty())
        .ok_or_else(|| AppError::new(unconfigured_code, "请先配置模型 API Key"))?;
    let pref = get_app_pref(conn, data_dir)?;
    Ok((profile, key, pref.api_timeout_sec.clamp(5, 120) as u64))
}
