use crate::ai::article_ai::{
    run_article_synthesis_pipeline, run_sandwich_refine, splice_spans_by_char_range,
};
use crate::ai::context::build_topic_minimal_context;
use crate::commands::resolve_active_byok;
use crate::error::{AppError, AppResult};
use crate::export::{purify_markdown, sanitize_export_filename, write_markdown_file};
use crate::models::{ArticleDoc, ArticleVersion};
use crate::storage::article;
use crate::storage::audit::write_audit_log;
use crate::storage::graph::compute_graph_fingerprint;
use crate::storage::id_gen::now_iso;
use crate::storage::link::{confirm_all_topic_links, list_topic_links};
use crate::storage::settings::update_llm_conn_status;
use crate::storage::workspace::{get_capsule, get_topic, list_capsules, INBOX_TOPIC_ID};
use crate::AppState;
use serde::Serialize;
use std::path::PathBuf;
use tauri::State;

#[derive(Serialize)]
pub struct GenerateArticleOutput {
    pub doc: ArticleDoc,
    pub from_cache: bool,
    pub used_concat_fallback: bool,
    pub pass2_fallback: bool,
    pub created_version: Option<ArticleVersion>,
}

fn validate_style_tier(style_tier: &str) -> AppResult<()> {
    match style_tier {
        "CONCAT_ONLY" | "LIGHT_SMOOTH" | "FORMAL_ARTICLE" => Ok(()),
        _ => Err(AppError::new(
            "ERR-AR-007",
            format!("不支持的成文档位：{}", style_tier),
        )),
    }
}

/// F005: Generate article (or force regenerate from canvas top bar) + 3-tier local cache + anti-drift calibration.
#[tauri::command]
pub async fn generate_article(
    state: State<'_, AppState>,
    topic_id: String,
    style_tier: String,
    confirm_suggested_first: bool,
    force_regenerate: bool,
) -> AppResult<GenerateArticleOutput> {
    validate_style_tier(&style_tier)?;
    if topic_id == INBOX_TOPIC_ID {
        return Err(AppError::new("ERR-CV-012", "自由暂存区不支持生成文章"));
    }

    // Optional branch: confirm all pending AI dashed links first
    if confirm_suggested_first {
        let conn = state.db.conn.lock().unwrap();
        let _ = confirm_all_topic_links(&conn, &topic_id)?;
    }

    // Compute participating context & fingerprint
    let (ctx, fingerprint) = {
        let conn = state.db.conn.lock().unwrap();
        let topic = get_topic(&conn, &topic_id)?;
        if topic.status == "ARCHIVED" {
            return Err(AppError::new("ERR-AR-002", "已归档主题只读，不可新生成文章"));
        }
        let ctx = build_topic_minimal_context(&conn, &topic_id, true)?;
        if ctx.capsules.is_empty() {
            return Err(AppError::new(
                "ERR-AR-001",
                "请先添加灵感并确认至少 1 条实线关系后再生成文章",
            ));
        }
        let all_caps: Vec<_> = list_capsules(&conn)?
            .into_iter()
            .filter(|c| c.topic_id == topic_id && c.status == "ACTIVE")
            .collect();
        let all_links = list_topic_links(&conn, &topic_id)?;
        let fp = compute_graph_fingerprint(&all_caps, &all_links);

        // If not force_regenerate, check local StyleCacheEntry first (0 API cost, 0 AV snapshot!)
        if !force_regenerate {
            if let Some(cache) = article::find_style_cache(&conn, &topic_id, &fp, &style_tier)? {
                article::bump_style_cache_hit(&conn, &cache.cache_id)?;
                let (doc, _) = article::save_article_doc(
                    &conn,
                    &topic_id,
                    &style_tier,
                    &fp,
                    &cache.spans,
                    cache.is_user_refined,
                    None,
                )?;
                write_audit_log(
                    &conn,
                    "AR",
                    "STYLE_SWITCHED",
                    Some(&topic_id),
                    None,
                    Some(0),
                    &format!("命中本地缓存秒切档位 {}", style_tier),
                )?;
                return Ok(GenerateArticleOutput {
                    doc,
                    from_cache: true,
                    used_concat_fallback: false,
                    pass2_fallback: false,
                    created_version: None,
                });
            }
        }
        (ctx, fp)
    };

    // Resolve BYOK & acquire topic lock
    let (profile, api_key, timeout_sec) = {
        let conn = state.db.conn.lock().unwrap();
        resolve_active_byok(
            &conn,
            state.secrets.as_ref(),
            &state.db.data_dir_str(),
            "ERR-AR-003",
        )?
    };
    let _lock = state.ai_lock.try_acquire(&topic_id, "ERR-AR-005")?;

    // Call synthesis pipeline (real errors propagate cleanly, old doc untouched!)
    let synth = match run_article_synthesis_pipeline(
        &ctx,
        &style_tier,
        &profile.base_url,
        &profile.model_name,
        &api_key,
        timeout_sec,
    )
    .await
    {
        Ok(out) => out,
        Err(err) => {
            if err.code == "ERR-ST-003" {
                let conn = state.db.conn.lock().unwrap();
                let _ = update_llm_conn_status(&conn, &profile.profile_id, "AUTH_FAILED", &now_iso(), None);
            }
            return Err(err);
        }
    };

    let conn = state.db.conn.lock().unwrap();
    let _ = update_llm_conn_status(
        &conn,
        &profile.profile_id,
        "CONNECTED",
        &now_iso(),
        Some(synth.latency_ms),
    );

    // Save snapshot before overwriting existing draft when regenerating or graph changed
    let should_snapshot = if force_regenerate {
        Some("GRAPH_REGEN")
    } else if let Some(old) = article::get_article_doc(&conn, &topic_id)? {
        if old.graph_fingerprint != fingerprint && !old.plain_markdown.trim().is_empty() {
            Some("GRAPH_REGEN")
        } else {
            None
        }
    } else {
        None
    };

    let (doc, created_version) = article::save_article_doc(
        &conn,
        &topic_id,
        &style_tier,
        &fingerprint,
        &synth.spans,
        false,
        should_snapshot,
    )?;

    write_audit_log(
        &conn,
        "AR",
        "DOC_GENERATED",
        Some(&topic_id),
        Some(200),
        Some(synth.latency_ms),
        &format!(
            "成文完成 (tier={}, fallback={}, pass2_fallback={}, origin_ratio={}%)",
            style_tier, synth.used_concat_fallback, synth.pass2_fallback, doc.user_origin_ratio
        ),
    )?;

    Ok(GenerateArticleOutput {
        doc,
        from_cache: false,
        used_concat_fallback: synth.used_concat_fallback,
        pass2_fallback: synth.pass2_fallback,
        created_version,
    })
}

