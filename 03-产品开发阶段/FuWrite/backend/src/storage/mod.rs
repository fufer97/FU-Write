pub mod article;
pub mod audit;
pub mod graph;
pub mod id_gen;
pub mod interviewer;
pub mod link;
pub mod settings;
pub mod undo;
pub mod workspace;

use crate::error::{AppError, AppResult};
use crate::models::BootstrapPayload;
use crate::storage::audit::{prune_old_audit_logs, write_audit_log};
use crate::storage::id_gen::now_iso;
use chrono::Local;
use rusqlite::{params, Connection};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

pub const DEFAULT_REL_WORDS: [(&str, &str); 6] = [
    ("RW-SYS-01", "但是"),
    ("RW-SYS-02", "因此"),
    ("RW-SYS-03", "导致了"),
    ("RW-SYS-04", "举个例子"),
    ("RW-SYS-05", "进一步"),
    ("RW-SYS-06", "换个角度"),
];

pub const DEFAULT_LLM_PRESETS: [(&str, &str, &str, &str, &str, i64); 3] = [
    (
        "preset-deepseek",
        "deepseek",
        "DeepSeek",
        "https://api.deepseek.com/v1",
        "deepseek-chat",
        0,
    ),
    (
        "preset-mimo",
        "mimo",
        "MiMo",
        "https://api.xiaomimimo.com/v1",
        "mimo-v2-flash",
        1,
    ),
    (
        "preset-glm",
        "glm",
        "GLM",
        "https://open.bigmodel.cn/api/paas/v4",
        "glm-4-flash",
        2,
    ),
];

/// Nestable RAII SQLite savepoint guard on `&Connection` (atomic standalone or nested transactions).
pub struct SavepointGuard<'a> {
    conn: &'a Connection,
    name: &'static str,
    committed: bool,
}

impl<'a> SavepointGuard<'a> {
    pub fn begin(conn: &'a Connection, name: &'static str) -> AppResult<Self> {
        conn.execute_batch(&format!("SAVEPOINT {};", name))?;
        Ok(Self {
            conn,
            name,
            committed: false,
        })
    }

    pub fn commit(mut self) -> AppResult<()> {
        self.conn
            .execute_batch(&format!("RELEASE SAVEPOINT {};", self.name))?;
        self.committed = true;
        Ok(())
    }
}

impl<'a> Drop for SavepointGuard<'a> {
    fn drop(&mut self) {
        if !self.committed {
            let _ = self.conn.execute_batch(&format!(
                "ROLLBACK TO SAVEPOINT {0}; RELEASE SAVEPOINT {0};",
                self.name
            ));
        }
    }
}

pub struct DbManager {
    pub data_dir: PathBuf,
    pub db_path: PathBuf,
    pub conn: Mutex<Connection>,
    pub last_auto_purged_count: Mutex<i64>,
}

impl DbManager {
    pub fn default_data_dir() -> PathBuf {
        if let Ok(override_dir) = std::env::var("FUWRITE_DATA_DIR") {
            if !override_dir.trim().is_empty() {
                return PathBuf::from(override_dir);
            }
        }
        if let Some(base) = dirs::data_dir() {
            base.join("FuWrite")
        } else {
            PathBuf::from(".").join(".fuwrite_data")
        }
    }

    pub fn open_at(data_dir: &Path) -> AppResult<Self> {
        fs::create_dir_all(data_dir).map_err(|e| {
            AppError::new("ERR-ST-012", format!("无法创建本地数据目录: {}", e))
        })?;
        let db_path = data_dir.join("data.sqlite");
        let conn = Connection::open(&db_path)?;
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.pragma_update(None, "foreign_keys", "ON")?;
        conn.pragma_update(None, "busy_timeout", 5000)?;

        conn.execute_batch(include_str!("schema.sql"))?;
        let now = now_iso();
        conn.execute(
            "INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (1, ?1)",
            params![now],
        )?;
        run_schema_migrations(&conn)?;

        let auto_purged = run_cold_startup_init(&conn)?;

        Ok(Self {
            data_dir: data_dir.to_path_buf(),
            db_path,
            conn: Mutex::new(conn),
            last_auto_purged_count: Mutex::new(auto_purged),
        })
    }

    pub fn open_default() -> AppResult<Self> {
        let dir = Self::default_data_dir();
        Self::open_at(&dir)
    }

