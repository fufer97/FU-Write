use crate::error::{AppError, AppResult};
use crate::models::{AppPref, LLMProfile, RelWord};
use crate::security::{mask_api_key, validate_base_url, SecretStore, KEYCHAIN_DEFAULT_ACCOUNT};
use crate::storage::audit::write_audit_log;
use crate::storage::id_gen::next_entity_id;
use crate::storage::{DEFAULT_LLM_PRESETS, DEFAULT_REL_WORDS};
use rusqlite::{params, Connection, OptionalExtension};
use uuid::Uuid;

pub fn list_llm_profiles(conn: &Connection) -> AppResult<Vec<LLMProfile>> {
    let mut stmt = conn.prepare(
        "SELECT profile_id, preset_key, provider_name, base_url, model_name, keychain_ref,
                api_key_masked, conn_status, is_active, sort_order, last_tested_at, last_latency_ms, version
         FROM llm_profiles ORDER BY sort_order ASC, rowid ASC",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(LLMProfile {
            profile_id: r.get(0)?,
            preset_key: r.get(1)?,
            provider_name: r.get(2)?,
            base_url: r.get(3)?,
            model_name: r.get(4)?,
            keychain_ref: r.get(5)?,
            api_key_masked: r.get(6)?,
            conn_status: r.get(7)?,
            is_active: r.get::<_, i64>(8)? != 0,
            sort_order: r.get(9)?,
            last_tested_at: r.get(10)?,
            last_latency_ms: r.get(11)?,
            version: r.get(12)?,
        })
    })?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

pub fn get_active_llm_profile(conn: &Connection) -> AppResult<Option<LLMProfile>> {
    let profiles = list_llm_profiles(conn)?;
    Ok(profiles.into_iter().find(|p| p.is_active))
}

pub fn get_llm_profile(conn: &Connection, profile_id: &str) -> AppResult<LLMProfile> {
    list_llm_profiles(conn)?
        .into_iter()
        .find(|p| p.profile_id == profile_id)
        .ok_or_else(|| AppError::new("ERR-ST-002", "未找到对应的模型卡片"))
}

pub fn save_llm_profile(
    conn: &Connection,
    secrets: &dyn SecretStore,
    profile_id: Option<&str>,
    preset_key: Option<&str>,
    provider_name: &str,
    base_url: &str,
    model_name: &str,
    new_api_key: Option<&str>,
    activate: bool,
) -> AppResult<LLMProfile> {
    let name = provider_name.trim();
    let model = model_name.trim();
    if name.is_empty() || model.is_empty() {
        return Err(AppError::new("ERR-ST-002", "请填写服务商名称与模型名称"));
    }
    let clean_url = validate_base_url(base_url)?;

    let existing = if let Some(pid) = profile_id {
        list_llm_profiles(conn)?
            .into_iter()
            .find(|p| p.profile_id == pid)
    } else if let Some(pk) = preset_key {
        list_llm_profiles(conn)?
            .into_iter()
            .find(|p| p.preset_key.as_deref() == Some(pk))
    } else {
        None
    };

    let (pid, keychain_ref, current_masked, current_status, is_new) = match existing {
        Some(ref p) => (
            p.profile_id.clone(),
            p.keychain_ref.clone(),
            p.api_key_masked.clone(),
            p.conn_status.clone(),
            false,
        ),
        None => {
            let new_pid = format!("custom-{}", &Uuid::new_v4().simple().to_string()[..8]);
            let kc_ref = format!("iw.byok.{}", new_pid);
            (new_pid, kc_ref, String::new(), "UNCONFIGURED".to_string(), true)
        }
    };

    // Handle API Key in Keychain strictly before writing metadata to SQLite (ERR-ST-007 aborts zero-disk)
    let (next_masked, next_status) = if let Some(raw_key) = new_api_key {
        let trimmed_key = raw_key.trim();
        if !trimmed_key.is_empty() {
            secrets.set_secret(&keychain_ref, trimmed_key)?;
            (mask_api_key(trimmed_key), "CONFIGURED_UNTESTED".to_string())
        } else {
            (current_masked, current_status)
        }
    } else {
        (current_masked, current_status)
    };

    if is_new {
        let max_order: i64 = conn
            .query_row(
                "SELECT COALESCE(MAX(sort_order), -1) FROM llm_profiles",
                [],
                |r| r.get(0),
            )
            .unwrap_or(-1);
        conn.execute(
            "INSERT INTO llm_profiles (profile_id, preset_key, provider_name, base_url, model_name, keychain_ref, api_key_masked, conn_status, is_active, sort_order, last_tested_at, last_latency_ms, version)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 0, ?9, NULL, NULL, 1)",
            params![
                pid,
                preset_key,
                name,
                clean_url,
                model,
                keychain_ref,
                next_masked,
                next_status,
                max_order + 1
            ],
        )?;
    } else {
        conn.execute(
            "UPDATE llm_profiles
             SET provider_name = ?1, base_url = ?2, model_name = ?3, api_key_masked = ?4, conn_status = ?5, version = version + 1
             WHERE profile_id = ?6",
            params![name, clean_url, model, next_masked, next_status, pid],
        )?;
    }

    if activate {
        set_active_llm_profile(conn, secrets, &pid)?;
    } else {
        // If this profile is already active and key updated, mirror to iw.byok.default
        let p = get_llm_profile(conn, &pid)?;
        if p.is_active {
            if let Some(raw_key) = new_api_key.filter(|k| !k.trim().is_empty()) {
                secrets.set_secret(KEYCHAIN_DEFAULT_ACCOUNT, raw_key.trim())?;
            }
        }
    }

    let updated = get_llm_profile(conn, &pid)?;
    write_audit_log(
        conn,
        "ST",
        "LLM_PROFILE_SAVED",
        Some(&pid),
        None,
        None,
        &format!("保存模型卡片 {} ({})", updated.provider_name, updated.model_name),
    )?;
    Ok(updated)
}

