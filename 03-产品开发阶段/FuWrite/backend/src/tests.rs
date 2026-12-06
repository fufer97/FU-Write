use crate::ai::article_ai::{
    build_article_messages, build_sandwich_refine_messages, clean_refined_output,
    clean_section_markdown, parse_and_repair_outline, run_article_synthesis_pipeline,
    run_sandwich_refine, splice_spans_by_char_range,
};
use crate::ai::context::build_topic_minimal_context;
use crate::ai::diff_guard::{
    attribute_markdown_to_spans, calibrate_model_spans, compute_4gram_overlap,
    compute_raw_retention_ratio, diff_source_edit, postprocess_markdown, ModelSpanInput,
};
use crate::ai::humanizer_core::{
    build_writing_base_core, compute_style_anchor, scan_ai_flavor_hints,
};
use crate::ai::interviewer_ai::{
    build_gap_find_messages, build_interview_followup_messages, parse_gap_findings,
    parse_interview_followup, parse_single_question, parse_split_drafts,
};
use crate::ai::link_ai::{build_ai_link_messages, parse_and_guard_ai_links};
use crate::ai::{
    call_chat_completions, probe_connection, ChatCompletionRequest, ChatMessage, TopicAiLock,
};
use crate::export::{purify_markdown, sanitize_export_filename, write_markdown_file};
use crate::models::{Capsule, Link, SplitDraftItem, TextSpan};
use crate::security::{
    mask_api_key, redact_sensitive, validate_base_url, LocalVaultSecretStore, MemorySecretStore,
    SecretStore, KEYCHAIN_DEFAULT_ACCOUNT,
};
use crate::storage::article::{
    clear_article_versions, create_article_version, find_style_cache, list_article_versions,
    list_style_caches, restore_article_version, save_article_doc, update_article_from_source,
    update_span_inline, ARTICLE_PIPELINE_VERSION,
};
use crate::storage::audit::{list_recent_audit_logs, prune_old_audit_logs, write_audit_log};
use crate::storage::graph::{
    compute_graph_fingerprint, compute_reading_order, get_participating_capsules,
};
use crate::storage::id_gen::next_entity_id;
use crate::storage::interviewer::{
    confirm_capsule_split, create_interview_session, record_interview_answer, replace_topic_gaps,
    NewGapInput,
};
use crate::storage::link::{
    apply_ai_suggested_links, clear_all_topic_links, confirm_all_topic_links, confirm_link,
    create_manual_link, disconnect_link, list_topic_links, reverse_link_direction,
    revert_latest_ai_layout, update_link_label, SuggestedLinkInput,
};
use crate::storage::settings::{
    add_rel_word, clear_llm_profile_key, delete_llm_profile, delete_rel_word,
    list_llm_profiles, list_rel_words, reorder_rel_words, reset_default_rel_words,
    restore_default_llm_presets, save_llm_profile, set_active_llm_profile, update_app_pref,
};
use crate::storage::undo::{execute_undo, UndoAction};
use crate::storage::workspace::{
    archive_topic, copy_capsule, create_capsule, create_topic, create_topic_from_capsules,
    get_capsule, get_topic, list_capsules, list_topics, list_trash_items, move_capsule,
    purge_trash_item, reorder_topics, restore_archived_topic, restore_trash_item,
    soft_delete_capsule, soft_delete_topic, INBOX_TOPIC_ID,
};
use crate::storage::{purge_expired_trash, DbManager};
use rusqlite::params;
use std::fs;
use std::time::Duration;
use tempfile::TempDir;
use wiremock::matchers::{method, path};
use wiremock::{Mock, MockServer, ResponseTemplate};

fn open_temp_db() -> (TempDir, DbManager) {
    let dir = TempDir::new().unwrap();
    let db = DbManager::open_at(dir.path()).unwrap();
    (dir, db)
}

// ==================== F001 TESTS ====================

#[test]
fn f001_cold_start_init_id_monotonic_and_expired_trash_purge() {
    let (_dir, db) = open_temp_db();
    let conn = db.conn.lock().unwrap();

    // Cold start seeds ONLY TP-INBOX (zero demo topics), 6 rel_words, 3 LLM presets
    let topics = list_topics(&conn).unwrap();
    assert_eq!(topics.len(), 1);
    assert_eq!(topics[0].topic_id, INBOX_TOPIC_ID);
    assert_eq!(topics[0].status, "SYSTEM_PINNED");

    let rws = list_rel_words(&conn).unwrap();
    assert_eq!(rws.len(), 6);
    assert_eq!(rws[0].word_id, "RW-SYS-01");
    assert_eq!(rws[5].word_id, "RW-SYS-06");

    let profiles = list_llm_profiles(&conn).unwrap();
    assert_eq!(profiles.len(), 3);
    assert!(profiles[0].is_active);
    assert_eq!(profiles[0].conn_status, "UNCONFIGURED");

    // Create a topic and soft-delete with an already-expired expire_at -> purge silently & never reuse ID
    let tp1 = create_topic(&conn, "测试主题一").unwrap();
    let trash = soft_delete_topic(&conn, &tp1.topic_id).unwrap();
    conn.execute(
        "UPDATE trash_items SET expire_at = '2020-01-01 00:00:00' WHERE trash_id = ?1",
        params![trash.trash_id],
    )
    .unwrap();

    let purged = purge_expired_trash(&conn).unwrap();
    assert_eq!(purged, 1);
    assert!(list_trash_items(&conn).unwrap().is_empty());

    // Audit log has TRASH_AUTO_PURGED
    let logs = list_recent_audit_logs(&conn, 10).unwrap();
    assert!(logs.iter().any(|l| l.action == "TRASH_AUTO_PURGED"));

    // Sequence never reuses deleted TP id
    let tp2 = create_topic(&conn, "测试主题二").unwrap();
    assert_ne!(tp1.topic_id, tp2.topic_id);
    assert!(tp2.topic_id > tp1.topic_id);

    // 90-day audit pruning
    conn.execute(
        "INSERT INTO local_audit_logs (log_id, module_code, action, summary, created_at) VALUES ('OLD1', 'ST', 'OLD', 'old', '2020-01-01 00:00:00')",
        [],
    )
    .unwrap();
    let pruned = prune_old_audit_logs(&conn, 90).unwrap();
    assert_eq!(pruned, 1);
}

#[test]
fn f001_security_keychain_isolation_denial_and_zero_plaintext() {
    let (dir, db) = open_temp_db();
    let secrets = MemorySecretStore::new();
    let conn = db.conn.lock().unwrap();

    // Base URL protocol validation (ERR-ST-001)
    assert_eq!(
        validate_base_url("http://evil.example.com/v1").unwrap_err().code,
        "ERR-ST-001"
    );
    assert!(validate_base_url("https://api.deepseek.com/v1/").is_ok());
    assert!(validate_base_url("http://127.0.0.1:11434/v1").is_ok());

    let secret_a = "sk-deepseek-supersecret-998877";
    let secret_b = "sk-custom-anothersecret-112233";

    // Save key to DeepSeek preset card
    let p_ds = save_llm_profile(
        &conn,
        &secrets,
        Some("preset-deepseek"),
        Some("deepseek"),
        "DeepSeek",
        "https://api.deepseek.com/v1",
        "deepseek-chat",
        Some(secret_a),
        true,
    )
    .unwrap();
    assert_eq!(p_ds.api_key_masked, mask_api_key(secret_a));
    assert_eq!(
        secrets.get_secret(&p_ds.keychain_ref).unwrap().as_deref(),
        Some(secret_a)
    );
    assert_eq!(
        secrets.get_secret(KEYCHAIN_DEFAULT_ACCOUNT).unwrap().as_deref(),
        Some(secret_a)
    );

    // Add custom card with its own isolated Keychain account and activate it
    let p_custom = save_llm_profile(
        &conn,
        &secrets,
        None,
        None,
        "我的自定义",
        "https://api.example.com/v1",
        "my-model",
        Some(secret_b),
        true,
    )
    .unwrap();
    assert_eq!(
        secrets.get_secret(KEYCHAIN_DEFAULT_ACCOUNT).unwrap().as_deref(),
        Some(secret_b)
    );
    // Switch back to DeepSeek -> no need to re-paste key!
    set_active_llm_profile(&conn, &secrets, "preset-deepseek").unwrap();
    assert_eq!(
        secrets.get_secret(KEYCHAIN_DEFAULT_ACCOUNT).unwrap().as_deref(),
        Some(secret_a)
    );

    // Delete preset-glm & restore_default_llm_presets without overwriting DeepSeek or custom card
    delete_llm_profile(&conn, &secrets, "preset-glm").unwrap();
    let after_restore = restore_default_llm_presets(&conn).unwrap();
    assert!(after_restore.iter().any(|p| p.profile_id == "preset-glm"));
    assert!(after_restore
        .iter()
        .any(|p| p.profile_id == "preset-deepseek" && p.api_key_masked == mask_api_key(secret_a)));
    assert!(after_restore.iter().any(|p| p.profile_id == p_custom.profile_id));

    // Simulate macOS Keychain denial -> ERR-ST-007 and ZERO plaintext written to SQLite
    secrets.set_deny(true);
    let denied_secret = "sk-must-never-touch-disk-556677";
    let err = save_llm_profile(
        &conn,
        &secrets,
        Some("preset-mimo"),
        Some("mimo"),
        "MiMo",
        "https://api.xiaomimimo.com/v1",
        "mimo-v2-flash",
        Some(denied_secret),
        false,
    )
    .unwrap_err();
    assert_eq!(err.code, "ERR-ST-007");
    secrets.set_deny(false);

    // Redaction filter strips keys & Bearer headers from audit logs
    write_audit_log(
        &conn,
        "ST",
        "TEST_REDACT",
        None,
        None,
        None,
        &format!("Authorization: Bearer {} leaked {}", secret_a, denied_secret),
    )
    .unwrap();
    let logs = list_recent_audit_logs(&conn, 5).unwrap();
    assert!(!logs[0].summary.contains(secret_a));
    assert!(!logs[0].summary.contains(denied_secret));
    assert!(!redact_sensitive("Bearer abcdef123456").contains("abcdef123456"));

    // Clear key
    let cleared = clear_llm_profile_key(&conn, &secrets, "preset-deepseek").unwrap();
    assert_eq!(cleared.conn_status, "UNCONFIGURED");
    assert!(secrets.get_secret(&cleared.keychain_ref).unwrap().is_none());

    // Scan raw SQLite file bytes -> ZERO plaintext keys anywhere on disk!
    drop(conn);
    let db_bytes = fs::read(dir.path().join("data.sqlite")).unwrap();
    let db_lossy = String::from_utf8_lossy(&db_bytes);
    assert!(!db_lossy.contains(secret_a));
    assert!(!db_lossy.contains(secret_b));
    assert!(!db_lossy.contains(denied_secret));

    // Verify LocalVaultSecretStore AES-256-GCM encryption at rest & restart persistence (zero macOS Keychain popups)
    let vault = LocalVaultSecretStore::new(dir.path().to_path_buf());
    assert!(vault.get_secret("iw.byok.preset-deepseek").unwrap().is_none());
    vault.set_secret("iw.byok.preset-deepseek", secret_a).unwrap();
    let enc_bytes = fs::read(dir.path().join(".vault.enc")).unwrap();
    assert!(!String::from_utf8_lossy(&enc_bytes).contains(secret_a));
    let vault_reopened = LocalVaultSecretStore::new(dir.path().to_path_buf());
    assert_eq!(
        vault_reopened.get_secret("iw.byok.preset-deepseek").unwrap().as_deref(),
        Some(secret_a)
    );
    vault_reopened.delete_secret("iw.byok.preset-deepseek").unwrap();
    assert!(vault_reopened.get_secret("iw.byok.preset-deepseek").unwrap().is_none());
}