/// F005: Switch style tier (0 API if cached; allowed even on ARCHIVED topics when hitting local cache!).
#[tauri::command]
pub async fn switch_article_style(
    state: State<'_, AppState>,
    topic_id: String,
    style_tier: String,
) -> AppResult<GenerateArticleOutput> {
    validate_style_tier(&style_tier)?;
    // Check local cache first using either existing doc fingerprint (for archived/cached view) or live graph fingerprint
    {
        let conn = state.db.conn.lock().unwrap();
        let topic = get_topic(&conn, &topic_id)?;
        let current_doc = article::get_article_doc(&conn, &topic_id)?;
        let fp = if topic.status == "ARCHIVED" {
            current_doc
                .as_ref()
                .map(|d| d.graph_fingerprint.clone())
                .unwrap_or_default()
        } else {
            let all_caps: Vec<_> = list_capsules(&conn)?
                .into_iter()
                .filter(|c| c.topic_id == topic_id && c.status == "ACTIVE")
                .collect();
            let all_links = list_topic_links(&conn, &topic_id)?;
            let live_fp = compute_graph_fingerprint(&all_caps, &all_links);
            if !live_fp.is_empty() {
                live_fp
            } else {
                current_doc
                    .as_ref()
                    .map(|d| d.graph_fingerprint.clone())
                    .unwrap_or_default()
            }
        };

        if let Some(cache) = article::find_style_cache(&conn, &topic_id, &fp, &style_tier)? {
            article::bump_style_cache_hit(&conn, &cache.cache_id)?;
            let (doc, _) = article::save_article_doc(
                &conn,
                &topic_id,
                &style_tier,
                &fp,
                &cache.spans,
                cache.is_user_refined,
                None,
            )?;
            write_audit_log(
                &conn,
                "AR",
                "STYLE_SWITCHED",
                Some(&topic_id),
                None,
                Some(0),
                &format!("命中缓存切换档位 {}", style_tier),
            )?;
            return Ok(GenerateArticleOutput {
                doc,
                from_cache: true,
                used_concat_fallback: false,
                pass2_fallback: false,
                created_version: None,
            });
        }

        if topic.status == "ARCHIVED" {
            return Err(AppError::new("ERR-AR-002", "已归档主题只读，该档位未缓存不可新生成"));
        }
    }

    // Cache miss on active topic -> delegate to generate_article
    generate_article(state, topic_id, style_tier, false, false).await
}