pub fn set_active_llm_profile(
    conn: &Connection,
    secrets: &dyn SecretStore,
    profile_id: &str,
) -> AppResult<Vec<LLMProfile>> {
    let target = get_llm_profile(conn, profile_id)?;
    // Mirror active key to KEYCHAIN_DEFAULT_ACCOUNT for PSD-001/PSD-006 compatibility
    if let Some(secret) = secrets.get_secret(&target.keychain_ref)? {
        if !secret.trim().is_empty() {
            secrets.set_secret(KEYCHAIN_DEFAULT_ACCOUNT, &secret)?;
        } else {
            let _ = secrets.delete_secret(KEYCHAIN_DEFAULT_ACCOUNT);
        }
    } else {
        let _ = secrets.delete_secret(KEYCHAIN_DEFAULT_ACCOUNT);
    }

    conn.execute("UPDATE llm_profiles SET is_active = 0", [])?;
    conn.execute(
        "UPDATE llm_profiles SET is_active = 1, version = version + 1 WHERE profile_id = ?1",
        params![profile_id],
    )?;

    write_audit_log(
        conn,
        "ST",
        "LLM_PROFILE_ACTIVATED",
        Some(profile_id),
        None,
        None,
        &format!("切换激活模型卡片 {}", target.provider_name),
    )?;
    list_llm_profiles(conn)
}

pub fn clear_llm_profile_key(
    conn: &Connection,
    secrets: &dyn SecretStore,
    profile_id: &str,
) -> AppResult<LLMProfile> {
    let target = get_llm_profile(conn, profile_id)?;
    secrets.delete_secret(&target.keychain_ref)?;
    if target.is_active {
        let _ = secrets.delete_secret(KEYCHAIN_DEFAULT_ACCOUNT);
    }
    conn.execute(
        "UPDATE llm_profiles
         SET api_key_masked = '', conn_status = 'UNCONFIGURED', last_tested_at = NULL, last_latency_ms = NULL, version = version + 1
         WHERE profile_id = ?1",
        params![profile_id],
    )?;
    write_audit_log(
        conn,
        "ST",
        "LLM_KEY_CLEARED",
        Some(profile_id),
        None,
        None,
        &format!("清空模型卡片密钥 {}", target.provider_name),
    )?;
    get_llm_profile(conn, profile_id)
}

pub fn delete_llm_profile(
    conn: &Connection,
    secrets: &dyn SecretStore,
    profile_id: &str,
) -> AppResult<Vec<LLMProfile>> {
    let target = get_llm_profile(conn, profile_id)?;
    secrets.delete_secret(&target.keychain_ref)?;
    conn.execute(
        "DELETE FROM llm_profiles WHERE profile_id = ?1",
        params![profile_id],
    )?;

    let remaining = list_llm_profiles(conn)?;
    if target.is_active {
        if let Some(first) = remaining.first() {
            set_active_llm_profile(conn, secrets, &first.profile_id)?;
        } else {
            let _ = secrets.delete_secret(KEYCHAIN_DEFAULT_ACCOUNT);
        }
    }

    write_audit_log(
        conn,
        "ST",
        "LLM_PROFILE_DELETED",
        Some(profile_id),
        None,
        None,
        &format!("删除模型卡片 {}", target.provider_name),
    )?;
    list_llm_profiles(conn)
}