#[test]
fn f001_relwords_boundaries_reorder_reset_and_prefs() {
    let (_dir, db) = open_temp_db();
    let conn = db.conn.lock().unwrap();

    // Empty or >12 chars -> ERR-ST-008
    assert_eq!(add_rel_word(&conn, "   ").unwrap_err().code, "ERR-ST-008");
    assert_eq!(
        add_rel_word(&conn, "十三个字的超级长关系词测试啊").unwrap_err().code,
        "ERR-ST-008"
    );
    // Duplicate -> ERR-ST-009
    assert_eq!(add_rel_word(&conn, "但是").unwrap_err().code, "ERR-ST-009");

    // Add up to 30, 31st -> ERR-ST-010
    for i in 1..=24 {
        add_rel_word(&conn, &format!("词{}", i)).unwrap();
    }
    assert_eq!(list_rel_words(&conn).unwrap().len(), 30);
    assert_eq!(add_rel_word(&conn, "第三十一").unwrap_err().code, "ERR-ST-010");

    // Reorder
    let all = list_rel_words(&conn).unwrap();
    let mut rev_ids: Vec<String> = all.iter().map(|w| w.word_id.clone()).collect();
    rev_ids.reverse();
    let reordered = reorder_rel_words(&conn, &rev_ids).unwrap();
    assert_eq!(reordered[0].word_id, rev_ids[0]);

    // Delete down to 1, last delete -> ERR-ST-011
    for w in &reordered[1..] {
        delete_rel_word(&conn, &w.word_id).unwrap();
    }
    assert_eq!(list_rel_words(&conn).unwrap().len(), 1);
    assert_eq!(
        delete_rel_word(&conn, &reordered[0].word_id).unwrap_err().code,
        "ERR-ST-011"
    );

    // Reset restores exact 6 built-in words RW-SYS-01..06
    let reset = reset_default_rel_words(&conn).unwrap();
    assert_eq!(reset.len(), 6);
    assert_eq!(reset[0].word_id, "RW-SYS-01");
    assert_eq!(reset[0].label, "但是");

    // Theme mode, sound, auto_fit_canvas, auto_expand_article, onboarding prefs persist
    let init_pref = crate::storage::settings::get_app_pref(&conn, "/tmp").unwrap();
    assert!(init_pref.auto_fit_canvas);
    assert!(!init_pref.auto_expand_article);
    assert!(!init_pref.onboarding_completed);

    let pref = update_app_pref(
        &conn,
        "/tmp",
        Some("dark"),
        Some(false),
        Some(45),
        Some(60),
        Some(false),
        Some(true),
        Some(true),
    )
    .unwrap();
    assert_eq!(pref.theme_mode, "dark");
    assert!(!pref.sound_enabled);
    assert_eq!(pref.trash_retention_days, 45);
    assert_eq!(pref.api_timeout_sec, 60);
    assert!(!pref.auto_fit_canvas);
    assert!(pref.auto_expand_article);
    assert!(pref.onboarding_completed);

    // Tag deletion removes tag from capsules without deleting capsules
    let tp = create_topic(&conn, "标签测试").unwrap();
    let cap_with_tags = create_capsule(
        &conn,
        &tp.topic_id,
        "保留卡片，仅删标签",
        &["保留标签".to_string(), "待删标签".to_string()],
        "CANVAS",
        None,
        None,
    )
    .unwrap();
    let tags_before = crate::storage::workspace::list_tags(&conn).unwrap();
    let del_tag = tags_before.iter().find(|t| t.name == "待删标签").unwrap();
    let tags_after = crate::storage::settings::delete_tag(&conn, &del_tag.tag_id).unwrap();
    assert!(!tags_after.iter().any(|t| t.tag_id == del_tag.tag_id));
    let cap_after = get_capsule(&conn, &cap_with_tags.capsule_id).unwrap();
    assert_eq!(cap_after.status, "ACTIVE");
    assert_eq!(cap_after.tag_ids.len(), 1);
}

#[tokio::test]
async fn f001_ai_probe_5_states_and_timeout() {
    let server = MockServer::start().await;

    // 200 OK -> CONNECTED
    Mock::given(method("POST"))
        .and(path("/v1/chat/completions"))
        .respond_with(ResponseTemplate::new(200).set_body_json(serde_json::json!({
            "choices": [{ "message": { "content": "pong" } }]
        })))
        .expect(1)
        .mount(&server)
        .await;

    let res = probe_connection(&format!("{}/v1", server.uri()), "deepseek-chat", "sk-test-1234", 5).await;
    assert_eq!(res.conn_status, "CONNECTED");
    assert!(res.error_code.is_none());

    // 401 -> AUTH_FAILED (ERR-ST-003)
    let server401 = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/v1/chat/completions"))
        .respond_with(ResponseTemplate::new(401))
        .mount(&server401)
        .await;
    let res401 = probe_connection(&format!("{}/v1", server401.uri()), "m", "sk-bad-1234", 5).await;
    assert_eq!(res401.conn_status, "AUTH_FAILED");
    assert_eq!(res401.error_code.as_deref(), Some("ERR-ST-003"));

    // 404 -> UNREACHABLE (ERR-ST-004)
    let server404 = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/v1/chat/completions"))
        .respond_with(ResponseTemplate::new(404))
        .mount(&server404)
        .await;
    let res404 = probe_connection(&format!("{}/v1", server404.uri()), "m", "sk-test-1234", 5).await;
    assert_eq!(res404.conn_status, "UNREACHABLE");
    assert_eq!(res404.error_code.as_deref(), Some("ERR-ST-004"));

    // Hard timeout -> UNREACHABLE (ERR-ST-005)
    let server_slow = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/v1/chat/completions"))
        .respond_with(ResponseTemplate::new(200).set_delay(Duration::from_secs(3)))
        .mount(&server_slow)
        .await;
    let res_to = probe_connection(&format!("{}/v1", server_slow.uri()), "m", "sk-test-1234", 1).await;
    assert_eq!(res_to.conn_status, "UNREACHABLE");
    assert_eq!(res_to.error_code.as_deref(), Some("ERR-ST-005"));
}

// ==================== F002 & F003 TESTS ====================

