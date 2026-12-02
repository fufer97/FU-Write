// SSOT Domain Types aligned strictly with 4-需求文档 字段清单 (01~04)

export type ThemeMode = 'light' | 'dark';

// ---- Module 01: 捕获与工作区 ----
export type TopicStatus = 'SYSTEM_PINNED' | 'ACTIVE' | 'ARCHIVED' | 'TRASHED' | 'PURGED';
export type CapsuleSourceType = 'MENUBAR' | 'CANVAS' | 'COPY' | 'SPLIT' | 'INTERVIEW';
export type CapsuleStatus = 'ACTIVE' | 'TRASHED' | 'PURGED';

export interface Topic {
  topic_id: string; // TP-INBOX or TP-YYYYMMDD-NNNN (never exposed in UI)
  title: string;
  is_inbox: boolean;
  status: TopicStatus;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  version: number;
}

export interface Tag {
  tag_id: string;
  name: string;
  created_at: string;
}

export interface Capsule {
  capsule_id: string; // CP-YYYYMMDD-NNNN (never exposed in UI)
  topic_id: string;
  raw_content: string; // DOC-01: never overwritten by AI
  char_count: number;
  tag_ids: string[];
  source_type: CapsuleSourceType;
  origin_capsule_id: string | null;
  pos_x: number;
  pos_y: number;
  status: CapsuleStatus;
  created_at: string;
  updated_at: string;
  version: number;
}

export interface TrashItem {
  trash_id: string;
  entity_type: 'TOPIC' | 'CAPSULE';
  entity_id: string;
  summary: string;
  origin_topic_id: string | null;
  deleted_at: string;
  expire_at: string;
  days_remaining: number;
}

// ---- Module 02: 极简逻辑画布 ----
export type LinkOriginType = 'MANUAL' | 'AI_LINK' | 'INTERVIEW_FILL';
export type LinkConfirmStatus = 'CONFIRMED' | 'AI_SUGGESTED' | 'DISCONNECTED';

export interface Link {
  link_id: string; // LK-YYYYMMDD-NNNN
  topic_id: string;
  source_capsule_id: string;
  target_capsule_id: string;
  relation_label: string;
  is_custom_word: boolean;
  origin_type: LinkOriginType;
  confirm_status: LinkConfirmStatus;
  ai_batch_id: string | null;
  created_at: string;
  updated_at: string;
}

export type GapAnchorType = 'BETWEEN_CAPSULES' | 'ON_CAPSULE';
export type GapStatus = 'OPEN' | 'RESOLVED' | 'DISMISSED';

export interface GapMark {
  gap_id: string;
  topic_id: string;
  anchor_type: GapAnchorType;
  anchor_capsule_ids: string[];
  gap_summary: string;
  status: GapStatus;
  ai_batch_id: string | null;
}

export interface InterviewTurn {
  turn_id: string;
  round_no: number;
  question_text: string;
  answer_text: string | null;
  generated_capsule_id: string | null;
  turn_status: 'ASKING' | 'ANSWERED' | 'SKIPPED';
}

export interface InterviewSession {
  interview_id: string; // IV-YYYYMMDD-NNNN
  topic_id: string;
  gap_id: string | null;
  target_capsule_id: string;
  status: 'ACTIVE' | 'COMPLETED';
  round_count: number;
  turns: InterviewTurn[];
}

export interface SplitDraftItem {
  id: string;
  suggested_text: string;
  suggested_tags: string[];
}

export interface SplitPreview {
  preview_id: string;
  parent_capsule_id: string;
  draft_items: SplitDraftItem[];
  status: 'PREVIEWING' | 'CONFIRMED' | 'CANCELLED';
}

export interface LayoutUndoSnap {
  snap_id: string;
  topic_id: string;
  before_positions: Record<string, { x: number; y: number }>;
  added_link_ids: string[];
  added_gap_ids: string[];
  is_reverted: boolean;
}

// ---- Module 03: 成文工作台 ----
export type ArticleStatus = 'EMPTY' | 'GENERATING' | 'READY' | 'REFINING' | 'READ_ONLY';
export type StyleTier = 'CONCAT_ONLY' | 'LIGHT_SMOOTH' | 'FORMAL_ARTICLE';
export type ViewMode = 'PREVIEW' | 'SOURCE';
export type SpanOriginType = 'USER_RAW' | 'USER_EDITED' | 'AI_BRIDGE';
export type RefineActionType = 'LESS_FORMAL' | 'NO_ELEVATE' | 'REPHRASE' | 'RESTORE_RAW' | 'DELETE_BRIDGE';

export interface TextSpan {
  span_id: string;
  seq_no: number;
  content: string;
  origin_type: SpanOriginType;
  source_capsule_id: string | null;
}

export interface StyleCacheEntry {
  cache_id: string;
  topic_id: string;
  graph_fingerprint: string;
  style_tier: StyleTier;
  spans: TextSpan[];
  plain_markdown: string;
  is_user_refined: boolean;
  hit_count: number;
  cached_at: string;
}

export interface ArticleVersion {
  version_id: string; // AV-YYYYMMDD-NNNN
  topic_id: string;
  trigger_reason: 'GRAPH_REGEN' | 'OVERWRITE_REFINED' | 'PRE_RESTORE_GUARD';
  style_tier: StyleTier;
  graph_fingerprint: string;
  spans: TextSpan[];
  plain_markdown: string;
  summary_excerpt: string;
  user_origin_ratio: number;
  created_at: string;
}

export interface ArticleDoc {
  doc_id: string;
  topic_id: string;
  doc_status: ArticleStatus;
  active_style: StyleTier;
  view_mode: ViewMode;
  highlight_enabled: boolean;
  graph_fingerprint: string;
  is_user_refined: boolean;
  spans: TextSpan[];
  plain_markdown: string;
  updated_at: string;
}

// ---- Module 04: 轻量设置与本地底座 ----
export type ConnStatus =
  | 'UNCONFIGURED'
  | 'CONFIGURED_UNTESTED'
  | 'CONNECTED'
  | 'AUTH_FAILED'
  | 'UNREACHABLE';

export interface LLMConfig {
  config_id: 'default';
  provider_name: string;
  base_url: string;
  model_name: string;
  keychain_ref: string;
  api_key_masked: string;
  /** Only held transiently in memory for optional real BYOK testing in Web prototype */
  runtime_api_key?: string;
  conn_status: ConnStatus;
  last_tested_at: string | null;
  last_latency_ms: number | null;
}

export interface RelWord {
  word_id: string; // RW-SYS-01..06 or RW-YYYYMMDD-NNNN
  label: string;
  sort_order: number;
  is_builtin: boolean;
}

export interface AppPref {
  pref_id: 'default';
  sound_enabled: boolean;
  trash_retention_days: number;
  api_timeout_sec: number;
  data_dir_path: string;
}

// Prototype-only preset stages (controlled strictly from top simulated macOS bar)
export type DemoPreset = 'stage_capture' | 'stage_canvas' | 'stage_article' | 'cold_unconfigured';

export interface ToastMessage {
  id: string;
  text: string;
  tone?: 'neutral' | 'success' | 'danger';
  actionLabel?: string;
  onAction?: () => void;
}