#[derive(Serialize)]
pub struct RefineRangeOutput {
    pub doc: ArticleDoc,
    pub new_span_id: String,
    pub new_start_char: usize,
    pub new_end_char: usize,
}

/// F006: Natural-language single-span refinement using Sandwich Boundary Protocol (with no-change retry).
#[tauri::command]
pub async fn refine_article_span(
    state: State<'_, AppState>,
    topic_id: String,
    span_id: String,
    instruction: String,
) -> AppResult<ArticleDoc> {
    let trimmed_inst = instruction.trim();
    if trimmed_inst.is_empty() {
        return Err(AppError::new("ERR-AR-007", "请输入微调要求"));
    }

    let (doc, span_idx, prev_ctx, target_text, next_ctx, profile, api_key, timeout_sec) = {
        let conn = state.db.conn.lock().unwrap();
        let topic = get_topic(&conn, &topic_id)?;
        if topic.status == "ARCHIVED" {
            return Err(AppError::new("ERR-AR-002", "已归档主题只读，不可微调"));
        }
        let doc = article::get_article_doc(&conn, &topic_id)?
            .ok_or_else(|| AppError::new("ERR-AR-007", "当前主题尚未生成文章"))?;
        let idx = doc
            .spans
            .iter()
            .position(|s| s.span_id == span_id)
            .ok_or_else(|| AppError::new("ERR-AR-007", "未找到目标句段"))?;

        let prev_ctx: String = doc.spans[..idx].iter().map(|s| s.content.as_str()).collect();
        let target_text = doc.spans[idx].content.clone();
        let next_ctx: String = doc.spans[idx + 1..]
            .iter()
            .map(|s| s.content.as_str())
            .collect();

        let (profile, api_key, timeout_sec) = resolve_active_byok(
            &conn,
            state.secrets.as_ref(),
            &state.db.data_dir_str(),
            "ERR-AR-003",
        )?;
        (doc, idx, prev_ctx, target_text, next_ctx, profile, api_key, timeout_sec)
    };

    let _lock = state.ai_lock.try_acquire(&topic_id, "ERR-AR-005")?;

    let (cleaned, latency_ms) = match run_sandwich_refine(
        &profile.base_url,
        &api_key,
        &profile.model_name,
        timeout_sec,
        &prev_ctx,
        &target_text,
        &next_ctx,
        trimmed_inst,
    )
    .await
    {
        Ok(o) => o,
        Err(err) => {
            if err.code == "ERR-ST-003" {
                let conn = state.db.conn.lock().unwrap();
                let _ = update_llm_conn_status(&conn, &profile.profile_id, "AUTH_FAILED", &now_iso(), None);
            }
            return Err(err);
        }
    };

    let conn = state.db.conn.lock().unwrap();
    let _ = update_llm_conn_status(
        &conn,
        &profile.profile_id,
        "CONNECTED",
        &now_iso(),
        Some(latency_ms),
    );

    // Concurrency guard (Audit 7.2): reject overwrite if user edited Source View while AI was running
    let latest_doc = article::get_article_doc(&conn, &topic_id)?
        .ok_or_else(|| AppError::new("ERR-AR-010", "微调期间文章状态已变化，请刷新后重试"))?;
    if latest_doc.version != doc.version {
        return Err(AppError::new(
            "ERR-AR-010",
            "微调期间文章已被修改，已保留你的最新编辑，请重试",
        ));
    }

    let mut next_spans = doc.spans.clone();
    next_spans[span_idx].content = cleaned;
    // Mark AI-refined text as AI_BRIDGE while preserving source_capsule_id for 0-latency "用回原词" (F006)
    next_spans[span_idx].origin_type = "AI_BRIDGE".to_string();

    let (updated, _) = article::save_article_doc(
        &conn,
        &topic_id,
        &doc.active_style,
        &doc.graph_fingerprint,
        &next_spans,
        true,
        None,
    )?;
    article::record_refine_op(&conn, &topic_id, &span_id, "CUSTOM", Some(trimmed_inst), true)?;
    Ok(updated)
}