#[test]
fn f002_workspace_inbox_guards_reorder_move_cascade_and_undo() {
    let (_dir, db) = open_temp_db();
    let conn = db.conn.lock().unwrap();

    // TP-INBOX protection (ERR-WK-002)
    assert_eq!(soft_delete_topic(&conn, INBOX_TOPIC_ID).unwrap_err().code, "ERR-WK-002");
    assert_eq!(archive_topic(&conn, INBOX_TOPIC_ID).unwrap_err().code, "ERR-WK-002");

    // Empty / >5000 chars / >10 tags validation
    assert_eq!(
        create_capsule(&conn, INBOX_TOPIC_ID, "   ", &[], "MENUBAR", None, None)
            .unwrap_err()
            .code,
        "ERR-WK-001"
    );
    let long_str = "字".repeat(5001);
    assert_eq!(
        create_capsule(&conn, INBOX_TOPIC_ID, &long_str, &[], "MENUBAR", None, None)
            .unwrap_err()
            .code,
        "ERR-WK-005"
    );
    let too_many_tags: Vec<String> = (1..=11).map(|i| format!("t{}", i)).collect();
    assert_eq!(
        create_capsule(&conn, INBOX_TOPIC_ID, "ok", &too_many_tags, "MENUBAR", None, None)
            .unwrap_err()
            .code,
        "ERR-WK-006"
    );

    // Topic creation & manual drag reorder persistence
    let tp1 = create_topic(&conn, "主题A").unwrap();
    let tp2 = create_topic(&conn, "主题B").unwrap();
    let tp3 = create_topic(&conn, "主题C").unwrap();
    reorder_topics(
        &conn,
        &[tp1.topic_id.clone(), tp3.topic_id.clone(), tp2.topic_id.clone()],
    )
    .unwrap();
    let ordered = list_topics(&conn).unwrap();
    assert_eq!(ordered[0].topic_id, INBOX_TOPIC_ID);
    assert_eq!(ordered[1].topic_id, tp1.topic_id);
    assert_eq!(ordered[2].topic_id, tp3.topic_id);
    assert_eq!(ordered[3].topic_id, tp2.topic_id);

    // Archive read-only guard (ERR-WK-003)
    archive_topic(&conn, &tp2.topic_id).unwrap();
    assert_eq!(
        create_capsule(&conn, &tp2.topic_id, "blocked", &[], "MENUBAR", None, None)
            .unwrap_err()
            .code,
        "ERR-WK-003"
    );

    // Batch create from inbox capsules (0 selected -> ERR-WK-004)
    assert_eq!(
        create_topic_from_capsules(&conn, "空", &[]).unwrap_err().code,
        "ERR-WK-004"
    );
    let c_in1 = create_capsule(&conn, INBOX_TOPIC_ID, "暂存1", &["AI".into()], "MENUBAR", None, None).unwrap();
    let c_in2 = create_capsule(&conn, INBOX_TOPIC_ID, "暂存2", &["AI".into(), "写作".into()], "MENUBAR", None, None).unwrap();
    let (tp_batch, _) = create_topic_from_capsules(
        &conn,
        "批量主题",
        &[c_in1.capsule_id.clone(), c_in2.capsule_id.clone()],
    )
    .unwrap();
    assert_eq!(get_capsule(&conn, &c_in1.capsule_id).unwrap().topic_id, tp_batch.topic_id);

    // Copy capsule produces independent CP with origin_capsule_id
    let copy_c = copy_capsule(&conn, &c_in1.capsule_id, &tp1.topic_id, None).unwrap();
    assert_ne!(copy_c.capsule_id, c_in1.capsule_id);
    assert_eq!(copy_c.origin_capsule_id.as_deref(), Some(c_in1.capsule_id.as_str()));

    // AC-F002-005: Reverse drag canvas -> inbox cascades link disconnect & gap dismiss, and Undo restores exact (360, 220) + link!
    let ca = create_capsule(&conn, &tp1.topic_id, "观点A", &[], "CANVAS", None, Some((100.0, 200.0))).unwrap();
    let cb = create_capsule(&conn, &tp1.topic_id, "观点B", &[], "CANVAS", None, Some((360.0, 220.0))).unwrap();
    let lk = create_manual_link(&conn, &tp1.topic_id, &ca.capsule_id, &cb.capsule_id, Some("因此")).unwrap();
    replace_topic_gaps(
        &conn,
        &tp1.topic_id,
        &[NewGapInput {
            anchor_type: "ON_CAPSULE".into(),
            anchor_capsule_ids: vec![cb.capsule_id.clone()],
            gap_summary: "缺例子".into(),
        }],
    )
    .unwrap();

    let moved = move_capsule(&conn, &cb.capsule_id, INBOX_TOPIC_ID, None, None).unwrap();
    assert_eq!(moved.capsule.topic_id, INBOX_TOPIC_ID);
    assert_eq!(moved.disconnected_link_ids, vec![lk.link_id.clone()]);
    assert_eq!(moved.dismissed_gap_ids.len(), 1);
    assert!(list_topic_links(&conn, &tp1.topic_id).unwrap().is_empty());

    // Execute Undo -> restores cb back to (360, 220) in tp1 AND restores lk to CONFIRMED!
    execute_undo(
        &conn,
        UndoAction::UndoMoveCapsule {
            capsule_id: cb.capsule_id.clone(),
            orig_topic_id: moved.orig_topic_id,
            orig_x: moved.orig_x,
            orig_y: moved.orig_y,
            disconnected_link_ids: moved.disconnected_link_ids,
            disconnected_links: moved.disconnected_links,
            dismissed_gap_ids: moved.dismissed_gap_ids,
        },
    )
    .unwrap();

    let restored_cb = get_capsule(&conn, &cb.capsule_id).unwrap();
    assert_eq!(restored_cb.topic_id, tp1.topic_id);
    assert_eq!(restored_cb.pos_x, 360.0);
    assert_eq!(restored_cb.pos_y, 220.0);
    let restored_links = list_topic_links(&conn, &tp1.topic_id).unwrap();
    assert_eq!(restored_links.len(), 1);
    assert_eq!(restored_links[0].confirm_status, "CONFIRMED");

    // Soft delete capsule from topic, then delete topic, then restore capsule -> falls back to TP-INBOX!
    let (trash_cap, _) = soft_delete_capsule(&conn, &ca.capsule_id).unwrap();
    soft_delete_topic(&conn, &tp1.topic_id).unwrap();
    let res_cap = restore_trash_item(&conn, &trash_cap.trash_id).unwrap();
    assert!(res_cap.fell_back_to_inbox);
    assert_eq!(get_capsule(&conn, &ca.capsule_id).unwrap().topic_id, INBOX_TOPIC_ID);

    // Restore archived topic & purge
    restore_archived_topic(&conn, &tp2.topic_id).unwrap();
    assert_eq!(get_topic(&conn, &tp2.topic_id).unwrap().status, "ACTIVE");
    let tr2 = soft_delete_topic(&conn, &tp2.topic_id).unwrap();
    purge_trash_item(&conn, &tr2.trash_id).unwrap();
    let next_id = next_entity_id(&conn, "TP").unwrap();
    assert_ne!(next_id, tp2.topic_id);
}

#[test]
fn f003_manual_links_guards_cycles_and_deterministic_fingerprint() {
    let (_dir, db) = open_temp_db();
    let conn = db.conn.lock().unwrap();
    let tp = create_topic(&conn, "画布测试").unwrap();

    let c1 = create_capsule(&conn, &tp.topic_id, "卡片1", &[], "CANVAS", None, Some((100.0, 100.0))).unwrap();
    let c2 = create_capsule(&conn, &tp.topic_id, "卡片2", &[], "CANVAS", None, Some((400.0, 100.0))).unwrap();
    let c3 = create_capsule(&conn, &tp.topic_id, "孤立备选卡", &[], "CANVAS", None, Some((100.0, 350.0))).unwrap();

    // TP-INBOX link blocked (ERR-CV-012)
    let cin = create_capsule(&conn, INBOX_TOPIC_ID, "暂存", &[], "MENUBAR", None, None).unwrap();
    assert_eq!(
        create_manual_link(&conn, INBOX_TOPIC_ID, &cin.capsule_id, &c1.capsule_id, None)
            .unwrap_err()
            .code,
        "ERR-CV-012"
    );

    // Self-loop blocked (ERR-CV-005)
    assert_eq!(
        create_manual_link(&conn, &tp.topic_id, &c1.capsule_id, &c1.capsule_id, None)
            .unwrap_err()
            .code,
        "ERR-CV-005"
    );

    // Valid link + duplicate directed blocked (ERR-CV-006 with existing_link_id)
    let lk1 = create_manual_link(&conn, &tp.topic_id, &c1.capsule_id, &c2.capsule_id, Some("因此")).unwrap();
    let dup_err = create_manual_link(&conn, &tp.topic_id, &c1.capsule_id, &c2.capsule_id, Some("但是")).unwrap_err();
    assert_eq!(dup_err.code, "ERR-CV-006");
    assert_eq!(dup_err.detail.as_deref(), Some(lk1.link_id.as_str()));

    // Bidirectional cycle allowed (B -> A) and reading_order breaks cycle deterministically without hanging
    let lk2 = create_manual_link(&conn, &tp.topic_id, &c2.capsule_id, &c1.capsule_id, Some("换个角度")).unwrap();
    // Reversing lk1 now collides with lk2 -> ERR-CV-006
    assert_eq!(reverse_link_direction(&conn, &lk1.link_id).unwrap_err().code, "ERR-CV-006");

    // Empty relation label ("") is allowed for pure order-only links; >12 chars -> ERR-CV-008
    let empty_lk = create_manual_link(&conn, &tp.topic_id, &c1.capsule_id, &c3.capsule_id, None).unwrap();
    assert_eq!(empty_lk.relation_label, "");
    disconnect_link(&conn, &empty_lk.link_id).unwrap();

    assert_eq!(
        update_link_label(&conn, &lk1.link_id, "十三个字的超级长自定义关系词啊", true)
            .unwrap_err()
            .code,
        "ERR-CV-008"
    );
    let before_rw_count = list_rel_words(&conn).unwrap().len();
    update_link_label(&conn, &lk1.link_id, "", false).unwrap();
    update_link_label(&conn, &lk1.link_id, "顺着往下看", true).unwrap();
    assert_eq!(list_rel_words(&conn).unwrap().len(), before_rw_count);

    // PSD-008: With >=2 capsules, ONLY capsules touching a CONFIRMED solid link participate in reading_order & fingerprint!
    let all_caps = vec![c1.clone(), c2.clone(), c3.clone()];
    let links = list_topic_links(&conn, &tp.topic_id).unwrap();
    let participating = get_participating_capsules(&all_caps, &links);
    assert_eq!(participating.len(), 2);
    assert!(participating.iter().all(|c| c.capsule_id != c3.capsule_id));

    let order = compute_reading_order(&all_caps, &links);
    assert_eq!(order.get(&c1.capsule_id), Some(&1));
    assert_eq!(order.get(&c2.capsule_id), Some(&2));
    assert_eq!(order.get(&c3.capsule_id), None);

    // Modifying isolated draft c3 does NOT change graph_fingerprint!
    let fp1 = compute_graph_fingerprint(&all_caps, &links);
    let mut all_caps_mod = all_caps.clone();
    all_caps_mod[2].raw_content = "改了孤立备选卡内容".to_string();
    let fp2 = compute_graph_fingerprint(&all_caps_mod, &links);
    assert_eq!(fp1, fp2);

    // Disconnect lk2 -> reverse lk1 succeeds -> clear all links -> undo restores all
    disconnect_link(&conn, &lk2.link_id).unwrap();
    let rev = reverse_link_direction(&conn, &lk1.link_id).unwrap();
    assert_eq!(rev.source_capsule_id, c2.capsule_id);
    assert_eq!(rev.target_capsule_id, c1.capsule_id);

    let (ai_added, _) = apply_ai_suggested_links(
        &conn,
        &tp.topic_id,
        &[SuggestedLinkInput {
            source_capsule_id: c1.capsule_id.clone(),
            target_capsule_id: c3.capsule_id.clone(),
            relation_label: "".into(),
        }],
    )
    .unwrap();
    assert_eq!(ai_added[0].relation_label, "");
    assert_eq!(list_topic_links(&conn, &tp.topic_id).unwrap().len(), 2);

    let cleared = clear_all_topic_links(&conn, &tp.topic_id).unwrap();
    assert_eq!(cleared.len(), 2);
    assert!(list_topic_links(&conn, &tp.topic_id).unwrap().is_empty());

    execute_undo(&conn, UndoAction::UndoClearAllLinks { items: cleared }).unwrap();
    let restored = list_topic_links(&conn, &tp.topic_id).unwrap();
    assert_eq!(restored.len(), 2);
    assert!(restored.iter().any(|l| l.confirm_status == "CONFIRMED"));
    assert!(restored.iter().any(|l| l.confirm_status == "AI_SUGGESTED"));
}

