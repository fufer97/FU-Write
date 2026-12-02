use crate::error::AppResult;
use crate::models::{Capsule, Tag, Topic, TrashItem};
use crate::storage::link::ClearedLinkSnap;
use crate::storage::undo::{execute_undo, UndoAction};
use crate::storage::workspace::{self, MoveCapsuleResult, RestoreTrashResult};
use crate::AppState;
use serde::{Deserialize, Serialize};
use tauri::{Emitter, Manager, State};

#[tauri::command]
pub fn create_topic(state: State<'_, AppState>, title: String) -> AppResult<Topic> {
    let conn = state.db.conn.lock().unwrap();
    workspace::create_topic(&conn, &title)
}

#[tauri::command]
pub fn rename_topic(
    state: State<'_, AppState>,
    topic_id: String,
    title: String,
    expected_version: Option<i64>,
) -> AppResult<Topic> {
    let conn = state.db.conn.lock().unwrap();
    workspace::rename_topic(&conn, &topic_id, &title, expected_version)
}

#[tauri::command]
pub fn reorder_topics(
    state: State<'_, AppState>,
    ordered_topic_ids: Vec<String>,
) -> AppResult<Vec<Topic>> {
    let conn = state.db.conn.lock().unwrap();
    workspace::reorder_topics(&conn, &ordered_topic_ids)
}

#[tauri::command]
pub fn archive_topic(state: State<'_, AppState>, topic_id: String) -> AppResult<Topic> {
    let conn = state.db.conn.lock().unwrap();
    workspace::archive_topic(&conn, &topic_id)
}

#[tauri::command]
pub fn restore_archived_topic(state: State<'_, AppState>, topic_id: String) -> AppResult<Topic> {
    let conn = state.db.conn.lock().unwrap();
    workspace::restore_archived_topic(&conn, &topic_id)
}

#[tauri::command]
pub fn soft_delete_topic(state: State<'_, AppState>, topic_id: String) -> AppResult<TrashItem> {
    let conn = state.db.conn.lock().unwrap();
    workspace::soft_delete_topic(&conn, &topic_id)
}

#[derive(Deserialize)]
pub struct CreateCapsuleInput {
    pub topic_id: String,
    pub raw_content: String,
    pub tag_names: Vec<String>,
    pub source_type: String,
    pub pos_x: Option<f64>,
    pub pos_y: Option<f64>,
    pub from_quick_capture: Option<bool>,
}

#[derive(Serialize)]
pub struct CreateCapsuleOutput {
    pub capsule: Capsule,
    pub tags: Vec<Tag>,
}

#[tauri::command]
pub fn create_capsule(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    input: CreateCapsuleInput,
) -> AppResult<CreateCapsuleOutput> {
    let (capsule, tags) = {
        let conn = state.db.conn.lock().unwrap();
        let pos = match (input.pos_x, input.pos_y) {
            (Some(x), Some(y)) => Some((x, y)),
            _ => None,
        };
        let cap = workspace::create_capsule(
            &conn,
            &input.topic_id,
            &input.raw_content,
            &input.tag_names,
            &input.source_type,
            None,
            pos,
        )?;
        let tags = workspace::list_tags(&conn)?;
        (cap, tags)
    };

    if input.from_quick_capture.unwrap_or(false) {
        if let Some(qc) = app.get_webview_window("quick-capture") {
            let _ = qc.hide();
        }
        // Best-effort macOS notification banner (silent fallback on denial/DND per F002 plan)
        use tauri_plugin_notification::NotificationExt;
        let _ = app
            .notification()
            .builder()
            .title("FuWrite")
            .body("灵感已保存")
            .show();
        let _ = app.emit("fuwrite://capsule-captured", &capsule);
    }

    Ok(CreateCapsuleOutput { capsule, tags })
}

#[derive(Deserialize)]
pub struct UpdateCapsuleInput {
    pub capsule_id: String,
    pub raw_content: Option<String>,
    pub tag_names: Option<Vec<String>>,
    pub pos_x: Option<f64>,
    pub pos_y: Option<f64>,
    pub expected_version: Option<i64>,
}

