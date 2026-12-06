import { invoke } from '@tauri-apps/api/core';
import type {
  AppErrorPayload,
  AppPref,
  ArticleDoc,
  ArticleVersion,
  BootstrapPayload,
  Capsule,
  GapMark,
  InterviewSession,
  LayoutUndoSnap,
  Link,
  LLMProfile,
  RelWord,
  SplitDraftItem,
  SplitPreview,
  StyleTier,
  Tag,
  Topic,
  TrashItem,
  UndoAction,
} from '../types/domain';

type InvokeFn = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;

let customInvoker: InvokeFn | null = null;

/** Allow Vitest tests to inject a deterministic IPC mock without touching production paths. */
export function setIpcInvokerForTest(fn: InvokeFn | null): void {
  customInvoker = fn;
}

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function parseAppError(err: unknown): AppErrorPayload {
  if (err && typeof err === 'object' && 'code' in err && 'message' in err) {
    return err as AppErrorPayload;
  }
  if (typeof err === 'string') {
    try {
      const parsed = JSON.parse(err);
      if (parsed && typeof parsed.code === 'string') return parsed as AppErrorPayload;
    } catch {
      // ignore
    }
    return { code: 'ERR-ST-012', message: err };
  }
  if (err instanceof Error) {
    return { code: 'ERR-ST-012', message: err.message };
  }
  return { code: 'ERR-ST-012', message: '操作失败，请重试' };
}

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (customInvoker) {
    return customInvoker<T>(cmd, args);
  }
  return invoke<T>(cmd, args);
}