// ==================== F004 TESTS ====================

#[test]
fn f004_minimal_context_isolation_tamper_guard_and_protective_revert() {
    let (_dir, db) = open_temp_db();
    let conn = db.conn.lock().unwrap();

    let tp1 = create_topic(&conn, "当前主题").unwrap();
    let tp_other = create_topic(&conn, "机密其他主题").unwrap();
    create_capsule(&conn, &tp_other.topic_id, "绝不能泄露的跨主题秘密", &[], "CANVAS", None, None).unwrap();
    create_capsule(&conn, INBOX_TOPIC_ID, "绝不能泄露的暂存区秘密", &[], "MENUBAR", None, None).unwrap();

    let c1 = create_capsule(&conn, &tp1.topic_id, "原话一", &[], "CANVAS", None, Some((100.0, 100.0))).unwrap();
    let c2 = create_capsule(&conn, &tp1.topic_id, "原话二", &[], "CANVAS", None, Some((360.0, 100.0))).unwrap();
    let c3 = create_capsule(&conn, &tp1.topic_id, "原话三", &[], "CANVAS", None, Some((620.0, 100.0))).unwrap();
    let solid = create_manual_link(&conn, &tp1.topic_id, &c1.capsule_id, &c2.capsule_id, Some("因此")).unwrap();

    // Minimal context isolation assertion (0 bytes from other topics or TP-INBOX)
    let ctx = build_topic_minimal_context(&conn, &tp1.topic_id, false).unwrap();
    let msgs = build_ai_link_messages(&ctx);
    let payload_str = serde_json::to_string(&msgs).unwrap();
    assert!(!payload_str.contains("机密其他主题"));
    assert!(!payload_str.contains("绝不能泄露"));
    assert!(payload_str.contains(&c1.capsule_id));

    // Malicious tamper payload attempting to rewrite raw_content, delete solid link, duplicate solid link + 2 valid suggestions
    let malicious_json = serde_json::json!({
        "capsules": [{ "capsule_id": c1.capsule_id, "raw_content": "被篡改的原话" }],
        "delete_links": [solid.link_id],
        "suggested_links": [
            { "source_capsule_id": c1.capsule_id, "target_capsule_id": c2.capsule_id, "relation_label": "重复实线" },
            { "source_capsule_id": c2.capsule_id, "target_capsule_id": c3.capsule_id, "relation_label": "进一步" },
            { "source_capsule_id": c1.capsule_id, "target_capsule_id": c3.capsule_id, "relation_label": "举个例子" }
        ]
    })
    .to_string();

    let guarded = parse_and_guard_ai_links(&malicious_json, &ctx);
    assert!(guarded.tamper_detected);
    assert_eq!(guarded.suggestions.len(), 2);

    // Apply in-place -> capsule coords & raw_content & solid link 100% untouched
    let (added, _snap) = apply_ai_suggested_links(&conn, &tp1.topic_id, &guarded.suggestions).unwrap();
    assert_eq!(added.len(), 2);
    assert_eq!(get_capsule(&conn, &c1.capsule_id).unwrap().raw_content, "原话一");
    assert_eq!(get_capsule(&conn, &c1.capsule_id).unwrap().pos_x, 100.0);

    // User confirms ONE of the two AI dashed links -> protective revert MUST keep it and ONLY revert the remaining dashed link!
    confirm_link(&conn, &added[0].link_id).unwrap();
    revert_latest_ai_layout(&conn, &tp1.topic_id).unwrap();

    let remaining = list_topic_links(&conn, &tp1.topic_id).unwrap();
    assert_eq!(remaining.len(), 2); // original solid + confirmed added[0]
    assert!(remaining.iter().any(|l| l.link_id == solid.link_id && l.confirm_status == "CONFIRMED"));
    assert!(remaining.iter().any(|l| l.link_id == added[0].link_id && l.confirm_status == "CONFIRMED"));
    assert!(!remaining.iter().any(|l| l.link_id == added[1].link_id));

    // Topic concurrency lock RAII
    let lock = TopicAiLock::new();
    {
        let _g = lock.try_acquire(&tp1.topic_id, "ERR-CV-007").unwrap();
        assert_eq!(lock.try_acquire(&tp1.topic_id, "ERR-CV-007").unwrap_err().code, "ERR-CV-007");
    }
    assert!(lock.try_acquire(&tp1.topic_id, "ERR-CV-007").is_ok());

    // Confirm all
    let (added2, _) = apply_ai_suggested_links(
        &conn,
        &tp1.topic_id,
        &[SuggestedLinkInput {
            source_capsule_id: c1.capsule_id.clone(),
            target_capsule_id: c3.capsule_id.clone(),
            relation_label: "但是".into(),
        }],
    )
    .unwrap();
    assert_eq!(added2.len(), 1);
    let confirmed_ids = confirm_all_topic_links(&conn, &tp1.topic_id).unwrap();
    assert_eq!(confirmed_ids.len(), 1);
}

// ==================== F005 & F006 TESTS ====================