/// Restore missing default presets (DeepSeek / MiMo / GLM) without overwriting existing cards or keys.
pub fn restore_default_llm_presets(conn: &Connection) -> AppResult<Vec<LLMProfile>> {
    let existing = list_llm_profiles(conn)?;
    let has_active = existing.iter().any(|p| p.is_active);
    let mut added_any = false;

    for (profile_id, preset_key, name, base_url, model_name, sort_order) in
        DEFAULT_LLM_PRESETS.iter()
    {
        let already = existing
            .iter()
            .any(|p| p.preset_key.as_deref() == Some(*preset_key) || p.profile_id == *profile_id);
        if !already {
            let kc_ref = format!("iw.byok.{}", profile_id);
            let activate = if !has_active && !added_any { 1 } else { 0 };
            conn.execute(
                "INSERT INTO llm_profiles (profile_id, preset_key, provider_name, base_url, model_name, keychain_ref, api_key_masked, conn_status, is_active, sort_order, last_tested_at, last_latency_ms, version)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, '', 'UNCONFIGURED', ?7, ?8, NULL, NULL, 1)",
                params![profile_id, preset_key, name, base_url, model_name, kc_ref, activate, sort_order],
            )?;
            added_any = true;
        }
    }

    write_audit_log(
        conn,
        "ST",
        "LLM_PRESETS_RESTORED",
        None,
        None,
        None,
        "无损补回缺失的默认模型预设卡片",
    )?;
    list_llm_profiles(conn)
}

pub fn update_llm_conn_status(
    conn: &Connection,
    profile_id: &str,
    conn_status: &str,
    tested_at: &str,
    latency_ms: Option<i64>,
) -> AppResult<LLMProfile> {
    conn.execute(
        "UPDATE llm_profiles
         SET conn_status = ?1, last_tested_at = ?2, last_latency_ms = ?3, version = version + 1
         WHERE profile_id = ?4",
        params![conn_status, tested_at, latency_ms, profile_id],
    )?;
    get_llm_profile(conn, profile_id)
}

// ---- RelWord CRUD (1~30 items, 1~12 chars, unique, min 1 item) ----

pub fn list_rel_words(conn: &Connection) -> AppResult<Vec<RelWord>> {
    let mut stmt = conn.prepare(
        "SELECT word_id, label, sort_order, is_builtin FROM rel_words ORDER BY sort_order ASC, rowid ASC",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(RelWord {
            word_id: r.get(0)?,
            label: r.get(1)?,
            sort_order: r.get(2)?,
            is_builtin: r.get::<_, i64>(3)? != 0,
        })
    })?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

pub fn add_rel_word(conn: &Connection, raw_label: &str) -> AppResult<Vec<RelWord>> {
    let label = raw_label.trim();
    let len = label.chars().count();
    if len == 0 || len > 12 {
        return Err(AppError::new("ERR-ST-008", "关系词长度须为 1~12 个字符"));
    }
    let current = list_rel_words(conn)?;
    if current.len() >= 30 {
        return Err(AppError::new("ERR-ST-010", "预设关系词最多保留 30 条"));
    }
    if current.iter().any(|w| w.label == label) {
        return Err(AppError::new("ERR-ST-009", "该关系词已存在"));
    }

    let word_id = next_entity_id(conn, "RW")?;
    let next_order = current.iter().map(|w| w.sort_order).max().unwrap_or(-1) + 1;
    conn.execute(
        "INSERT INTO rel_words (word_id, label, sort_order, is_builtin) VALUES (?1, ?2, ?3, 0)",
        params![word_id, label, next_order],
    )?;
    write_audit_log(conn, "ST", "RELWORD_ADDED", Some(&word_id), None, None, "新增预设关系词")?;
    list_rel_words(conn)
}

pub fn delete_rel_word(conn: &Connection, word_id: &str) -> AppResult<Vec<RelWord>> {
    let current = list_rel_words(conn)?;
    if current.len() <= 1 {
        return Err(AppError::new("ERR-ST-011", "至少保留 1 条预设关系词"));
    }
    conn.execute("DELETE FROM rel_words WHERE word_id = ?1", params![word_id])?;
    write_audit_log(conn, "ST", "RELWORD_DELETED", Some(word_id), None, None, "删除预设关系词")?;
    list_rel_words(conn)
}

pub fn reorder_rel_words(conn: &Connection, ordered_ids: &[String]) -> AppResult<Vec<RelWord>> {
    for (idx, wid) in ordered_ids.iter().enumerate() {
        conn.execute(
            "UPDATE rel_words SET sort_order = ?1 WHERE word_id = ?2",
            params![idx as i64, wid],
        )?;
    }
    list_rel_words(conn)
}