export const ipc = {
  // F001 Foundation & Settings
  bootstrapApp: () => call<BootstrapPayload>('bootstrap_app'),
  saveLlmProfile: (input: {
    profile_id?: string | null;
    preset_key?: string | null;
    provider_name: string;
    base_url: string;
    model_name: string;
    api_key?: string | null;
    activate: boolean;
  }) => call<LLMProfile>('save_llm_profile', { input }),
  activateLlmProfile: (profileId: string) =>
    call<LLMProfile[]>('activate_llm_profile', { profileId }),
  clearLlmProfileKey: (profileId: string) =>
    call<LLMProfile>('clear_llm_profile_key', { profileId }),
  deleteLlmProfile: (profileId: string) =>
    call<LLMProfile[]>('delete_llm_profile', { profileId }),
  restoreDefaultLlmPresets: () => call<LLMProfile[]>('restore_default_llm_presets'),
  testLlmProfile: (input: {
    profile_id: string;
    override_base_url?: string | null;
    override_model_name?: string | null;
    override_api_key?: string | null;
  }) =>
    call<{
      profile: LLMProfile;
      result: {
        conn_status: string;
        status_code: number | null;
        latency_ms: number;
        error_code: string | null;
        message: string;
      };
    }>('test_llm_profile', { input }),
  addRelWord: (label: string) => call<RelWord[]>('add_rel_word', { label }),
  deleteRelWord: (wordId: string) => call<RelWord[]>('delete_rel_word', { wordId }),
  reorderRelWords: (orderedIds: string[]) => call<RelWord[]>('reorder_rel_words', { orderedIds }),
  resetDefaultRelWords: () => call<RelWord[]>('reset_default_rel_words'),
  deleteTag: (tagId: string) => call<Tag[]>('delete_tag', { tagId }),
  updateAppPref: (input: {
    theme_mode?: 'light' | 'dark';
    sound_enabled?: boolean;
    trash_retention_days?: number;
    api_timeout_sec?: number;
    auto_fit_canvas?: boolean;
    auto_expand_article?: boolean;
    onboarding_completed?: boolean;
  }) => call<AppPref>('update_app_pref', { input }),
  openDataDir: () => call<void>('open_data_dir'),

  // F002 Workspace, Capture, Trash, Undo
  createTopic: (title: string) => call<Topic>('create_topic', { title }),
  renameTopic: (topicId: string, title: string, expectedVersion?: number) =>
    call<Topic>('rename_topic', { topicId, title, expectedVersion: expectedVersion ?? null }),
  reorderTopics: (orderedTopicIds: string[]) =>
    call<Topic[]>('reorder_topics', { orderedTopicIds }),
  archiveTopic: (topicId: string) => call<Topic>('archive_topic', { topicId }),
  restoreArchivedTopic: (topicId: string) => call<Topic>('restore_archived_topic', { topicId }),
  softDeleteTopic: (topicId: string) => call<TrashItem>('soft_delete_topic', { topicId }),
  createCapsule: (input: {
    topic_id: string;
    raw_content: string;
    tag_names: string[];
    source_type: string;
    pos_x?: number | null;
    pos_y?: number | null;
    from_quick_capture?: boolean;
  }) => call<{ capsule: Capsule; tags: Tag[] }>('create_capsule', { input }),
  updateCapsule: (input: {
    capsule_id: string;
    raw_content?: string | null;
    tag_names?: string[] | null;
    pos_x?: number | null;
    pos_y?: number | null;
    expected_version?: number | null;
  }) => call<{ capsule: Capsule; tags: Tag[] }>('update_capsule', { input }),
  moveCapsule: (input: {
    capsule_id: string;
    to_topic_id: string;
    target_x?: number | null;
    target_y?: number | null;
    expected_version?: number | null;
  }) =>
    call<{
      capsule: Capsule;
      disconnected_link_ids: string[];
      disconnected_links?: Array<{ link_id: string; prev_status: string }>;
      dismissed_gap_ids: string[];
      completed_interview_ids: string[];
      orig_topic_id: string;
      orig_x: number;
      orig_y: number;
    }>('move_capsule', { input }),
  copyCapsule: (
    capsuleId: string,
    targetTopicId: string,
    targetX?: number | null,
    targetY?: number | null
  ) =>
    call<Capsule>('copy_capsule', {
      capsuleId,
      targetTopicId,
      targetX: targetX ?? null,
      targetY: targetY ?? null,
    }),
  createTopicFromCapsules: (title: string, capsuleIds: string[]) =>
    call<{ topic: Topic; moved: unknown[] }>('create_topic_from_capsules', { title, capsuleIds }),
  softDeleteCapsule: (capsuleId: string) =>
    call<{
      trash_item: TrashItem;
      disconnected_link_ids: string[];
      disconnected_links?: Array<{ link_id: string; prev_status: string }>;
    }>('soft_delete_capsule', {
      capsuleId,
    }),
  restoreTrashItem: (trashId: string) =>
    call<{ entity_type: string; entity_id: string; fell_back_to_inbox: boolean }>(
      'restore_trash_item',
      { trashId }
    ),
  purgeTrashItem: (trashId: string) => call<void>('purge_trash_item', { trashId }),
  emptyTrash: () => call<number>('empty_trash'),
  runUndoAction: (action: UndoAction) => call<string>('run_undo_action', { action }),
  hideQuickCaptureWindow: () => call<void>('hide_quick_capture_window'),

  // F003 & F004 Canvas & AI Link
  createManualLink: (
    topicId: string,
    sourceCapsuleId: string,
    targetCapsuleId: string,
    relationLabel?: string | null
  ) =>
    call<Link>('create_manual_link', {
      topicId,
      sourceCapsuleId,
      targetCapsuleId,
      relationLabel: relationLabel ?? null,
    }),
  updateLinkLabel: (linkId: string, relationLabel: string, isCustomWord: boolean) =>
    call<Link>('update_link_label', { linkId, relationLabel, isCustomWord }),
  reverseLinkDirection: (linkId: string) => call<Link>('reverse_link_direction', { linkId }),
  disconnectLink: (linkId: string) => call<Link>('disconnect_link', { linkId }),
  clearAllTopicLinks: (topicId: string) =>
    call<Array<{ link_id: string; prev_status: string }>>('clear_all_topic_links', { topicId }),
  confirmLink: (linkId: string) => call<Link>('confirm_link', { linkId }),
  confirmAllTopicLinks: (topicId: string) =>
    call<string[]>('confirm_all_topic_links', { topicId }),
  revertAiLayout: (topicId: string) => call<LayoutUndoSnap | null>('revert_ai_layout', { topicId }),
  runAiLink: (topicId: string) =>
    call<{
      added_links: Link[];
      snap: LayoutUndoSnap | null;
      tamper_detected: boolean;
      no_suggestions: boolean;
    }>('run_ai_link', { topicId }),

  // F005 & F006 Article, Refine, Versions, Export
  generateArticle: (
    topicId: string,
    styleTier: StyleTier,
    confirmSuggestedFirst: boolean,
    forceRegenerate: boolean
  ) =>
    call<{
      doc: ArticleDoc;
      from_cache: boolean;
      used_concat_fallback: boolean;
      pass2_fallback?: boolean;
      created_version: ArticleVersion | null;
    }>('generate_article', { topicId, styleTier, confirmSuggestedFirst, forceRegenerate }),
  switchArticleStyle: (topicId: string, styleTier: StyleTier) =>
    call<{
      doc: ArticleDoc;
      from_cache: boolean;
      used_concat_fallback: boolean;
      pass2_fallback?: boolean;
      created_version: ArticleVersion | null;
    }>('switch_article_style', { topicId, styleTier }),
  refineArticleSpan: (topicId: string, spanId: string, instruction: string) =>
    call<ArticleDoc>('refine_article_span', { topicId, spanId, instruction }),
  refineArticleRange: (
    topicId: string,
    startChar: number,
    endChar: number,
    instruction: string
  ) =>
    call<{
      doc: ArticleDoc;
      new_span_id: string;
      new_start_char: number;
      new_end_char: number;
    }>('refine_article_range', { topicId, startChar, endChar, instruction }),
  restoreRawSpan: (topicId: string, spanId: string) =>
    call<ArticleDoc>('restore_raw_span', { topicId, spanId }),
  deleteBridgeSpan: (topicId: string, spanId: string) =>
    call<ArticleDoc>('delete_bridge_span', { topicId, spanId }),
  updateSpanInline: (
    topicId: string,
    spanId: string,
    newContent: string,
    expectedVersion?: number
  ) =>
    call<ArticleDoc>('update_span_inline', {
      topicId,
      spanId,
      newContent,
      expectedVersion: expectedVersion ?? null,
    }),
  updateArticleFromSource: (topicId: string, newMarkdown: string, expectedVersion?: number) =>
    call<ArticleDoc>('update_article_from_source', {
      topicId,
      newMarkdown,
      expectedVersion: expectedVersion ?? null,
    }),
  updateArticleUiPrefs: (
    topicId: string,
    viewMode?: 'PREVIEW' | 'SOURCE',
    highlightEnabled?: boolean
  ) =>
    call<ArticleDoc | null>('update_article_ui_prefs', {
      topicId,
      viewMode: viewMode ?? null,
      highlightEnabled: highlightEnabled ?? null,
    }),
  restoreArticleVersion: (topicId: string, versionId: string) =>
    call<{ doc: ArticleDoc; guard_version: ArticleVersion | null }>('restore_article_version', {
      topicId,
      versionId,
    }),
  clearArticleVersions: (topicId: string) =>
    call<number>('clear_article_versions', { topicId }),
  prepareCleanMarkdown: (topicId: string, rawMarkdown: string) =>
    call<string>('prepare_clean_markdown', { topicId, rawMarkdown }),
  exportArticleMarkdown: (topicId: string, rawMarkdown: string, directPath?: string | null) =>
    call<{ cancelled: boolean; saved_path: string | null }>('export_article_markdown', {
      topicId,
      rawMarkdown,
      directPath: directPath ?? null,
    }),

  // F007 Interviewer & Long Capsule Split
  findCanvasGaps: (topicId: string) => call<GapMark[]>('find_canvas_gaps', { topicId }),
  dismissGapMark: (gapId: string) => call<void>('dismiss_gap_mark', { gapId }),
  startInterview: (topicId: string, targetCapsuleId: string, gapId?: string | null) =>
    call<InterviewSession>('start_interview', {
      topicId,
      targetCapsuleId,
      gapId: gapId ?? null,
    }),
  answerInterview: (interviewId: string, answerText: string) =>
    call<{
      session: InterviewSession;
      new_capsule: Capsule;
      added_links: Link[];
      resolved_gap_id: string | null;
      auto_completed: boolean;
    }>('answer_interview', { interviewId, answerText }),
  skipInterviewQuestion: (interviewId: string) =>
    call<InterviewSession>('skip_interview_question', { interviewId }),
  closeInterview: (interviewId: string) => call<InterviewSession>('close_interview', { interviewId }),
  previewCapsuleSplit: (capsuleId: string) =>
    call<SplitPreview>('preview_capsule_split', { capsuleId }),
  confirmCapsuleSplit: (parentCapsuleId: string, drafts: SplitDraftItem[]) =>
    call<{
      parent: Capsule;
      children: Capsule[];
      disconnected_parent_link_ids: string[];
    }>('confirm_capsule_split', { parentCapsuleId, drafts }),
};