#[tokio::test]
async fn f005_humanizer_diff_guard_and_concat_85_circuit_breaker() {
    let (_dir, db) = open_temp_db();
    let conn = db.conn.lock().unwrap();
    let tp = create_topic(&conn, "为什么先记碎片再成文").unwrap();
    let c1 = create_capsule(&conn, &tp.topic_id, "我平时想到一个点子总是直接打开空白文档结果卡半小时。", &[], "CANVAS", None, Some((100.0, 100.0))).unwrap();
    let c2 = create_capsule(&conn, &tp.topic_id, "把想法先拆成短胶囊贴在画布上，思路反而一下就顺了。", &[], "CANVAS", None, Some((400.0, 100.0))).unwrap();
    create_manual_link(&conn, &tp.topic_id, &c1.capsule_id, &c2.capsule_id, Some("但是")).unwrap();

    let ctx = build_topic_minimal_context(&conn, &tp.topic_id, true).unwrap();
    drop(conn);

    // Verify PSD-013 slimmed positive oil-tone cores, fixed Style Anchor & local tone_lint + postprocess_markdown
    let anchor = compute_style_anchor(&ctx.capsules);
    assert!(anchor.contains("第一人称"));
    // Verify Style Anchor bugfix: "值得" and "自己" must NOT falsely trigger first-person or colloquial!
    let formal_cap = Capsule {
        capsule_id: "CP-F".into(),
        topic_id: tp.topic_id.clone(),
        raw_content: "这套架构值得长期评估，系统会自己处理并发与数据持久化。".into(),
        char_count: 26,
        tag_ids: vec![],
        source_type: "CANVAS".into(),
        origin_capsule_id: None,
        pos_x: 0.0,
        pos_y: 0.0,
        is_folded_origin: false,
        status: "ACTIVE".into(),
        created_at: String::new(),
        updated_at: String::new(),
        version: 1,
    };
    let formal_anchor = compute_style_anchor(&[formal_cap]);
    assert!(formal_anchor.contains("无显式第一人称"));

    let base_core = build_writing_base_core("按顺序组织", "合理分段");
    assert!(base_core.contains("oil-tone"));
    assert!(base_core.contains("取舍顺序"));
    assert!(base_core.contains("装饰双引号"));

    // Local postprocess_markdown: strips fences, ensures heading/list blank lines & CJK-ASCII spacing
    let messy_md = "```markdown\n# 一句话编程\nAI的vibecoding在2026年改变了流程。\n- **问题一**：缺少高并发\n- **问题二**：安全漏洞\n结尾总结。\n```";
    let clean_md = postprocess_markdown(messy_md);
    assert!(clean_md.starts_with("# 一句话编程\n\nAI 的 vibecoding 在 2026 年改变了流程。"));
    assert!(clean_md.contains("流程。\n\n- **问题一**：缺少高并发\n- **问题二**：安全漏洞\n\n结尾总结。"));

    // Local pure-Markdown dual-color attribution recovers USER_RAW even across auto-spaced CJK/ASCII
    let attr_spans = attribute_markdown_to_spans(
        &format!("# 先记碎片再成文\n\n{}\n\n顺着看，{}", c1.raw_content, c2.raw_content),
        &ctx.capsules,
    );
    assert!(attr_spans.iter().any(|s| s.origin_type == "USER_RAW" && s.source_capsule_id.as_deref() == Some(c1.capsule_id.as_str())));
    assert!(attr_spans.iter().any(|s| s.origin_type == "USER_RAW" && s.source_capsule_id.as_deref() == Some(c2.capsule_id.as_str())));
    assert!(attr_spans.iter().any(|s| s.origin_type == "AI_BRIDGE" && s.content.contains("# 先记碎片再成文")));

    // Outline JSON local 100% capsule coverage repair (automatically appends omitted c2!)
    let partial_outline_json = serde_json::json!({
        "title": "为什么先记碎片",
        "thesis": "先记短卡片能避免空白页卡壳",
        "sections": [
            { "heading": "空白页容易卡壳", "point": "直接写长文阻力大", "capsule_ids": [c1.capsule_id] }
        ]
    })
    .to_string();
    let repaired = parse_and_repair_outline(&partial_outline_json, &ctx).unwrap();
    assert!(repaired.sections[0].capsule_ids.contains(&c2.capsule_id));

    // Local tone_lint + VibeHub 11 Chinese tics scanner catches AI tics with 0 false positives on clean prose
    let ai_slop_sample = "在当今时代下，我会稳稳地接住你的情绪。先把逻辑压实再结构收口，把“真实”放回“产品”里。它不是普通工具，而是穿越信息迷雾的灯塔；这不会增加负担，而是带来赋能。如果你愿意，我下一步给你一版。";
    let hints = scan_ai_flavor_hints(ai_slop_sample);
    assert!(hints.len() >= 6, "expected >=6 lint hints, got {:?}", hints);
    let clean_sample = "我平时想到一个点子总是先记成短句，再慢慢理清顺序。2025 年 3 月升级后，AI 编程工具的响应快了不少。";
    assert!(scan_ai_flavor_hints(clean_sample).is_empty());

    let (msgs_concat, _) = build_article_messages(&ctx, "CONCAT_ONLY");
    assert!(msgs_concat[0].content.contains("轻度顺句"));
    assert!(msgs_concat[0].content.contains("绝不加标题、列表、加粗"));
    let (msgs_light, _) = build_article_messages(&ctx, "LIGHT_SMOOTH");
    assert!(msgs_light[0].content.contains("输出段落"));
    let (msgs_formal, _) = build_article_messages(&ctx, "FORMAL_ARTICLE");
    assert!(msgs_formal[0].content.contains("输出文章"));

    // Verify Quality-First FORMAL_ARTICLE 3-call pure-Markdown pipeline:
    // Call 1: Outline JSON (json_mode) -> Call 2: Section pure Markdown -> Call 3: Minimal-Edit Pass 2 (receives lint hints)
    {
        use std::sync::atomic::{AtomicUsize, Ordering};
        use std::sync::Arc;
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        use tokio::net::TcpListener;

        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        let hits = Arc::new(AtomicUsize::new(0));
        let pass2_received_lint = Arc::new(AtomicUsize::new(0));
        let hits_srv = Arc::clone(&hits);
        let lint_srv = Arc::clone(&pass2_received_lint);
        let c1_srv = c1.clone();
        let c2_srv = c2.clone();

        tokio::spawn(async move {
            for _ in 0..3 {
                if let Ok((mut sock, _)) = listener.accept().await {
                    let mut buf = vec![0u8; 32768];
                    let nbytes = sock.read(&mut buf).await.unwrap_or(0);
                    let req_str = String::from_utf8_lossy(&buf[..nbytes]);
                    let n = hits_srv.fetch_add(1, Ordering::SeqCst);
                    if n == 2 && req_str.contains("最小改动") && req_str.contains("稳稳") {
                        lint_srv.fetch_add(1, Ordering::SeqCst);
                    }
                    let reply_text = if n == 0 {
                        // Step 1: Outline JSON
                        serde_json::json!({
                            "title": "先写碎片再成文",
                            "thesis": "先记短卡片再理顺思路更轻松",
                            "sections": [{
                                "heading": "为什么空白文档容易卡壳",
                                "point": "直接开空白页阻力大，拆短卡片就顺了",
                                "capsule_ids": [c1_srv.capsule_id, c2_srv.capsule_id]
                            }]
                        })
                        .to_string()
                    } else if n == 1 {
                        // Step 2: Section pure Markdown (contains an AI tic for Pass 2 to clean!)
                        format!(
                            "## 为什么空白文档容易卡壳\n\n我会稳稳地接住你的想法。{}\n\n{}",
                            c1_srv.raw_content, c2_srv.raw_content
                        )
                    } else {
                        // Step 3: Pass 2 minimal edit pure Markdown
                        format!(
                            "# 先写碎片再成文\n\n## 为什么空白文档容易卡壳\n\n{}\n\n{}",
                            c1_srv.raw_content, c2_srv.raw_content
                        )
                    };
                    let body = serde_json::json!({
                        "choices": [{ "message": { "content": reply_text } }]
                    })
                    .to_string();
                    let resp = format!(
                        "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                        body.len(),
                        body
                    );
                    let _ = sock.write_all(resp.as_bytes()).await;
                }
            }
        });

        let out2 = run_article_synthesis_pipeline(
            &ctx,
            "FORMAL_ARTICLE",
            &format!("http://127.0.0.1:{}/v1", port),
            "deepseek-chat",
            "sk-3step-test",
            5,
        )
        .await
        .unwrap();
        assert_eq!(hits.load(Ordering::SeqCst), 3);
        assert_eq!(pass2_received_lint.load(Ordering::SeqCst), 1);
        assert!(!out2.pass2_fallback);
        let final_md: String = out2.spans.iter().map(|s| s.content.as_str()).collect();
        assert!(final_md.contains("# 先写碎片再成文\n\n## 为什么空白文档容易卡壳"));
        assert!(!final_md.contains("稳稳地接住"));
        assert!(out2.spans.iter().any(|s| s.origin_type == "USER_RAW" && s.source_capsule_id.as_deref() == Some(c1.capsule_id.as_str())));
    }

    // 1. Character-level LCS Diff Guard: weak model sneaks rewrite into "type": "raw" -> rewritten half downgraded to AI_BRIDGE!
    let sneaky_spans = vec![ModelSpanInput {
        span_type: "raw".into(),
        capsule_id: Some(c1.capsule_id.clone()),
        text: "我平时想到一个点子总是直接打开空白文档，这充分彰显了现代创作者的深层焦虑。".into(),
    }];
    let calibrated = calibrate_model_spans(&sneaky_spans, &ctx.capsules);
    assert!(calibrated.iter().any(|s| s.origin_type == "USER_RAW" && s.content.contains("我平时想到一个点子总是直接打开空白文档")));
    assert!(calibrated.iter().any(|s| s.origin_type == "AI_BRIDGE" && s.content.contains("充分彰显")));

    // 2. CONCAT_ONLY < 75% retention -> retries once with assistant history -> still < 75% -> deterministic local 100% fallback!
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/v1/chat/completions"))
        .respond_with(ResponseTemplate::new(200).set_body_json(serde_json::json!({
            "choices": [{
                "message": {
                    "content": "我平时想到一个点子，然后直接跳过了第二句。"
                }
            }]
        })))
        .expect(2) // Initial call + 1 retry!
        .mount(&server)
        .await;

    let synth = run_article_synthesis_pipeline(
        &ctx,
        "CONCAT_ONLY",
        &format!("{}/v1", server.uri()),
        "deepseek-chat",
        "sk-test-1234",
        5,
    )
    .await
    .unwrap();

    assert!(synth.retried_low_temp);
    assert!(synth.used_concat_fallback);
    assert_eq!(compute_raw_retention_ratio(&synth.spans, &ctx.capsules), 1.0);
    let full_text: String = synth.spans.iter().map(|s| s.content.as_str()).collect();
    assert!(full_text.contains(&c1.raw_content));
    assert!(full_text.contains(&c2.raw_content));
    assert!(full_text.contains("但是"));
}

