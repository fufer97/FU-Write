export type ThemeMode = 'light' | 'dark';

export type TopicStatus = 'SYSTEM_PINNED' | 'ACTIVE' | 'ARCHIVED' | 'TRASHED' | 'PURGED';
export type CapsuleSourceType = 'MENUBAR' | 'CANVAS' | 'COPY' | 'SPLIT' | 'INTERVIEW';
export type CapsuleStatus = 'ACTIVE' | 'TRASHED' | 'PURGED';

export interface Topic {
  topic_id: string;
  title: string;
  is_inbox: boolean;
  status: TopicStatus;
  sort_order: number;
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
  capsule_id: string;
  topic_id: string;
  raw_content: string;
  char_count: number;
  tag_ids: string[];
  source_type: CapsuleSourceType;
  origin_capsule_id: string | null;
  pos_x: number;
  pos_y: number;
  is_folded_origin: boolean;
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

export type LinkOriginType = 'MANUAL' | 'AI_LINK' | 'INTERVIEW_FILL';
export type LinkConfirmStatus = 'CONFIRMED' | 'AI_SUGGESTED' | 'DISCONNECTED';

export interface Link {
  link_id: string;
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
  interview_id: string;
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
  replaced_link_ids: string[];
  added_gap_ids: string[];
  is_reverted: boolean;
}

export type ArticleStatus = 'EMPTY' | 'GENERATING' | 'READY' | 'REFINING' | 'READ_ONLY';
export type StyleTier = 'CONCAT_ONLY' | 'LIGHT_SMOOTH' | 'FORMAL_ARTICLE';
export type ViewMode = 'PREVIEW' | 'SOURCE';
export type SpanOriginType = 'USER_RAW' | 'USER_EDITED' | 'AI_BRIDGE';
export type RefineActionType = 'CUSTOM' | 'RESTORE_RAW' | 'DELETE_BRIDGE';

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
  user_origin_ratio: number;
  is_user_refined: boolean;
  hit_count: number;
  cached_at: string;
}

export interface ArticleVersion {
  version_id: string;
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
  user_origin_ratio: number;
  version: number;
  updated_at: string;
}

export type ConnStatus =
  | 'UNCONFIGURED'
  | 'CONFIGURED_UNTESTED'
  | 'CONNECTED'
  | 'AUTH_FAILED'
  | 'UNREACHABLE';

export interface LLMProfile {
  profile_id: string;
  preset_key: string | null;
  provider_name: string;
  base_url: string;
  model_name: string;
  keychain_ref: string;
  api_key_masked: string;
  conn_status: ConnStatus;
  is_active: boolean;
  sort_order: number;
  last_tested_at: string | null;
  last_latency_ms: number | null;
  version: number;
}

export interface RelWord {
  word_id: string;
  label: string;
  sort_order: number;
  is_builtin: boolean;
}

export interface AppPref {
  pref_id: string;
  theme_mode: ThemeMode;
  sound_enabled: boolean;
  trash_retention_days: number;
  api_timeout_sec: number;
  auto_fit_canvas: boolean;
  auto_expand_article: boolean;
  onboarding_completed: boolean;
  data_dir_path: string;
}

export interface BootstrapPayload {
  topics: Topic[];
  tags: Tag[];
  capsules: Capsule[];
  links: Link[];
  gap_marks: GapMark[];
  interviews: InterviewSession[];
  article_docs: ArticleDoc[];
  style_caches: StyleCacheEntry[];
  article_versions: ArticleVersion[];
  trash_items: TrashItem[];
  llm_profiles: LLMProfile[];
  rel_words: RelWord[];
  app_pref: AppPref;
  layout_snaps: LayoutUndoSnap[];
  auto_purged_count: number;
}

export interface AppErrorPayload {
  code: string;
  message: string;
  detail?: string;
}

export interface ToastMessage {
  id: string;
  text: string;
  tone?: 'neutral' | 'success' | 'danger';
  actionLabel?: string;
  onAction?: () => void;
}

export interface PendingAITask {
  label: string;
  run: () => Promise<void>;
}

export type UndoAction =
  | {
      kind: 'UndoMoveCapsule';
      capsule_id: string;
      orig_topic_id: string;
      orig_x: number;
      orig_y: number;
      disconnected_link_ids: string[];
      disconnected_links?: Array<{ link_id: string; prev_status: string }>;
      dismissed_gap_ids: string[];
    }
  | {
      kind: 'UndoUpdateCapsulePos';
      capsule_id: string;
      orig_x: number;
      orig_y: number;
    }
  | {
      kind: 'UndoCreateCapsule';
      capsule_id: string;
    }
  | {
      kind: 'UndoTrashItem';
      trash_id: string;
      disconnected_link_ids: string[];
      disconnected_links?: Array<{ link_id: string; prev_status: string }>;
    }
  | {
      kind: 'UndoArchiveTopic';
      topic_id: string;
      was_archived: boolean;
    }
  | {
      kind: 'UndoCreateLink';
      link_id: string;
    }
  | {
      kind: 'UndoDisconnectLink';
      link_id: string;
      prev_status: string;
    }
  | {
      kind: 'UndoUpdateLink';
      prev_link: Link;
    }
  | {
      kind: 'UndoClearAllLinks';
      items: Array<{ link_id: string; prev_status: string }>;
    }
  | {
      kind: 'UndoSplitCapsule';
      parent_capsule_id: string;
      child_capsule_ids: string[];
      disconnected_parent_link_ids: string[];
    }
  | {
      kind: 'UndoArticleSpans';
      topic_id: string;
      style_tier: StyleTier;
      graph_fingerprint: string;
      prev_spans: TextSpan[];
      prev_is_user_refined: boolean;
    };