    pub fn data_dir_str(&self) -> String {
        self.data_dir.to_string_lossy().to_string()
    }

    pub fn bootstrap(&self) -> AppResult<BootstrapPayload> {
        let conn = self.conn.lock().unwrap();
        let topics = workspace::list_topics(&conn)?;
        let tags = workspace::list_tags(&conn)?;
        let capsules = workspace::list_capsules(&conn)?;
        let links = link::list_links(&conn)?;
        let gap_marks = interviewer::list_gap_marks(&conn)?;
        let interviews = interviewer::list_interviews(&conn)?;
        let article_docs = article::list_article_docs(&conn)?;
        let style_caches = article::list_style_caches(&conn)?;
        let article_versions = article::list_article_versions(&conn)?;
        let trash_items = workspace::list_trash_items(&conn)?;
        let llm_profiles = settings::list_llm_profiles(&conn)?;
        let rel_words = settings::list_rel_words(&conn)?;
        let app_pref = settings::get_app_pref(&conn, &self.data_dir_str())?;
        let layout_snaps = link::list_layout_snaps(&conn)?;
        let auto_purged_count = *self.last_auto_purged_count.lock().unwrap();

        Ok(BootstrapPayload {
            topics,
            tags,
            capsules,
            links,
            gap_marks,
            interviews,
            article_docs,
            style_caches,
            article_versions,
            trash_items,
            llm_profiles,
            rel_words,
            app_pref,
            layout_snaps,
            auto_purged_count,
        })
    }
}

/// Idempotent incremental schema migrations for existing local SQLite databases.
fn run_schema_migrations(conn: &Connection) -> AppResult<()> {
    let has_v2: i64 = conn.query_row(
        "SELECT COUNT(*) FROM schema_migrations WHERE version = 2",
        [],
        |r| r.get(0),
    )?;
    if has_v2 == 0 {
        let mut stmt = conn.prepare("PRAGMA table_info(style_cache_entries)")?;
        let cols: Vec<String> = stmt
            .query_map([], |r| r.get::<_, String>(1))?
            .collect::<Result<Vec<_>, _>>()?;
        drop(stmt);

        let sp = SavepointGuard::begin(conn, "sp_migrate_v2")?;
        if !cols.iter().any(|c| c == "pipeline_version") {
            conn.execute(
                "ALTER TABLE style_cache_entries ADD COLUMN pipeline_version TEXT NOT NULL DEFAULT 'v1'",
                [],
            )?;
        }
        if !cols.iter().any(|c| c == "model_name") {
            conn.execute(
                "ALTER TABLE style_cache_entries ADD COLUMN model_name TEXT NOT NULL DEFAULT ''",
                [],
            )?;
        }
        // Invalidate pre-PSD-013 legacy cached articles so stale outputs never falsely hit
        conn.execute(
            "DELETE FROM style_cache_entries WHERE pipeline_version != ?1",
            params![article::ARTICLE_PIPELINE_VERSION],
        )?;
        conn.execute(
            "INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (2, ?1)",
            params![now_iso()],
        )?;
        sp.commit()?;
    }

    let has_v3: i64 = conn.query_row(
        "SELECT COUNT(*) FROM schema_migrations WHERE version = 3",
        [],
        |r| r.get(0),
    )?;
    if has_v3 == 0 {
        let mut stmt = conn.prepare("PRAGMA table_info(app_prefs)")?;
        let cols: Vec<String> = stmt
            .query_map([], |r| r.get::<_, String>(1))?
            .collect::<Result<Vec<_>, _>>()?;
        drop(stmt);

        let sp = SavepointGuard::begin(conn, "sp_migrate_v3")?;
        if !cols.iter().any(|c| c == "auto_fit_canvas") {
            conn.execute(
                "ALTER TABLE app_prefs ADD COLUMN auto_fit_canvas INTEGER NOT NULL DEFAULT 1",
                [],
            )?;
        }
        if !cols.iter().any(|c| c == "auto_expand_article") {
            conn.execute(
                "ALTER TABLE app_prefs ADD COLUMN auto_expand_article INTEGER NOT NULL DEFAULT 0",
                [],
            )?;
        }
        if !cols.iter().any(|c| c == "onboarding_completed") {
            conn.execute(
                "ALTER TABLE app_prefs ADD COLUMN onboarding_completed INTEGER NOT NULL DEFAULT 0",
                [],
            )?;
        }
        conn.execute(
            "INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (3, ?1)",
            params![now_iso()],
        )?;
        sp.commit()?;
    }
    Ok(())
}