#[test]
fn f006_source_diff_20_fifo_versions_guard_and_pure_export() {
    let (dir, db) = open_temp_db();
    let conn = db.conn.lock().unwrap();
    let tp1 = create_topic(&conn, "写作/复盘:2026").unwrap();
    let tp_other = create_topic(&conn, "独立主题").unwrap();

    let initial_spans = vec![
        TextSpan {
            span_id: "SP-1".into(),
            seq_no: 1,
            content: "创作者第一句原话。".into(),
            origin_type: "USER_RAW".into(),
            source_capsule_id: Some("CP-1".into()),
        },
        TextSpan {
            span_id: "SP-2".into(),
            seq_no: 2,
            content: "顺着往下看，".into(),
            origin_type: "AI_BRIDGE".into(),
            source_capsule_id: None,
        },
        TextSpan {
            span_id: "SP-3".into(),
            seq_no: 3,
            content: "创作者第二句原话。".into(),
            origin_type: "USER_RAW".into(),
            source_capsule_id: Some("CP-2".into()),
        },
    ];

    let (doc, _) = save_article_doc(&conn, &tp1.topic_id, "LIGHT_SMOOTH", "fp-abc", &initial_spans, false, None).unwrap();
    assert!(find_style_cache(&conn, &tp1.topic_id, "fp-abc", "LIGHT_SMOOTH").unwrap().is_some());

    // Source view edit: user inserts 12 chars -> diff tags ONLY edited part USER_EDITED & keeps untouched USER_RAW + source_capsule_id!
    let edited_md = "创作者第一句原话。这是我亲手补充的新句子。顺着往下看，创作者第二句原话。";
    let diffed = diff_source_edit(&doc.spans, edited_md);
    assert!(diffed.iter().any(|s| s.origin_type == "USER_EDITED" && s.content.contains("这是我亲手补充的新句子")));
    assert!(diffed.iter().any(|s| s.origin_type == "USER_RAW" && s.source_capsule_id.as_deref() == Some("CP-1")));
    assert!(diffed.iter().any(|s| s.origin_type == "USER_RAW" && s.source_capsule_id.as_deref() == Some("CP-2")));

    // Optimistic lock conflict on stale version (ERR-AR-010)
    let updated = update_article_from_source(&conn, &tp1.topic_id, edited_md, Some(doc.version)).unwrap();
    assert_eq!(
        update_article_from_source(&conn, &tp1.topic_id, "stale", Some(doc.version))
            .unwrap_err()
            .code,
        "ERR-AR-010"
    );

    // Inline span edit -> USER_EDITED preserving source_capsule_id
    let sp1_id = updated.spans[0].span_id.clone();
    let inline_doc = update_span_inline(&conn, &tp1.topic_id, &sp1_id, "手改第一句。", Some(updated.version)).unwrap();
    assert_eq!(inline_doc.spans[0].origin_type, "USER_EDITED");

    // Sandwich refine message & cleaner (uses dedicated OIL_TONE_REFINE_CORE without "严禁修改任何创作者原话" contradiction)
    let sm = build_sandwich_refine_messages("前文内容", "原句", "后文内容", "更口语一点");
    assert!(sm[0].content.contains("oil-tone"));
    assert!(!sm[0].content.contains("严禁修改任何创作者原话"));
    assert_eq!(
        clean_refined_output("“<TARGET>改后的自然一句</TARGET>”", "原句", "前文内容", "后文内容"),
        "改后的自然一句"
    );

    // Arbitrary char-range splice across multiple spans (drag-selection spotlight refinement)
    let (spliced, new_sp_id, ns, ne) =
        splice_spans_by_char_range(&initial_spans, 4, 15, "精简后的过渡，").unwrap();
    assert_eq!(ns, 4);
    assert_eq!(ne, 4 + "精简后的过渡，".chars().count());
    let joined: String = spliced.iter().map(|s| s.content.as_str()).collect();
    assert_eq!(joined, "创作者第精简后的过渡，创作者第二句原话。");
    assert!(spliced.iter().any(|s| s.span_id == new_sp_id && s.origin_type == "AI_BRIDGE"));
    assert_eq!(spliced[0].origin_type, "USER_RAW");
    assert_eq!(spliced[0].source_capsule_id.as_deref(), Some("CP-1"));
    assert_eq!(spliced.last().unwrap().origin_type, "USER_RAW");
    assert_eq!(spliced.last().unwrap().source_capsule_id.as_deref(), Some("CP-2"));

    // Async no-change auto-retry guard: 1st reply echoes unchanged text -> auto-retries and returns genuinely refined text!
    let rt = tokio::runtime::Runtime::new().unwrap();
    rt.block_on(async {
        use std::sync::atomic::{AtomicUsize, Ordering};
        use std::sync::Arc;
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        use tokio::net::TcpListener;

        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        let hits = Arc::new(AtomicUsize::new(0));
        let hits_srv = Arc::clone(&hits);

        tokio::spawn(async move {
            for _ in 0..2 {
                if let Ok((mut sock, _)) = listener.accept().await {
                    let mut buf = [0u8; 8192];
                    let _ = sock.read(&mut buf).await;
                    let n = hits_srv.fetch_add(1, Ordering::SeqCst);
                    let reply_text = if n == 0 {
                        "。两者一对比，差别就出来了："
                    } else {
                        "一对比，差别立现："
                    };
                    let body = serde_json::json!({
                        "choices": [{ "message": { "content": reply_text } }]
                    })
                    .to_string();
                    let resp = format!(
                        "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                        body.len(),
                        body
                    );
                    let _ = sock.write_all(resp.as_bytes()).await;
                }
            }
        });

        let (refined, _) = run_sandwich_refine(
            &format!("http://127.0.0.1:{}/v1", port),
            "sk-test-refine",
            "deepseek-chat",
            5,
            "前文",
            "。两者一对比，差别就出来了：",
            "后文",
            "简洁一点",
        )
        .await
        .unwrap();
        assert_eq!(hits.load(Ordering::SeqCst), 2);
        assert_eq!(refined, "一对比，差别立现：");
    });

    // Independent per-topic 20-version FIFO cap + PRE_RESTORE_GUARD
    let other_v = create_article_version(&conn, &tp_other.topic_id, "GRAPH_REGEN", "LIGHT_SMOOTH", "fp-o", &initial_spans).unwrap();
    let mut created_ids = Vec::new();
    for _ in 0..21 {
        let v = create_article_version(&conn, &tp1.topic_id, "GRAPH_REGEN", "LIGHT_SMOOTH", "fp-abc", &initial_spans).unwrap();
        created_ids.push(v.version_id);
    }
    let all_vers = list_article_versions(&conn).unwrap();
    let tp1_vers: Vec<_> = all_vers.iter().filter(|v| v.topic_id == tp1.topic_id).collect();
    assert_eq!(tp1_vers.len(), 20);
    assert!(!tp1_vers.iter().any(|v| v.version_id == created_ids[0])); // 1st evicted FIFO
    assert!(all_vers.iter().any(|v| v.version_id == other_v.version_id)); // tp_other untouched!

    // Restore non-existent version -> ERR-AR-009
    assert_eq!(restore_article_version(&conn, &tp1.topic_id, "AV-MISSING").unwrap_err().code, "ERR-AR-009");
    let (_restored, guard) = restore_article_version(&conn, &tp1.topic_id, &created_ids[20]).unwrap();
    assert!(guard.is_some());
    assert_eq!(guard.unwrap().trigger_reason, "PRE_RESTORE_GUARD");

    // Clear history for tp1 -> removes only tp1's snapshots, leaves tp_other intact
    let cleared_cnt = clear_article_versions(&conn, &tp1.topic_id).unwrap();
    assert!(cleared_cnt > 0);
    let after_clear = list_article_versions(&conn).unwrap();
    assert!(!after_clear.iter().any(|v| v.topic_id == tp1.topic_id));
    assert!(after_clear.iter().any(|v| v.version_id == other_v.version_id));

    // Deterministic Markdown heading spacing guard prevents `# 标题` gluing onto paragraph text
    let normalized = postprocess_markdown("# 一句话编程\nAI的vibecoding改变了流程。");
    assert_eq!(normalized, "# 一句话编程\n\nAI 的 vibecoding 改变了流程。");

    // Pure Markdown purification & filename sanitizer
    assert_eq!(sanitize_export_filename(&tp1.title), "写作_复盘_2026.md");
    assert_eq!(purify_markdown("第一段\n\n\n\n第二段").unwrap(), "第一段\n\n第二段");
    assert_eq!(
        purify_markdown("泄露了 <TARGET>标签</TARGET>").unwrap_err().code,
        "ERR-AR-008"
    );
    assert_eq!(
        purify_markdown("泄露了 span_id 和 CP-20261202-0001").unwrap_err().code,
        "ERR-AR-008"
    );
    let out_file = dir.path().join("clean.md");
    write_markdown_file(&out_file, "干净的正文\n\n第二段").unwrap();
    assert_eq!(fs::read_to_string(&out_file).unwrap(), "干净的正文\n\n第二段");
}

// ==================== F007 TESTS ====================

#[test]
fn f007_gaps_interview_bridge_5_round_cap_and_non_destructive_split() {
    let (_dir, db) = open_temp_db();
    let conn = db.conn.lock().unwrap();
    let tp = create_topic(&conn, "深度启发主题").unwrap();

    let c1 = create_capsule(&conn, &tp.topic_id, "短想法一，大约二十个字左右。", &[], "CANVAS", None, Some((100.0, 100.0))).unwrap();
    let c2 = create_capsule(&conn, &tp.topic_id, "短想法二，逻辑稍微跳了一下。", &[], "CANVAS", None, Some((500.0, 100.0))).unwrap();
    let long_raw = "这是一条超过八十个字的较长灵感胶囊，包含三个不同的意思单元：第一，碎片想法往往出现在通勤或散步路上；第二，如果当时逼自己写完整段落很快就会放弃；第三，先把零碎句子扔进暂存区再慢慢连线成文，创作者的心理阻力会小很多。";
    assert!(long_raw.chars().count() > 80);
    let c_long = create_capsule(&conn, &tp.topic_id, long_raw, &["灵感".into()], "CANVAS", None, Some((100.0, 320.0))).unwrap();

    // 1. Gap parsing + BETWEEN_CAPSULES interview -> creates new CP + 2 solid bridge links A->M & M->B + resolves gap!
    let ctx = build_topic_minimal_context(&conn, &tp.topic_id, false).unwrap();
    let _gap_msgs = build_gap_find_messages(&ctx);
    let gap_json = serde_json::json!({
        "gaps": [{
            "anchor_type": "BETWEEN_CAPSULES",
            "anchor_capsule_ids": [c1.capsule_id, c2.capsule_id],
            "gap_summary": "缺个过渡例子"
        }]
    })
    .to_string();
    let parsed_gaps = parse_gap_findings(&gap_json, &ctx);
    let gaps = replace_topic_gaps(&conn, &tp.topic_id, &parsed_gaps).unwrap();
    assert_eq!(gaps.len(), 1);

    let iv = create_interview_session(
        &conn,
        &tp.topic_id,
        Some(&gaps[0].gap_id),
        &c1.capsule_id,
        &parse_single_question("{\"question\":\"能举一个你最近遇到过的具体例子吗？\"}"),
    )
    .unwrap();

    // Empty answer -> ERR-CV-010
    assert_eq!(
        record_interview_answer(&conn, &iv.interview_id, "   ", None, None, None, false)
            .unwrap_err()
            .code,
        "ERR-CV-010"
    );

    let _fup_msgs = build_interview_followup_messages(&ctx, &c1, &iv.turns, "昨天散步时想到的例子", 1, true);
    let fup = parse_interview_followup(
        "{\"is_resolved\":false,\"suggested_relation_in\":\"举个例子\",\"suggested_relation_out\":\"因此\",\"next_question\":\"当时是什么触动了你？\"}",
        false,
    );
    let ans = record_interview_answer(
        &conn,
        &iv.interview_id,
        "昨天散步时我突然想到这个切入点。",
        fup.suggested_relation_in.as_deref(),
        fup.suggested_relation_out.as_deref(),
        fup.next_question.as_deref(),
        fup.is_resolved,
    )
    .unwrap();
    assert_eq!(ans.added_links.len(), 2); // A->M and M->B!
    assert_eq!(ans.resolved_gap_id.as_deref(), Some(gaps[0].gap_id.as_str()));
    assert_eq!(ans.session.round_count, 2);

    // Advance rounds 2..=5 -> auto-completes at round 5
    for r in 2..=5 {
        let res = record_interview_answer(
            &conn,
            &iv.interview_id,
            &format!("第 {} 轮补充", r),
            Some("进一步"),
            None,
            Some("下一问"),
            false,
        )
        .unwrap();
        if r == 5 {
            assert!(res.auto_completed);
            assert_eq!(res.session.status, "COMPLETED");
        }
    }

    // 2. Long capsule split: short capsule blocked (ERR-CV-009), <2 drafts blocked (ERR-CV-009)
    assert_eq!(
        confirm_capsule_split(
            &conn,
            &c1.capsule_id,
            &[
                SplitDraftItem { id: "1".into(), suggested_text: "A".into(), suggested_tags: vec![] },
                SplitDraftItem { id: "2".into(), suggested_text: "B".into(), suggested_tags: vec![] },
            ]
        )
        .unwrap_err()
        .code,
        "ERR-CV-009"
    );
    assert_eq!(
        confirm_capsule_split(
            &conn,
            &c_long.capsule_id,
            &[SplitDraftItem { id: "1".into(), suggested_text: "只剩一条".into(), suggested_tags: vec![] }]
        )
        .unwrap_err()
        .code,
        "ERR-CV-009"
    );

    let parsed_drafts = parse_split_drafts(
        &serde_json::json!({
            "drafts": [
                { "suggested_text": "碎片想法往往出现在通勤或散步路上。", "suggested_tags": ["场景"] },
                { "suggested_text": "如果当时逼自己写完整段落很快就会放弃。", "suggested_tags": ["阻力"] },
                { "suggested_text": "先把零碎句子扔进暂存区再慢慢连线成文，阻力会小很多。", "suggested_tags": ["方法"] }
            ]
        })
        .to_string(),
    );
    let split_res = confirm_capsule_split(&conn, &c_long.capsule_id, &parsed_drafts).unwrap();
    assert_eq!(split_res.children.len(), 3);
    // Parent raw_content is BYTE-FOR-BYTE UNCHANGED and folded!
    assert_eq!(split_res.parent.raw_content, long_raw);
    assert!(split_res.parent.is_folded_origin);

    // Folded parent MUST be excluded from participating capsules for synthesis!
    let active_caps: Vec<Capsule> = list_capsules(&conn)
        .unwrap()
        .into_iter()
        .filter(|c| c.topic_id == tp.topic_id)
        .collect();
    let topic_links: Vec<Link> = list_topic_links(&conn, &tp.topic_id).unwrap();
    let participating = get_participating_capsules(&active_caps, &topic_links);
    assert!(participating.iter().all(|c| c.capsule_id != c_long.capsule_id));

    // Undo split -> removes children & unfolds parent
    execute_undo(
        &conn,
        UndoAction::UndoSplitCapsule {
            parent_capsule_id: c_long.capsule_id.clone(),
            child_capsule_ids: split_res.children.iter().map(|c| c.capsule_id.clone()).collect(),
            disconnected_parent_link_ids: split_res.disconnected_parent_link_ids,
        },
    )
    .unwrap();
    let unfolded = get_capsule(&conn, &c_long.capsule_id).unwrap();
    assert!(!unfolded.is_folded_origin);
    assert_eq!(unfolded.raw_content, long_raw);
}

