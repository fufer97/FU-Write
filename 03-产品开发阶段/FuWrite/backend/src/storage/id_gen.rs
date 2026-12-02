use crate::error::AppResult;
use chrono::Local;
use rusqlite::{params, Connection};

/// Monotonic, immutable entity ID generator: `{PREFIX}-{YYYYMMDD}-{NNNN}`.
/// Sequence strictly increases and is NEVER reused after purge or deletion (PSC-001).
pub fn next_entity_id(conn: &Connection, prefix: &str) -> AppResult<String> {
    let date_part = Local::now().format("%Y%m%d").to_string();
    next_entity_id_for_date(conn, prefix, &date_part)
}

pub fn next_entity_id_for_date(
    conn: &Connection,
    prefix: &str,
    date_part: &str,
) -> AppResult<String> {
    conn.execute(
        "INSERT INTO id_sequences(prefix, date_part, last_seq) VALUES (?1, ?2, 1)
         ON CONFLICT(prefix, date_part) DO UPDATE SET last_seq = last_seq + 1",
        params![prefix, date_part],
    )?;
    let seq: i64 = conn.query_row(
        "SELECT last_seq FROM id_sequences WHERE prefix = ?1 AND date_part = ?2",
        params![prefix, date_part],
        |row| row.get(0),
    )?;
    Ok(format!("{}-{}-{:04}", prefix, date_part, seq))
}

pub fn now_iso() -> String {
    Local::now().format("%Y-%m-%d %H:%M:%S").to_string()
}