/// Idempotent zero-network cold-start initialization + 30-day expired trash silent purge (AC-F001-001).
pub fn run_cold_startup_init(conn: &Connection) -> AppResult<i64> {
    let now = now_iso();

    // 1. Seed system-pinned TP-INBOX (no demo/sample topics per PSD-007)
    conn.execute(
        "INSERT OR IGNORE INTO topics (topic_id, title, is_inbox, status, sort_order, archived_at, created_at, updated_at, version)
         VALUES ('TP-INBOX', '自由暂存区', 1, 'SYSTEM_PINNED', -1000000, NULL, ?1, ?1, 1)",
        params![now],
    )?;

    // 2. Seed default AppPref
    conn.execute(
        "INSERT OR IGNORE INTO app_prefs (pref_id, theme_mode, sound_enabled, trash_retention_days, api_timeout_sec)
         VALUES ('default', 'light', 1, 30, 30)",
        [],
    )?;

    // 3. Seed 6 built-in RelWords only if table is completely empty
    let rw_count: i64 = conn.query_row("SELECT COUNT(*) FROM rel_words", [], |r| r.get(0))?;
    if rw_count == 0 {
        for (idx, (id, label)) in DEFAULT_REL_WORDS.iter().enumerate() {
            conn.execute(
                "INSERT INTO rel_words (word_id, label, sort_order, is_builtin) VALUES (?1, ?2, ?3, 1)",
                params![id, label, idx as i64],
            )?;
        }
    }

    // 4. Seed 3 default LLM preset cards (DeepSeek / MiMo / GLM) only if table is completely empty
    let profile_count: i64 =
        conn.query_row("SELECT COUNT(*) FROM llm_profiles", [], |r| r.get(0))?;
    if profile_count == 0 {
        for (profile_id, preset_key, name, base_url, model_name, sort_order) in
            DEFAULT_LLM_PRESETS.iter()
        {
            let keychain_ref = format!("iw.byok.{}", profile_id);
            let is_active = if *sort_order == 0 { 1 } else { 0 };
            conn.execute(
                "INSERT INTO llm_profiles (profile_id, preset_key, provider_name, base_url, model_name, keychain_ref, api_key_masked, conn_status, is_active, sort_order, last_tested_at, last_latency_ms, version)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, '', 'UNCONFIGURED', ?7, ?8, NULL, NULL, 1)",
                params![
                    profile_id,
                    preset_key,
                    name,
                    base_url,
                    model_name,
                    keychain_ref,
                    is_active,
                    sort_order
                ],
            )?;
        }
    }

    // 5. Silent purge of expired TrashItems (>= retention period)
    let purged = purge_expired_trash(conn)?;

    // 6. Rolling prune of audit logs older than 90 days
    let _ = prune_old_audit_logs(conn, 90);

    Ok(purged)
}

pub fn purge_expired_trash(conn: &Connection) -> AppResult<i64> {
    let now = Local::now().format("%Y-%m-%d %H:%M:%S").to_string();
    let expired: Vec<(String, String, String)> = {
        let mut stmt = conn.prepare(
            "SELECT trash_id, entity_type, entity_id FROM trash_items WHERE expire_at <= ?1",
        )?;
        let rows = stmt
            .query_map(params![now], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?
            .collect::<Result<Vec<_>, _>>()?;
        rows
    };

    if expired.is_empty() {
        return Ok(0);
    }

    let count = expired.len() as i64;
    let sp = SavepointGuard::begin(conn, "sp_purge_expired_trash")?;
    for (trash_id, entity_type, entity_id) in &expired {
        workspace::hard_delete_entity(conn, entity_type, entity_id)?;
        conn.execute("DELETE FROM trash_items WHERE trash_id = ?1", params![trash_id])?;
    }

    write_audit_log(
        conn,
        "ST",
        "TRASH_AUTO_PURGED",
        None,
        None,
        None,
        &format!("自动静默物理清理到期废纸篓条目 {} 条", count),
    )?;
    sp.commit()?;

    Ok(count)
}
