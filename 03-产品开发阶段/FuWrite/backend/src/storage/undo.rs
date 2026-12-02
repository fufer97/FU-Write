use crate::error::{AppError, AppResult};
use crate::models::{Link, TextSpan};
use crate::storage::article::save_article_doc;
use crate::storage::audit::write_audit_log;
use crate::storage::id_gen::now_iso;
use crate::storage::link::ClearedLinkSnap;
use crate::storage::workspace::{
    archive_topic, restore_archived_topic, restore_trash_item, soft_delete_capsule,
};
use crate::storage::SavepointGuard;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};

/// Unified server-side reversible undo commands for global ⌘Z & Toast "撤销" (PSC-004).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "kind")]
pub enum UndoAction {
    UndoMoveCapsule {
        capsule_id: String,
        orig_topic_id: String,
        orig_x: f64,
        orig_y: f64,
        #[serde(default)]
        disconnected_link_ids: Vec<String>,
        #[serde(default)]
        disconnected_links: Vec<ClearedLinkSnap>,
        dismissed_gap_ids: Vec<String>,
    },
    UndoUpdateCapsulePos {
        capsule_id: String,
        orig_x: f64,
        orig_y: f64,
    },
    UndoCreateCapsule {
        capsule_id: String,
    },
    UndoTrashItem {
        trash_id: String,
        #[serde(default)]
        disconnected_link_ids: Vec<String>,
        #[serde(default)]
        disconnected_links: Vec<ClearedLinkSnap>,
    },
    UndoArchiveTopic {
        topic_id: String,
        was_archived: bool,
    },
    UndoCreateLink {
        link_id: String,
    },
    UndoDisconnectLink {
        link_id: String,
        prev_status: String,
    },
    UndoUpdateLink {
        prev_link: Link,
    },
    UndoClearAllLinks {
        items: Vec<ClearedLinkSnap>,
    },
    UndoSplitCapsule {
        parent_capsule_id: String,
        child_capsule_ids: Vec<String>,
        disconnected_parent_link_ids: Vec<String>,
    },
    UndoArticleSpans {
        topic_id: String,
        style_tier: String,
        graph_fingerprint: String,
        prev_spans: Vec<TextSpan>,
        prev_is_user_refined: bool,
    },
}

fn restore_disconnected_links(
    conn: &Connection,
    now: &str,
    snaps: &[ClearedLinkSnap],
    fallback_ids: &[String],
) -> AppResult<()> {
    if !snaps.is_empty() {
        for snap in snaps {
            let st = if snap.prev_status == "AI_SUGGESTED" {
                "AI_SUGGESTED"
            } else {
                "CONFIRMED"
            };
            conn.execute(
                "UPDATE links SET confirm_status = ?1, updated_at = ?2 WHERE link_id = ?3",
                params![st, now, snap.link_id],
            )?;
        }
    } else {
        for lid in fallback_ids {
            conn.execute(
                "UPDATE links SET confirm_status = 'CONFIRMED', updated_at = ?1 WHERE link_id = ?2",
                params![now, lid],
            )?;
        }
    }
    Ok(())
}