/// F006+: Arbitrary drag-selected Unicode char range refinement across spans/paragraphs (with no-change retry).
#[tauri::command]
pub async fn refine_article_range(
    state: State<'_, AppState>,
    topic_id: String,
    start_char: usize,
    end_char: usize,
    instruction: String,
) -> AppResult<RefineRangeOutput> {
    let trimmed_inst = instruction.trim();
    if trimmed_inst.is_empty() {
        return Err(AppError::new("ERR-AR-007", "请输入微调要求"));
    }

    let (doc, prev_ctx, target_text, next_ctx, profile, api_key, timeout_sec) = {
        let conn = state.db.conn.lock().unwrap();
        let topic = get_topic(&conn, &topic_id)?;
        if topic.status == "ARCHIVED" {
            return Err(AppError::new("ERR-AR-002", "已归档主题只读，不可微调"));
        }
        let doc = article::get_article_doc(&conn, &topic_id)?
            .ok_or_else(|| AppError::new("ERR-AR-007", "当前主题尚未生成文章"))?;
        let full_chars: Vec<char> = doc
            .spans
            .iter()
            .flat_map(|s| s.content.chars())
            .collect();
        if start_char >= end_char || end_char > full_chars.len() {
            return Err(AppError::new("ERR-AR-007", "选区范围无效，请重新划选"));
        }
        let prev_ctx: String = full_chars[..start_char].iter().collect();
        let target_text: String = full_chars[start_char..end_char].iter().collect();
        let next_ctx: String = full_chars[end_char..].iter().collect();

        if target_text.trim().is_empty() {
            return Err(AppError::new("ERR-AR-007", "选区内容为空，请重新划选"));
        }

        let (profile, api_key, timeout_sec) = resolve_active_byok(
            &conn,
            state.secrets.as_ref(),
            &state.db.data_dir_str(),
            "ERR-AR-003",
        )?;
        (doc, prev_ctx, target_text, next_ctx, profile, api_key, timeout_sec)
    };

    let _lock = state.ai_lock.try_acquire(&topic_id, "ERR-AR-005")?;

    let (cleaned, latency_ms) = match run_sandwich_refine(
        &profile.base_url,
        &api_key,
        &profile.model_name,
        timeout_sec,
        &prev_ctx,
        &target_text,
        &next_ctx,
        trimmed_inst,
    )
    .await
    {
        Ok(o) => o,
        Err(err) => {
            if err.code == "ERR-ST-003" {
                let conn = state.db.conn.lock().unwrap();
                let _ = update_llm_conn_status(&conn, &profile.profile_id, "AUTH_FAILED", &now_iso(), None);
            }
            return Err(err);
        }
    };

    let (next_spans, new_span_id, new_start_char, new_end_char) =
        splice_spans_by_char_range(&doc.spans, start_char, end_char, &cleaned)?;

    let conn = state.db.conn.lock().unwrap();
    let _ = update_llm_conn_status(
        &conn,
        &profile.profile_id,
        "CONNECTED",
        &now_iso(),
        Some(latency_ms),
    );

    // Concurrency guard (Audit 7.2): reject overwrite if user edited Source View while AI was running
    let latest_doc = article::get_article_doc(&conn, &topic_id)?
        .ok_or_else(|| AppError::new("ERR-AR-010", "微调期间文章状态已变化，请刷新后重试"))?;
    if latest_doc.version != doc.version {
        return Err(AppError::new(
            "ERR-AR-010",
            "微调期间文章已被修改，已保留你的最新编辑，请重试",
        ));
    }

    let (updated, _) = article::save_article_doc(
        &conn,
        &topic_id,
        &doc.active_style,
        &doc.graph_fingerprint,
        &next_spans,
        true,
        None,
    )?;
    article::record_refine_op(
        &conn,
        &topic_id,
        &new_span_id,
        "CUSTOM",
        Some(trimmed_inst),
        true,
    )?;

    Ok(RefineRangeOutput {
        doc: updated,
        new_span_id,
        new_start_char,
        new_end_char,
    })
}

