pub mod ai;
pub mod commands;
pub mod error;
pub mod export;
pub mod macos;
pub mod models;
pub mod security;
pub mod storage;

#[cfg(test)]
mod tests;

use crate::ai::TopicAiLock;
use crate::security::SecretStore;
use crate::storage::DbManager;
use std::sync::Arc;
use tauri::{Manager, WindowEvent};

pub struct AppState {
    pub db: DbManager,
    pub secrets: Arc<dyn SecretStore>,
    pub ai_lock: TopicAiLock,
}

impl AppState {
    pub fn init_production() -> Self {
        let db = DbManager::open_default().expect("Failed to initialize FuWrite SQLite storage");
        let secrets: Arc<dyn SecretStore> = Arc::new(
            crate::security::LocalVaultSecretStore::new(db.data_dir.clone()),
        );

        Self {
            db,
            secrets,
            ai_lock: TopicAiLock::new(),
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let state = AppState::init_production();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .manage(state)
        .setup(|app| {
            // Register brush-only macOS menu bar tray (F002 AC-F002-001)
            if let Err(e) = macos::setup_tray(app.handle()) {
                eprintln!("Tray setup warning: {}", e);
            }

            // Intercept red close button on main window -> hide to keep menu bar alive (F002)
            if let Some(main_win) = app.get_webview_window("main") {
                let win_clone = main_win.clone();
                main_win.on_window_event(move |event| {
                    if let WindowEvent::CloseRequested { api, .. } = event {
                        api.prevent_close();
                        let _ = win_clone.hide();
                    }
                });
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            // F001 Settings & Foundation
            commands::settings::bootstrap_app,
            commands::settings::save_llm_profile,
            commands::settings::activate_llm_profile,
            commands::settings::clear_llm_profile_key,
            commands::settings::delete_llm_profile,
            commands::settings::restore_default_llm_presets,
            commands::settings::test_llm_profile,
            commands::settings::add_rel_word,
            commands::settings::delete_rel_word,
            commands::settings::reorder_rel_words,
            commands::settings::reset_default_rel_words,
            commands::settings::delete_tag,
            commands::settings::update_app_pref,
            commands::settings::open_data_dir,
            commands::settings::list_audit_logs,
            // F002 Workspace, Capture, Trash, Undo
            commands::workspace::create_topic,
            commands::workspace::rename_topic,
            commands::workspace::reorder_topics,
            commands::workspace::archive_topic,
            commands::workspace::restore_archived_topic,
            commands::workspace::soft_delete_topic,
            commands::workspace::create_capsule,
            commands::workspace::update_capsule,
            commands::workspace::move_capsule,
            commands::workspace::copy_capsule,
            commands::workspace::create_topic_from_capsules,
            commands::workspace::soft_delete_capsule,
            commands::workspace::restore_trash_item,
            commands::workspace::purge_trash_item,
            commands::workspace::empty_trash,
            commands::workspace::run_undo_action,
            commands::workspace::hide_quick_capture_window,
            // F003 & F004 Canvas Manual Graph + AI Link
            commands::canvas::create_manual_link,
            commands::canvas::update_link_label,
            commands::canvas::reverse_link_direction,
            commands::canvas::disconnect_link,
            commands::canvas::clear_all_topic_links,
            commands::canvas::confirm_link,
            commands::canvas::confirm_all_topic_links,
            commands::canvas::revert_ai_layout,
            commands::canvas::run_ai_link,
            // F005 & F006 Article Synthesis, Cache, Refine, Versions, Export
            commands::article::generate_article,
            commands::article::switch_article_style,
            commands::article::refine_article_span,
            commands::article::refine_article_range,
            commands::article::restore_raw_span,
            commands::article::delete_bridge_span,
            commands::article::update_span_inline,
            commands::article::update_article_from_source,
            commands::article::update_article_ui_prefs,
            commands::article::restore_article_version,
            commands::article::clear_article_versions,
            commands::article::prepare_clean_markdown,
            commands::article::export_article_markdown,
            // F007 Interviewer Gaps & Long Capsule Split
            commands::interviewer::find_canvas_gaps,
            commands::interviewer::dismiss_gap_mark,
            commands::interviewer::start_interview,
            commands::interviewer::answer_interview,
            commands::interviewer::skip_interview_question,
            commands::interviewer::close_interview,
            commands::interviewer::preview_capsule_split,
            commands::interviewer::confirm_capsule_split,
        ])
        .run(tauri::generate_context!())
        .expect("error while running FuWrite application");
}