#[tauri::command]
pub fn update_capsule(
    state: State<'_, AppState>,
    input: UpdateCapsuleInput,
) -> AppResult<CreateCapsuleOutput> {
    let conn = state.db.conn.lock().unwrap();
    let pos = match (input.pos_x, input.pos_y) {
        (Some(x), Some(y)) => Some((x, y)),
        _ => None,
    };
    let cap = workspace::update_capsule(
        &conn,
        &input.capsule_id,
        input.raw_content.as_deref(),
        input.tag_names.as_deref(),
        pos,
        input.expected_version,
    )?;
    let tags = workspace::list_tags(&conn)?;
    Ok(CreateCapsuleOutput { capsule: cap, tags })
}

#[derive(Deserialize)]
pub struct MoveCapsuleInput {
    pub capsule_id: String,
    pub to_topic_id: String,
    pub target_x: Option<f64>,
    pub target_y: Option<f64>,
    pub expected_version: Option<i64>,
}

#[tauri::command]
pub fn move_capsule(
    state: State<'_, AppState>,
    input: MoveCapsuleInput,
) -> AppResult<MoveCapsuleResult> {
    let conn = state.db.conn.lock().unwrap();
    let pos = match (input.target_x, input.target_y) {
        (Some(x), Some(y)) => Some((x, y)),
        _ => None,
    };
    workspace::move_capsule(
        &conn,
        &input.capsule_id,
        &input.to_topic_id,
        pos,
        input.expected_version,
    )
}

#[tauri::command]
pub fn copy_capsule(
    state: State<'_, AppState>,
    capsule_id: String,
    target_topic_id: String,
    target_x: Option<f64>,
    target_y: Option<f64>,
) -> AppResult<Capsule> {
    let conn = state.db.conn.lock().unwrap();
    let pos = match (target_x, target_y) {
        (Some(x), Some(y)) => Some((x, y)),
        _ => None,
    };
    workspace::copy_capsule(&conn, &capsule_id, &target_topic_id, pos)
}

#[derive(Serialize)]
pub struct CreateTopicFromCapsulesOutput {
    pub topic: Topic,
    pub moved: Vec<MoveCapsuleResult>,
}

#[tauri::command]
pub fn create_topic_from_capsules(
    state: State<'_, AppState>,
    title: String,
    capsule_ids: Vec<String>,
) -> AppResult<CreateTopicFromCapsulesOutput> {
    let conn = state.db.conn.lock().unwrap();
    let (topic, moved) = workspace::create_topic_from_capsules(&conn, &title, &capsule_ids)?;
    Ok(CreateTopicFromCapsulesOutput { topic, moved })
}

#[derive(Serialize)]
pub struct SoftDeleteCapsuleOutput {
    pub trash_item: TrashItem,
    pub disconnected_link_ids: Vec<String>,
    pub disconnected_links: Vec<ClearedLinkSnap>,
}

#[tauri::command]
pub fn soft_delete_capsule(
    state: State<'_, AppState>,
    capsule_id: String,
) -> AppResult<SoftDeleteCapsuleOutput> {
    let conn = state.db.conn.lock().unwrap();
    let (trash_item, disconnected_links) = workspace::soft_delete_capsule(&conn, &capsule_id)?;
    let disconnected_link_ids = disconnected_links
        .iter()
        .map(|s| s.link_id.clone())
        .collect();
    Ok(SoftDeleteCapsuleOutput {
        trash_item,
        disconnected_link_ids,
        disconnected_links,
    })
}

#[tauri::command]
pub fn restore_trash_item(
    state: State<'_, AppState>,
    trash_id: String,
) -> AppResult<RestoreTrashResult> {
    let conn = state.db.conn.lock().unwrap();
    workspace::restore_trash_item(&conn, &trash_id)
}

#[tauri::command]
pub fn purge_trash_item(state: State<'_, AppState>, trash_id: String) -> AppResult<()> {
    let conn = state.db.conn.lock().unwrap();
    workspace::purge_trash_item(&conn, &trash_id)
}

#[tauri::command]
pub fn empty_trash(state: State<'_, AppState>) -> AppResult<usize> {
    let conn = state.db.conn.lock().unwrap();
    workspace::empty_trash(&conn)
}

#[tauri::command]
pub fn run_undo_action(state: State<'_, AppState>, action: UndoAction) -> AppResult<String> {
    let conn = state.db.conn.lock().unwrap();
    execute_undo(&conn, action)
}

#[tauri::command]
pub fn hide_quick_capture_window(app: tauri::AppHandle) -> AppResult<()> {
    if let Some(qc) = app.get_webview_window("quick-capture") {
        let _ = qc.hide();
    }
    Ok(())
}
