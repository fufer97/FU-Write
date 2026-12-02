use crate::error::AppResult;
use crate::models::LocalAuditLog;
use crate::security::redact_sensitive;
use crate::storage::id_gen::now_iso;
use chrono::{Duration, Local};
use rusqlite::{params, Connection};
use uuid::Uuid;

pub fn write_audit_log(
    conn: &Connection,
    module_code: &str,
    action: &str,
    entity_id: Option<&str>,
    status_code: Option<i64>,
    latency_ms: Option<i64>,
    summary: &str,
) -> AppResult<()> {
    let safe_summary = redact_sensitive(summary);
    let log_id = format!("LOG-{}", Uuid::new_v4().simple());
    conn.execute(
        "INSERT INTO local_audit_logs (log_id, module_code, action, entity_id, status_code, latency_ms, summary, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![
            log_id,
            module_code,
            action,
            entity_id,
            status_code,
            latency_ms,
            safe_summary,
            now_iso(),
        ],
    )?;
    Ok(())
}

pub fn prune_old_audit_logs(conn: &Connection, retention_days: i64) -> AppResult<usize> {
    let cutoff = (Local::now() - Duration::days(retention_days))
        .format("%Y-%m-%d %H:%M:%S")
        .to_string();
    let count = conn.execute(
        "DELETE FROM local_audit_logs WHERE created_at < ?1",
        params![cutoff],
    )?;
    Ok(count)
}

pub fn list_recent_audit_logs(conn: &Connection, limit: i64) -> AppResult<Vec<LocalAuditLog>> {
    let mut stmt = conn.prepare(
        "SELECT log_id, module_code, action, entity_id, status_code, latency_ms, summary, created_at
         FROM local_audit_logs ORDER BY created_at DESC, rowid DESC LIMIT ?1",
    )?;
    let rows = stmt.query_map(params![limit], |row| {
        Ok(LocalAuditLog {
            log_id: row.get(0)?,
            module_code: row.get(1)?,
            action: row.get(2)?,
            entity_id: row.get(3)?,
            status_code: row.get(4)?,
            latency_ms: row.get(5)?,
            summary: row.get(6)?,
            created_at: row.get(7)?,
        })
    })?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}