pub fn execute_undo(conn: &Connection, action: UndoAction) -> AppResult<String> {
    let sp = SavepointGuard::begin(conn, "sp_execute_undo")?;
    let now = now_iso();
    let msg = match action {
        UndoAction::UndoMoveCapsule {
            capsule_id,
            orig_topic_id,
            orig_x,
            orig_y,
            disconnected_link_ids,
            disconnected_links,
            dismissed_gap_ids,
        } => {
            conn.execute(
                "UPDATE capsules SET topic_id = ?1, pos_x = ?2, pos_y = ?3, updated_at = ?4, version = version + 1 WHERE capsule_id = ?5",
                params![orig_topic_id, orig_x, orig_y, now, capsule_id],
            )?;
            restore_disconnected_links(conn, &now, &disconnected_links, &disconnected_link_ids)?;
            for gid in &dismissed_gap_ids {
                conn.execute(
                    "UPDATE gap_marks SET status = 'OPEN' WHERE gap_id = ?1",
                    params![gid],
                )?;
            }
            write_audit_log(
                conn,
                "WK",
                "UNDO_CP_MOVED",
                Some(&capsule_id),
                None,
                None,
                "撤销跨区移动并原位还原坐标与连线",
            )?;
            "已还原胶囊位置与关联连线".to_string()
        }
        UndoAction::UndoUpdateCapsulePos {
            capsule_id,
            orig_x,
            orig_y,
        } => {
            conn.execute(
                "UPDATE capsules SET pos_x = ?1, pos_y = ?2, updated_at = ?3, version = version + 1 WHERE capsule_id = ?4",
                params![orig_x, orig_y, now, capsule_id],
            )?;
            "已还原卡片位置".to_string()
        }
        UndoAction::UndoCreateCapsule { capsule_id } => {
            let _ = soft_delete_capsule(conn, &capsule_id)?;
            "已撤销新建胶囊".to_string()
        }
        UndoAction::UndoTrashItem {
            trash_id,
            disconnected_link_ids,
            disconnected_links,
        } => {
            let _ = restore_trash_item(conn, &trash_id)?;
            restore_disconnected_links(conn, &now, &disconnected_links, &disconnected_link_ids)?;
            "已撤销删除".to_string()
        }
        UndoAction::UndoArchiveTopic {
            topic_id,
            was_archived,
        } => {
            if was_archived {
                let _ = archive_topic(conn, &topic_id)?;
                "已恢复归档状态".to_string()
            } else {
                let _ = restore_archived_topic(conn, &topic_id)?;
                "已撤销归档".to_string()
            }
        }
        UndoAction::UndoCreateLink { link_id } => {
            conn.execute(
                "UPDATE links SET confirm_status = 'DISCONNECTED', updated_at = ?1 WHERE link_id = ?2",
                params![now, link_id],
            )?;
            "已撤销连线".to_string()
        }
        UndoAction::UndoDisconnectLink {
            link_id,
            prev_status,
        } => {
            let status = if prev_status == "AI_SUGGESTED" {
                "AI_SUGGESTED"
            } else {
                "CONFIRMED"
            };
            conn.execute(
                "UPDATE links SET confirm_status = ?1, updated_at = ?2 WHERE link_id = ?3",
                params![status, now, link_id],
            )?;
            write_audit_log(conn, "CV", "UNDO_LK_DISCONNECTED", Some(&link_id), None, None, "撤销断开连线")?;
            "已恢复连线".to_string()
        }
        UndoAction::UndoUpdateLink { prev_link } => {
            conn.execute(
                "UPDATE links SET source_capsule_id = ?1, target_capsule_id = ?2, relation_label = ?3,
                 is_custom_word = ?4, confirm_status = ?5, updated_at = ?6 WHERE link_id = ?7",
                params![
                    prev_link.source_capsule_id,
                    prev_link.target_capsule_id,
                    prev_link.relation_label,
                    if prev_link.is_custom_word { 1 } else { 0 },
                    prev_link.confirm_status,
                    now,
                    prev_link.link_id
                ],
            )?;
            "已撤销连线变更".to_string()
        }
        UndoAction::UndoClearAllLinks { items } => {
            for item in &items {
                let st = if item.prev_status == "AI_SUGGESTED" {
                    "AI_SUGGESTED"
                } else {
                    "CONFIRMED"
                };
                conn.execute(
                    "UPDATE links SET confirm_status = ?1, updated_at = ?2 WHERE link_id = ?3",
                    params![st, now, item.link_id],
                )?;
            }
            write_audit_log(
                conn,
                "CV",
                "UNDO_LK_CLEARED_ALL",
                None,
                None,
                None,
                &format!("撤销清空并还原 {} 条连线", items.len()),
            )?;
            format!("已还原 {} 条连线", items.len())
        }
        UndoAction::UndoSplitCapsule {
            parent_capsule_id,
            child_capsule_ids,
            disconnected_parent_link_ids,
        } => {
            for cid in &child_capsule_ids {
                conn.execute(
                    "UPDATE capsules SET status = 'TRASHED', updated_at = ?1 WHERE capsule_id = ?2",
                    params![now, cid],
                )?;
            }
            conn.execute(
                "UPDATE capsules SET is_folded_origin = 0, updated_at = ?1, version = version + 1 WHERE capsule_id = ?2",
                params![now, parent_capsule_id],
            )?;
            for lid in &disconnected_parent_link_ids {
                conn.execute(
                    "UPDATE links SET confirm_status = 'CONFIRMED', updated_at = ?1 WHERE link_id = ?2",
                    params![now, lid],
                )?;
            }
            write_audit_log(
                conn,
                "CV",
                "UNDO_CP_SPLIT",
                Some(&parent_capsule_id),
                None,
                None,
                "撤销长胶囊拆解并展开母卡原件",
            )?;
            "已撤销拆解并还原母胶囊".to_string()
        }
        UndoAction::UndoArticleSpans {
            topic_id,
            style_tier,
            graph_fingerprint,
            prev_spans,
            prev_is_user_refined,
        } => {
            let _ = save_article_doc(
                conn,
                &topic_id,
                &style_tier,
                &graph_fingerprint,
                &prev_spans,
                prev_is_user_refined,
                None,
            )
            .map_err(|e| AppError::new(e.code, e.message))?;
            "已撤销文章改动".to_string()
        }
    };
    sp.commit()?;
    Ok(msg)
}