pub fn reset_default_rel_words(conn: &Connection) -> AppResult<Vec<RelWord>> {
    conn.execute("DELETE FROM rel_words", [])?;
    for (idx, (id, label)) in DEFAULT_REL_WORDS.iter().enumerate() {
        conn.execute(
            "INSERT INTO rel_words (word_id, label, sort_order, is_builtin) VALUES (?1, ?2, ?3, 1)",
            params![id, label, idx as i64],
        )?;
    }
    write_audit_log(conn, "ST", "RELWORD_RESET", None, None, None, "恢复默认 6 个预设关系词")?;
    list_rel_words(conn)
}

// ---- Tag Management (delete tag without deleting capsules) ----

pub fn delete_tag(conn: &Connection, tag_id: &str) -> AppResult<Vec<crate::models::Tag>> {
    let sp = crate::storage::SavepointGuard::begin(conn, "sp_delete_tag")?;
    conn.execute("DELETE FROM capsule_tags WHERE tag_id = ?1", params![tag_id])?;
    conn.execute("DELETE FROM tags WHERE tag_id = ?1", params![tag_id])?;
    write_audit_log(
        conn,
        "ST",
        "TAG_DELETED",
        Some(tag_id),
        None,
        None,
        "删除标签（仅移除卡片上的该标签，不删除卡片）",
    )?;
    sp.commit()?;
    crate::storage::workspace::list_tags(conn)
}

// ---- AppPref ----

pub fn get_app_pref(conn: &Connection, data_dir_path: &str) -> AppResult<AppPref> {
    let row = conn
        .query_row(
            "SELECT pref_id, theme_mode, sound_enabled, trash_retention_days, api_timeout_sec,
                    auto_fit_canvas, auto_expand_article, onboarding_completed
             FROM app_prefs WHERE pref_id = 'default'",
            [],
            |r| {
                Ok(AppPref {
                    pref_id: r.get(0)?,
                    theme_mode: r.get(1)?,
                    sound_enabled: r.get::<_, i64>(2)? != 0,
                    trash_retention_days: r.get(3)?,
                    api_timeout_sec: r.get(4)?,
                    auto_fit_canvas: r.get::<_, i64>(5)? != 0,
                    auto_expand_article: r.get::<_, i64>(6)? != 0,
                    onboarding_completed: r.get::<_, i64>(7)? != 0,
                    data_dir_path: data_dir_path.to_string(),
                })
            },
        )
        .optional()?;
    Ok(row.unwrap_or(AppPref {
        pref_id: "default".to_string(),
        theme_mode: "light".to_string(),
        sound_enabled: true,
        trash_retention_days: 30,
        api_timeout_sec: 30,
        auto_fit_canvas: true,
        auto_expand_article: false,
        onboarding_completed: false,
        data_dir_path: data_dir_path.to_string(),
    }))
}

pub fn update_app_pref(
    conn: &Connection,
    data_dir_path: &str,
    theme_mode: Option<&str>,
    sound_enabled: Option<bool>,
    trash_retention_days: Option<i64>,
    api_timeout_sec: Option<i64>,
    auto_fit_canvas: Option<bool>,
    auto_expand_article: Option<bool>,
    onboarding_completed: Option<bool>,
) -> AppResult<AppPref> {
    let current = get_app_pref(conn, data_dir_path)?;
    let next_theme = match theme_mode {
        Some("dark") => "dark",
        Some("light") => "light",
        _ => &current.theme_mode,
    };
    let next_sound = sound_enabled.unwrap_or(current.sound_enabled);
    let next_retention = trash_retention_days
        .unwrap_or(current.trash_retention_days)
        .clamp(1, 365);
    let next_timeout = api_timeout_sec
        .unwrap_or(current.api_timeout_sec)
        .clamp(5, 120);
    let next_auto_fit = auto_fit_canvas.unwrap_or(current.auto_fit_canvas);
    let next_auto_expand = auto_expand_article.unwrap_or(current.auto_expand_article);
    let next_onboarding = onboarding_completed.unwrap_or(current.onboarding_completed);

    conn.execute(
        "UPDATE app_prefs
         SET theme_mode = ?1, sound_enabled = ?2, trash_retention_days = ?3, api_timeout_sec = ?4,
             auto_fit_canvas = ?5, auto_expand_article = ?6, onboarding_completed = ?7
         WHERE pref_id = 'default'",
        params![
            next_theme,
            if next_sound { 1 } else { 0 },
            next_retention,
            next_timeout,
            if next_auto_fit { 1 } else { 0 },
            if next_auto_expand { 1 } else { 0 },
            if next_onboarding { 1 } else { 0 },
        ],
    )?;
    get_app_pref(conn, data_dir_path)
}