/// F006: Zero-latency pure-local "用回原词" (ERR-AR-006 on pure AI bridge).
#[tauri::command]
pub fn restore_raw_span(
    state: State<'_, AppState>,
    topic_id: String,
    span_id: String,
) -> AppResult<ArticleDoc> {
    let conn = state.db.conn.lock().unwrap();
    let topic = get_topic(&conn, &topic_id)?;
    if topic.status == "ARCHIVED" {
        return Err(AppError::new("ERR-AR-002", "已归档主题只读"));
    }
    let doc = article::get_article_doc(&conn, &topic_id)?
        .ok_or_else(|| AppError::new("ERR-AR-007", "当前主题尚未生成文章"))?;
    let idx = doc
        .spans
        .iter()
        .position(|s| s.span_id == span_id)
        .ok_or_else(|| AppError::new("ERR-AR-007", "未找到目标句段"))?;

    let Some(cid) = doc.spans[idx].source_capsule_id.clone() else {
        return Err(AppError::new("ERR-AR-006", "纯 AI 衔接句无对应源胶囊，可选择删除或改写"));
    };
    let cap = get_capsule(&conn, &cid)?;
    let mut next_spans = doc.spans.clone();
    next_spans[idx].content = cap.raw_content;
    next_spans[idx].origin_type = "USER_RAW".to_string();

    let (updated, _) = article::save_article_doc(
        &conn,
        &topic_id,
        &doc.active_style,
        &doc.graph_fingerprint,
        &next_spans,
        true,
        None,
    )?;
    article::record_refine_op(&conn, &topic_id, &span_id, "RESTORE_RAW", None, false)?;
    Ok(updated)
}

/// F006: Zero-latency pure-local "删除过渡句".
#[tauri::command]
pub fn delete_bridge_span(
    state: State<'_, AppState>,
    topic_id: String,
    span_id: String,
) -> AppResult<ArticleDoc> {
    let conn = state.db.conn.lock().unwrap();
    let topic = get_topic(&conn, &topic_id)?;
    if topic.status == "ARCHIVED" {
        return Err(AppError::new("ERR-AR-002", "已归档主题只读"));
    }
    let doc = article::get_article_doc(&conn, &topic_id)?
        .ok_or_else(|| AppError::new("ERR-AR-007", "当前主题尚未生成文章"))?;
    let mut next_spans = doc.spans.clone();
    let orig_len = next_spans.len();
    next_spans.retain(|s| s.span_id != span_id);
    if next_spans.len() == orig_len {
        return Err(AppError::new("ERR-AR-007", "未找到目标过渡句"));
    }
    for (i, s) in next_spans.iter_mut().enumerate() {
        s.seq_no = i as i64 + 1;
    }

    let (updated, _) = article::save_article_doc(
        &conn,
        &topic_id,
        &doc.active_style,
        &doc.graph_fingerprint,
        &next_spans,
        true,
        None,
    )?;
    article::record_refine_op(&conn, &topic_id, &span_id, "DELETE_BRIDGE", None, false)?;
    Ok(updated)
}

#[tauri::command]
pub fn update_span_inline(
    state: State<'_, AppState>,
    topic_id: String,
    span_id: String,
    new_content: String,
    expected_version: Option<i64>,
) -> AppResult<ArticleDoc> {
    let conn = state.db.conn.lock().unwrap();
    article::update_span_inline(&conn, &topic_id, &span_id, &new_content, expected_version)
}

