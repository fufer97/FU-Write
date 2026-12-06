use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Topic {
    pub topic_id: String,
    pub title: String,
    pub is_inbox: bool,
    pub status: String, // SYSTEM_PINNED | ACTIVE | ARCHIVED | TRASHED | PURGED
    pub sort_order: i64,
    pub archived_at: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    pub version: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Tag {
    pub tag_id: String,
    pub name: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Capsule {
    pub capsule_id: String,
    pub topic_id: String,
    pub raw_content: String,
    pub char_count: i64,
    pub tag_ids: Vec<String>,
    pub source_type: String, // MENUBAR | CANVAS | COPY | SPLIT | INTERVIEW
    pub origin_capsule_id: Option<String>,
    pub pos_x: f64,
    pub pos_y: f64,
    pub is_folded_origin: bool,
    pub status: String, // ACTIVE | TRASHED | PURGED
    pub created_at: String,
    pub updated_at: String,
    pub version: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct TrashItem {
    pub trash_id: String,
    pub entity_type: String, // TOPIC | CAPSULE
    pub entity_id: String,
    pub summary: String,
    pub origin_topic_id: Option<String>,
    pub deleted_at: String,
    pub expire_at: String,
    pub days_remaining: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Link {
    pub link_id: String,
    pub topic_id: String,
    pub source_capsule_id: String,
    pub target_capsule_id: String,
    pub relation_label: String,
    pub is_custom_word: bool,
    pub origin_type: String,    // MANUAL | AI_LINK | INTERVIEW_FILL
    pub confirm_status: String, // CONFIRMED | AI_SUGGESTED | DISCONNECTED
    pub ai_batch_id: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct GapMark {
    pub gap_id: String,
    pub topic_id: String,
    pub anchor_type: String, // BETWEEN_CAPSULES | ON_CAPSULE
    pub anchor_capsule_ids: Vec<String>,
    pub gap_summary: String,
    pub status: String, // OPEN | RESOLVED | DISMISSED
    pub ai_batch_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct InterviewTurn {
    pub turn_id: String,
    pub round_no: i64,
    pub question_text: String,
    pub answer_text: Option<String>,
    pub generated_capsule_id: Option<String>,
    pub turn_status: String, // ASKING | ANSWERED | SKIPPED
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct InterviewSession {
    pub interview_id: String,
    pub topic_id: String,
    pub gap_id: Option<String>,
    pub target_capsule_id: String,
    pub status: String, // ACTIVE | COMPLETED
    pub round_count: i64,
    pub turns: Vec<InterviewTurn>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct SplitDraftItem {
    pub id: String,
    pub suggested_text: String,
    pub suggested_tags: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct SplitPreview {
    pub preview_id: String,
    pub parent_capsule_id: String,
    pub draft_items: Vec<SplitDraftItem>,
    pub status: String, // PREVIEWING | CONFIRMED | CANCELLED
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Position {
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct LayoutUndoSnap {
    pub snap_id: String,
    pub topic_id: String,
    pub before_positions: HashMap<String, Position>,
    pub added_link_ids: Vec<String>,
    pub replaced_link_ids: Vec<String>,
    pub added_gap_ids: Vec<String>,
    pub is_reverted: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct TextSpan {
    pub span_id: String,
    pub seq_no: i64,
    pub content: String,
    pub origin_type: String, // USER_RAW | USER_EDITED | AI_BRIDGE
    pub source_capsule_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct StyleCacheEntry {
    pub cache_id: String,
    pub topic_id: String,
    pub graph_fingerprint: String,
    pub style_tier: String, // CONCAT_ONLY | LIGHT_SMOOTH | FORMAL_ARTICLE
    pub spans: Vec<TextSpan>,
    pub plain_markdown: String,
    pub user_origin_ratio: f64,
    pub is_user_refined: bool,
    pub hit_count: i64,
    pub cached_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ArticleVersion {
    pub version_id: String,
    pub topic_id: String,
    pub trigger_reason: String, // GRAPH_REGEN | OVERWRITE_REFINED | PRE_RESTORE_GUARD
    pub style_tier: String,
    pub graph_fingerprint: String,
    pub spans: Vec<TextSpan>,
    pub plain_markdown: String,
    pub summary_excerpt: String,
    pub user_origin_ratio: f64,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ArticleDoc {
    pub doc_id: String,
    pub topic_id: String,
    pub doc_status: String,   // EMPTY | GENERATING | READY | REFINING | READ_ONLY
    pub active_style: String, // CONCAT_ONLY | LIGHT_SMOOTH | FORMAL_ARTICLE
    pub view_mode: String,    // PREVIEW | SOURCE
    pub highlight_enabled: bool,
    pub graph_fingerprint: String,
    pub is_user_refined: bool,
    pub spans: Vec<TextSpan>,
    pub plain_markdown: String,
    pub user_origin_ratio: f64,
    pub version: i64,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct LLMProfile {
    pub profile_id: String,
    pub preset_key: Option<String>, // deepseek | mimo | glm | null (custom)
    pub provider_name: String,
    pub base_url: String,
    pub model_name: String,
    pub keychain_ref: String,
    pub api_key_masked: String,
    pub conn_status: String, // UNCONFIGURED | CONFIGURED_UNTESTED | CONNECTED | AUTH_FAILED | UNREACHABLE
    pub is_active: bool,
    pub sort_order: i64,
    pub last_tested_at: Option<String>,
    pub last_latency_ms: Option<i64>,
    pub version: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct RelWord {
    pub word_id: String,
    pub label: String,
    pub sort_order: i64,
    pub is_builtin: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct AppPref {
    pub pref_id: String,
    pub theme_mode: String, // light | dark
    pub sound_enabled: bool,
    pub trash_retention_days: i64,
    pub api_timeout_sec: i64,
    pub auto_fit_canvas: bool,
    pub auto_expand_article: bool,
    pub onboarding_completed: bool,
    pub data_dir_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct LocalAuditLog {
    pub log_id: String,
    pub module_code: String, // WK | CV | AR | ST
    pub action: String,
    pub entity_id: Option<String>,
    pub status_code: Option<i64>,
    pub latency_ms: Option<i64>,
    pub summary: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BootstrapPayload {
    pub topics: Vec<Topic>,
    pub tags: Vec<Tag>,
    pub capsules: Vec<Capsule>,
    pub links: Vec<Link>,
    pub gap_marks: Vec<GapMark>,
    pub interviews: Vec<InterviewSession>,
    pub article_docs: Vec<ArticleDoc>,
    pub style_caches: Vec<StyleCacheEntry>,
    pub article_versions: Vec<ArticleVersion>,
    pub trash_items: Vec<TrashItem>,
    pub llm_profiles: Vec<LLMProfile>,
    pub rel_words: Vec<RelWord>,
    pub app_pref: AppPref,
    pub layout_snaps: Vec<LayoutUndoSnap>,
    pub auto_purged_count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UndoEntry {
    pub undo_id: String,
    pub action_type: String,
    pub label: String,
    pub payload_json: String,
    pub created_at: String,
}