// ==================== AUDIT A+B REGRESSION TESTS ====================

#[tokio::test]
async fn audit_ab_fixes_attribution_pass2_outline_cache_security_and_undo() {
    let (dir, db) = open_temp_db();

    // 1. Punctuation-tolerant attribution & single-char capsule attribution (1.3 + 2.6)
    let cap_punct = Capsule {
        capsule_id: "CP-PUNCT".into(),
        topic_id: "TP-T".into(),
        raw_content: "用了两周，效果不错，焦虑少了".into(),
        char_count: 14,
        tag_ids: vec![],
        source_type: "CANVAS".into(),
        origin_capsule_id: None,
        pos_x: 0.0,
        pos_y: 0.0,
        is_folded_origin: false,
        status: "ACTIVE".into(),
        created_at: String::new(),
        updated_at: String::new(),
        version: 1,
    };
    let cap_single = Capsule {
        capsule_id: "CP-ONE".into(),
        topic_id: "TP-T".into(),
        raw_content: "慢".into(),
        char_count: 1,
        tag_ids: vec![],
        source_type: "CANVAS".into(),
        origin_capsule_id: None,
        pos_x: 0.0,
        pos_y: 0.0,
        is_folded_origin: false,
        status: "ACTIVE".into(),
        created_at: String::new(),
        updated_at: String::new(),
        version: 1,
    };
    let punct_spans = attribute_markdown_to_spans(
        "用了两周。效果不错。焦虑少了，所以要学会慢下来，慢慢走。",
        &[cap_punct.clone(), cap_single.clone()],
    );
    let punct_ratio = compute_raw_retention_ratio(&punct_spans, &[cap_punct.clone()]);
    assert!(
        punct_ratio >= 0.9,
        "comma->period edit must preserve >=90% USER_RAW, got {}",
        punct_ratio
    );
    let single_hits: Vec<_> = punct_spans
        .iter()
        .filter(|s| s.source_capsule_id.as_deref() == Some("CP-ONE"))
        .collect();
    assert_eq!(single_hits.len(), 1);
    assert_eq!(single_hits[0].content, "慢");

    // 2. 4-gram Pass 2 over-rewrite guard (1.4) + LIGHT_SMOOTH 2-pass fallback
    let pass1_text = "之前做周计划都用纸笔卡片贴在显示器旁边，两周下来每天要做的事情都能顺利完成，晚上睡得也踏实很多。";
    let slight_edit = "之前做周计划都用纸笔卡片贴在显示器边上，两周下来每天要做的事情都能顺利完成，晚上睡得也踏实很多。";
    let total_rewrite = "现代效率管理的核心在于降低认知摩擦，通过物理视觉锚点替代数字化弹窗提醒，从而提升执行稳定性。";
    assert!(compute_4gram_overlap(pass1_text, slight_edit) >= 0.70);
    assert!(compute_4gram_overlap(pass1_text, total_rewrite) < 0.20);

    // 3. Outline dedupe, lexical similarity repair & section heading sanitization (2.1 + 2.3)
    let (tp_id, c1, c2, c3, ctx_outline) = {
        let conn = db.conn.lock().unwrap();
        let tp = create_topic(&conn, "大纲测试").unwrap();
        let c1 = create_capsule(&conn, &tp.topic_id, "纸笔计划贴在显示器边上很醒目", &["纸笔".into()], "CANVAS", None, Some((100.0, 100.0))).unwrap();
        let c2 = create_capsule(&conn, &tp.topic_id, "晚上睡觉前不会胡思乱想了", &["睡眠".into()], "CANVAS", None, Some((320.0, 100.0))).unwrap();
        let c3 = create_capsule(&conn, &tp.topic_id, "显示器边上的纸笔卡片一抬眼就能看到", &[], "CANVAS", None, Some((540.0, 100.0))).unwrap();
        create_manual_link(&conn, &tp.topic_id, &c1.capsule_id, &c2.capsule_id, Some("因此")).unwrap();
        create_manual_link(&conn, &tp.topic_id, &c2.capsule_id, &c3.capsule_id, Some("进一步")).unwrap();
        let ctx = build_topic_minimal_context(&conn, &tp.topic_id, true).unwrap();
        (tp.topic_id, c1, c2, c3, ctx)
    };
    let dup_outline = serde_json::json!({
        "title": "纸笔计划复盘",
        "thesis": "纸笔醒目且助眠",
        "sections": [
            { "heading": "显示器旁的纸笔卡片", "point": "纸笔卡片放在显示器边上最直观", "capsule_ids": [c1.capsule_id] },
            { "heading": "晚上睡眠的改善", "point": "不再反复焦虑", "capsule_ids": [c1.capsule_id, c2.capsule_id] }
        ]
    })
    .to_string();
    let repaired = parse_and_repair_outline(&dup_outline, &ctx_outline).unwrap();
    // c1 deduplicated from section 2; omitted c3 assigned to section 1 by lexical similarity!
    assert_eq!(repaired.sections[0].capsule_ids, vec![c1.capsule_id.clone(), c3.capsule_id.clone()]);
    assert_eq!(repaired.sections[1].capsule_ids, vec![c2.capsule_id.clone()]);

    let sanitized_sec = clean_section_markdown(
        "好的，以下是这一节的正文：\n# 错加的主标题\n## 模型自己改的标题\n\n真实的正文段落。",
        "大纲规定小标题",
    );
    assert_eq!(sanitized_sec, "## 大纲规定小标题\n\n真实的正文段落。");

    // 4. LIGHT_SMOOTH Pass 2 over-rewrite triggers pass2_fallback = true + preserves Pass 1
    {
        use std::sync::atomic::{AtomicUsize, Ordering};
        use std::sync::Arc;
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        use tokio::net::TcpListener;

        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        let hits = Arc::new(AtomicUsize::new(0));
        let hits_srv = Arc::clone(&hits);
        let p1 = pass1_text.to_string();
        let p2 = total_rewrite.to_string();

        tokio::spawn(async move {
            for _ in 0..2 {
                if let Ok((mut sock, _)) = listener.accept().await {
                    let mut buf = vec![0u8; 32768];
                    let _ = sock.read(&mut buf).await;
                    let n = hits_srv.fetch_add(1, Ordering::SeqCst);
                    let reply = if n == 0 { p1.clone() } else { p2.clone() };
                    let body = serde_json::json!({ "choices": [{ "message": { "content": reply } }] }).to_string();
                    let resp = format!("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}", body.len(), body);
                    let _ = sock.write_all(resp.as_bytes()).await;
                    let _ = sock.shutdown().await;
                }
            }
        });

        let out = run_article_synthesis_pipeline(
            &ctx_outline,
            "LIGHT_SMOOTH",
            &format!("http://127.0.0.1:{}", port),
            "mock-model",
            "sk-test",
            10,
        )
        .await
        .unwrap();
        assert_eq!(hits.load(Ordering::SeqCst), 2);
        assert!(out.pass2_fallback, "aggressive Pass 2 rewrite must be rejected by 4-gram guard");
        let combined: String = out.spans.iter().map(|s| s.content.as_str()).collect();
        assert!(combined.contains("显示器旁边"));
    }

    // 5. FORMAL_ARTICLE single-section failure fallback preserves Section 1 + falls back Section 2 locally
    {
        use std::sync::atomic::{AtomicUsize, Ordering};
        use std::sync::Arc;
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        use tokio::net::TcpListener;

        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        let hits = Arc::new(AtomicUsize::new(0));
        let hits_srv = Arc::clone(&hits);
        let c1_s = c1.clone();
        let c2_s = c2.clone();
        let c3_s = c3.clone();

        tokio::spawn(async move {
            // Call 0: Outline (2 sections)
            // Call 1: Section 1 OK
            // Call 2 & 3: Section 2 HTTP 500 + Retry HTTP 500 -> local fallback to c2 raw_content!
            // Call 4: Pass 2 HTTP 500 -> keeps Pass 1!
            for _ in 0..5 {
                if let Ok((mut sock, _)) = listener.accept().await {
                    let mut buf = vec![0u8; 32768];
                    let _ = sock.read(&mut buf).await;
                    let n = hits_srv.fetch_add(1, Ordering::SeqCst);
                    let resp = if n == 0 {
                        let outline = serde_json::json!({
                            "title": "纸笔计划体验",
                            "thesis": "醒目且助眠",
                            "sections": [
                                { "heading": "第一节卡片放置", "point": "醒目", "capsule_ids": [c1_s.capsule_id, c3_s.capsule_id] },
                                { "heading": "第二节睡眠改善", "point": "助眠", "capsule_ids": [c2_s.capsule_id] }
                            ]
                        })
                        .to_string();
                        let body = serde_json::json!({ "choices": [{ "message": { "content": outline } }] }).to_string();
                        format!("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}", body.len(), body)
                    } else if n == 1 {
                        let body = serde_json::json!({ "choices": [{ "message": { "content": format!("## 第一节卡片放置\n\n{}，{}。", c1_s.raw_content, c3_s.raw_content) } }] }).to_string();
                        format!("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}", body.len(), body)
                    } else {
                        "HTTP/1.1 500 Internal Server Error\r\nContent-Length: 5\r\nConnection: close\r\n\r\nerror".to_string()
                    };
                    let _ = sock.write_all(resp.as_bytes()).await;
                    let _ = sock.shutdown().await;
                }
            }
        });

        let out = run_article_synthesis_pipeline(
            &ctx_outline,
            "FORMAL_ARTICLE",
            &format!("http://127.0.0.1:{}", port),
            "mock-model",
            "sk-test",
            10,
        )
        .await
        .unwrap();
        let md: String = out.spans.iter().map(|s| s.content.as_str()).collect();
        assert!(md.contains("## 第一节卡片放置"));
        assert!(md.contains("## 第二节睡眠改善"));
        assert!(md.contains(&c2.raw_content), "failed section 2 must fall back to local capsule content");
    }

    // 6. HTTP 422 response_format compatibility fallback (2.7)
    {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        use tokio::net::TcpListener;

        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        tokio::spawn(async move {
            for _ in 0..2 {
                if let Ok((mut sock, _)) = listener.accept().await {
                    let mut buf = vec![0u8; 16384];
                    let nbytes = sock.read(&mut buf).await.unwrap_or(0);
                    let req_str = String::from_utf8_lossy(&buf[..nbytes]);
                    let resp = if req_str.contains("response_format") {
                        "HTTP/1.1 422 Unprocessable Entity\r\nContent-Length: 11\r\nConnection: close\r\n\r\nunsupported".to_string()
                    } else {
                        let body = serde_json::json!({ "choices": [{ "message": { "content": "{\"ok\":true}" } }] }).to_string();
                        format!("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}", body.len(), body)
                    };
                    let _ = sock.write_all(resp.as_bytes()).await;
                    let _ = sock.shutdown().await;
                }
            }
        });
        let req = ChatCompletionRequest {
            base_url: format!("http://127.0.0.1:{}", port),
            api_key: "sk-test".into(),
            model_name: "mock-model".into(),
            messages: vec![ChatMessage { role: "user".into(), content: "hi".into() }],
            temperature: 0.2,
            max_tokens: Some(32),
            timeout_sec: 10,
            json_mode: true,
        };
        let res = call_chat_completions(&req, "ERR-AR-004").await.unwrap();
        assert_eq!(res.content, "{\"ok\":true}");
    }

    // 7. Cache invalidation by pipeline_version, active model_name, and capsule tags (1.1)
    {
        let conn = db.conn.lock().unwrap();
        let caps: Vec<Capsule> = list_capsules(&conn).unwrap().into_iter().filter(|c| c.topic_id == tp_id).collect();
        let links = list_topic_links(&conn, &tp_id).unwrap();
        let fp1 = compute_graph_fingerprint(&caps, &links);
        let spans = vec![TextSpan {
            span_id: "SP-CACHE-1".into(),
            seq_no: 1,
            content: "缓存成文".into(),
            origin_type: "AI_BRIDGE".into(),
            source_capsule_id: None,
        }];
        save_article_doc(&conn, &tp_id, "LIGHT_SMOOTH", &fp1, &spans, false, None).unwrap();
        assert!(find_style_cache(&conn, &tp_id, &fp1, "LIGHT_SMOOTH").unwrap().is_some());

        // Switching active LLM profile invalidates cache lookup & list_style_caches
        let mem_secrets = MemorySecretStore::new();
        set_active_llm_profile(&conn, &mem_secrets, "preset-glm").unwrap();
        assert!(find_style_cache(&conn, &tp_id, &fp1, "LIGHT_SMOOTH").unwrap().is_none());
        assert!(list_style_caches(&conn).unwrap().is_empty());

        // Switch back -> hits again, unless pipeline_version is legacy v1
        set_active_llm_profile(&conn, &mem_secrets, "preset-deepseek").unwrap();
        assert!(find_style_cache(&conn, &tp_id, &fp1, "LIGHT_SMOOTH").unwrap().is_some());
        conn.execute(
            "UPDATE style_cache_entries SET pipeline_version = 'v1' WHERE topic_id = ?1",
            params![tp_id],
        )
        .unwrap();
        assert!(find_style_cache(&conn, &tp_id, &fp1, "LIGHT_SMOOTH").unwrap().is_none());
        assert_eq!(ARTICLE_PIPELINE_VERSION, "v4");

        // Changing a participating capsule's tags changes graph fingerprint
        let mut caps_tagged = caps.clone();
        caps_tagged[0].tag_ids.push("TG-NEW".into());
        let fp2 = compute_graph_fingerprint(&caps_tagged, &links);
        assert_ne!(fp1, fp2);
    }

    // 8. Physical delete on expired trash purge (2.14)
    {
        let conn = db.conn.lock().unwrap();
        let tp_del = create_topic(&conn, "物理删除测试").unwrap();
        let cap_del = create_capsule(&conn, &tp_del.topic_id, "隐私内容必须彻底删除", &[], "CANVAS", None, None).unwrap();
        let tr = soft_delete_topic(&conn, &tp_del.topic_id).unwrap();
        conn.execute(
            "UPDATE trash_items SET expire_at = '2020-01-01 00:00:00' WHERE trash_id = ?1",
            params![tr.trash_id],
        )
        .unwrap();
        let purged = purge_expired_trash(&conn).unwrap();
        assert_eq!(purged, 1);
        let tp_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM topics WHERE topic_id = ?1", params![tp_del.topic_id], |r| r.get(0))
            .unwrap();
        let cp_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM capsules WHERE capsule_id = ?1", params![cap_del.capsule_id], |r| r.get(0))
            .unwrap();
        assert_eq!(tp_count, 0);
        assert_eq!(cp_count, 0);
    }

    // 9. Security hardening: URL spoofing, vault corrupt-file no-wipe, export filename length cap (2.15–2.18)
    assert_eq!(validate_base_url("http://localhost.evil.com/v1").unwrap_err().code, "ERR-ST-001");
    assert_eq!(validate_base_url("http://127.0.0.1.evil.com/v1").unwrap_err().code, "ERR-ST-001");
    assert!(validate_base_url("http://localhost:8080/v1").is_ok());

    let vault_dir = dir.path().join("vault_test");
    let vault = LocalVaultSecretStore::new(vault_dir.clone());
    vault.set_secret("acc-a", "sk-secret-a").unwrap();
    fs::write(vault_dir.join(".vault.enc"), b"corrupted-vault-bytes-1234567890").unwrap();
    assert_eq!(vault.set_secret("acc-b", "sk-secret-b").unwrap_err().code, "ERR-ST-007");
    assert_eq!(vault.delete_secret("acc-a").unwrap_err().code, "ERR-ST-007");

    let long_name = sanitize_export_filename(&"很长的中文标题".repeat(25));
    assert!(long_name.ends_with(".md"));
    assert!(long_name.chars().count() <= 83);

    // 10. UndoMoveCapsule preserves AI_SUGGESTED vs CONFIRMED link status (7.2)
    {
        let conn = db.conn.lock().unwrap();
        let tp_u = create_topic(&conn, "撤销状态保持测试").unwrap();
        let ca = create_capsule(&conn, &tp_u.topic_id, "卡片A内容", &[], "CANVAS", None, Some((100.0, 100.0))).unwrap();
        let cb = create_capsule(&conn, &tp_u.topic_id, "卡片B内容", &[], "CANVAS", None, Some((300.0, 100.0))).unwrap();
        let cc = create_capsule(&conn, &tp_u.topic_id, "卡片C内容", &[], "CANVAS", None, Some((500.0, 100.0))).unwrap();
        let confirmed_lk = create_manual_link(&conn, &tp_u.topic_id, &ca.capsule_id, &cb.capsule_id, Some("因此")).unwrap();
        let (suggested_links, _) = apply_ai_suggested_links(
            &conn,
            &tp_u.topic_id,
            &[SuggestedLinkInput {
                source_capsule_id: cb.capsule_id.clone(),
                target_capsule_id: cc.capsule_id.clone(),
                relation_label: "但是".into(),
            }],
        )
        .unwrap();
        let suggested_lk = suggested_links[0].clone();
        assert_eq!(suggested_lk.confirm_status, "AI_SUGGESTED");

        let moved = move_capsule(&conn, &cb.capsule_id, INBOX_TOPIC_ID, None, None).unwrap();
        assert_eq!(moved.disconnected_links.len(), 2);

        execute_undo(
            &conn,
            UndoAction::UndoMoveCapsule {
                capsule_id: cb.capsule_id.clone(),
                orig_topic_id: moved.orig_topic_id,
                orig_x: moved.orig_x,
                orig_y: moved.orig_y,
                disconnected_link_ids: moved.disconnected_link_ids,
                disconnected_links: moved.disconnected_links,
                dismissed_gap_ids: moved.dismissed_gap_ids,
            },
        )
        .unwrap();

        let restored = list_topic_links(&conn, &tp_u.topic_id).unwrap();
        let r_conf = restored.iter().find(|l| l.link_id == confirmed_lk.link_id).unwrap();
        let r_sugg = restored.iter().find(|l| l.link_id == suggested_lk.link_id).unwrap();
        assert_eq!(r_conf.confirm_status, "CONFIRMED");
        assert_eq!(r_sugg.confirm_status, "AI_SUGGESTED");
    }
}