#[tauri::command]
pub fn update_article_from_source(
    state: State<'_, AppState>,
    topic_id: String,
    new_markdown: String,
    expected_version: Option<i64>,
) -> AppResult<ArticleDoc> {
    let conn = state.db.conn.lock().unwrap();
    article::update_article_from_source(&conn, &topic_id, &new_markdown, expected_version)
}

#[tauri::command]
pub fn update_article_ui_prefs(
    state: State<'_, AppState>,
    topic_id: String,
    view_mode: Option<String>,
    highlight_enabled: Option<bool>,
) -> AppResult<Option<ArticleDoc>> {
    let conn = state.db.conn.lock().unwrap();
    article::update_article_ui_prefs(&conn, &topic_id, view_mode.as_deref(), highlight_enabled)
}

#[derive(Serialize)]
pub struct RestoreVersionOutput {
    pub doc: ArticleDoc,
    pub guard_version: Option<ArticleVersion>,
}

#[tauri::command]
pub fn restore_article_version(
    state: State<'_, AppState>,
    topic_id: String,
    version_id: String,
) -> AppResult<RestoreVersionOutput> {
    let conn = state.db.conn.lock().unwrap();
    let (doc, guard_version) = article::restore_article_version(&conn, &topic_id, &version_id)?;
    Ok(RestoreVersionOutput { doc, guard_version })
}

#[tauri::command]
pub fn clear_article_versions(
    state: State<'_, AppState>,
    topic_id: String,
) -> AppResult<usize> {
    let conn = state.db.conn.lock().unwrap();
    article::clear_article_versions(&conn, &topic_id)
}

/// F006: Purify Markdown for clipboard copy (with assertion & audit).
#[tauri::command]
pub fn prepare_clean_markdown(
    state: State<'_, AppState>,
    topic_id: String,
    raw_markdown: String,
) -> AppResult<String> {
    let clean = purify_markdown(&raw_markdown)?;
    let conn = state.db.conn.lock().unwrap();
    write_audit_log(&conn, "AR", "DOC_COPIED", Some(&topic_id), None, None, "复制纯净 Markdown")?;
    Ok(clean)
}

#[derive(Serialize)]
pub struct ExportMarkdownOutput {
    pub cancelled: bool,
    pub saved_path: Option<String>,
}

/// F006: Native macOS save dialog + purified WYSIWYG `.md` export (ERR-AR-008 preserves editor state).
#[tauri::command]
pub async fn export_article_markdown(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    topic_id: String,
    raw_markdown: String,
    direct_path: Option<String>,
) -> AppResult<ExportMarkdownOutput> {
    // Run purification assertion BEFORE opening dialog or writing disk
    let clean = purify_markdown(&raw_markdown)?;

    let target_path: Option<PathBuf> = if let Some(p) = direct_path {
        let pb = PathBuf::from(&p);
        let is_md = pb
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.eq_ignore_ascii_case("md"))
            .unwrap_or(false);
        if !pb.is_absolute() || !is_md {
            return Err(AppError::new(
                "ERR-AR-008",
                "导出路径必须为绝对路径且以 .md 结尾",
            ));
        }
        Some(pb)
    } else {
        let default_name = {
            let conn = state.db.conn.lock().unwrap();
            let topic = get_topic(&conn, &topic_id)?;
            sanitize_export_filename(&topic.title)
        };
        use tauri_plugin_dialog::DialogExt;
        let (tx, rx) = tokio::sync::oneshot::channel();
        app.dialog()
            .file()
            .set_file_name(&default_name)
            .add_filter("Markdown", &["md"])
            .save_file(move |file_path| {
                let _ = tx.send(file_path.and_then(|fp| fp.into_path().ok()));
            });
        rx.await.unwrap_or(None)
    };

    let Some(path) = target_path else {
        return Ok(ExportMarkdownOutput {
            cancelled: true,
            saved_path: None,
        });
    };

    write_markdown_file(&path, &clean)?;

    let path_str = path.to_string_lossy().to_string();
    let conn = state.db.conn.lock().unwrap();
    write_audit_log(
        &conn,
        "AR",
        "DOC_EXPORTED",
        Some(&topic_id),
        None,
        None,
        "原生导出纯净 .md 文件",
    )?;

    Ok(ExportMarkdownOutput {
        cancelled: false,
        saved_path: Some(path_str),
    })
}
