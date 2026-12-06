import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import { ipc, isTauriRuntime, parseAppError } from '../lib/ipc';
import type {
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
  PendingAITask,
  RelWord,
  SplitDraftItem,
  SplitPreview,
  StyleCacheEntry,
  StyleTier,
  Tag,
  ThemeMode,
  ToastMessage,
  Topic,
  TrashItem,
  UndoAction,
} from '../types/domain';
import { playSound } from '../utils/sound';

export const INBOX_TOPIC_ID = 'TP-INBOX';

const DEFAULT_PREF: AppPref = {
  pref_id: 'default',
  theme_mode: 'light',
  sound_enabled: true,
  trash_retention_days: 30,
  api_timeout_sec: 30,
  auto_fit_canvas: true,
  auto_expand_article: false,
  onboarding_completed: false,
  data_dir_path: '~/Library/Application Support/FuWrite',
};

export interface FuWriteState {
  loaded: boolean;
  topics: Topic[];
  tags: Tag[];
  capsules: Capsule[];
  links: Link[];
  gapMarks: GapMark[];
  interviews: InterviewSession[];
  articleDocs: ArticleDoc[];
  styleCaches: StyleCacheEntry[];
  articleVersions: ArticleVersion[];
  trashItems: TrashItem[];
  llmProfiles: LLMProfile[];
  relWords: RelWord[];
  appPref: AppPref;
  layoutSnaps: LayoutUndoSnap[];
  activeTopicId: string;
  toasts: ToastMessage[];
  pendingAiTask: PendingAITask | null;
  byokOverlayOpen: boolean;
  aiBusyTopicId: string | null;
  aiBusyKind: 'link' | 'gap' | 'interview' | 'split' | 'article' | 'refine' | null;
  splitPreview: SplitPreview | null;
  recentlyAddedLinkIds: string[];
  recentlySolidifiedLinkId: string | null;
  flashingDupLinkId: string | null;
}

export function useFuWriteStore() {
  const [state, setState] = useState<FuWriteState>({
    loaded: false,
    topics: [],
    tags: [],
    capsules: [],
    links: [],
    gapMarks: [],
    interviews: [],
    articleDocs: [],
    styleCaches: [],
    articleVersions: [],
    trashItems: [],
    llmProfiles: [],
    relWords: [],
    appPref: DEFAULT_PREF,
    layoutSnaps: [],
    activeTopicId: INBOX_TOPIC_ID, // PSD-007: Cold start ALWAYS lands on TP-INBOX
    toasts: [],
    pendingAiTask: null,
    byokOverlayOpen: false,
    aiBusyTopicId: null,
    aiBusyKind: null,
    splitPreview: null,
    recentlyAddedLinkIds: [],
    recentlySolidifiedLinkId: null,
    flashingDupLinkId: null,
  });

  const undoStackRef = useRef<UndoAction[]>([]);
  const pendingAiTaskRef = useRef<PendingAITask | null>(null);
  const soundEnabledRef = useRef<boolean>(true);
  const reloadSeqRef = useRef<number>(0);
  const aiBusyReqIdRef = useRef<number>(0);
  soundEnabledRef.current = state.appPref.sound_enabled;

  const beginAiBusy = useCallback(
    (topicId: string | null, kind: FuWriteState['aiBusyKind']) => {
      const reqId = ++aiBusyReqIdRef.current;
      setState((prev) => ({ ...prev, aiBusyTopicId: topicId, aiBusyKind: kind }));
      return reqId;
    },
    []
  );

  const endAiBusy = useCallback((reqId: number) => {
    if (aiBusyReqIdRef.current === reqId) {
      setState((prev) => ({ ...prev, aiBusyTopicId: null, aiBusyKind: null }));
    }
  }, []);

  const pushToast = useCallback(
    (
      text: string,
      opts?: { tone?: 'neutral' | 'success' | 'danger'; actionLabel?: string; onAction?: () => void }
    ) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setState((prev) => ({
        ...prev,
        toasts: [...prev.toasts.slice(-2), { id, text, ...opts }],
      }));
      window.setTimeout(() => {
        setState((prev) => ({ ...prev, toasts: prev.toasts.filter((t) => t.id !== id) }));
      }, opts?.actionLabel ? 5200 : 3000);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setState((prev) => ({ ...prev, toasts: prev.toasts.filter((t) => t.id !== id) }));
  }, []);

  const applyBootstrap = useCallback((payload: BootstrapPayload, keepActiveTopic = false) => {
    document.documentElement.setAttribute('data-theme', payload.app_pref.theme_mode);
    setState((prev) => {
      const exists = payload.topics.some((t) => t.topic_id === prev.activeTopicId);
      const nextActive = keepActiveTopic && exists ? prev.activeTopicId : INBOX_TOPIC_ID;
      return {
        ...prev,
        loaded: true,
        topics: payload.topics,
        tags: payload.tags,
        capsules: payload.capsules,
        links: payload.links,
        gapMarks: payload.gap_marks,
        interviews: payload.interviews,
        articleDocs: payload.article_docs,
        styleCaches: payload.style_caches,
        articleVersions: payload.article_versions,
        trashItems: payload.trash_items,
        llmProfiles: payload.llm_profiles,
        relWords: payload.rel_words,
        appPref: payload.app_pref,
        layoutSnaps: payload.layout_snaps,
        activeTopicId: nextActive,
      };
    });
  }, []);

  const reloadAll = useCallback(
    async (keepActiveTopic = true) => {
      const seq = ++reloadSeqRef.current;
      const payload = await ipc.bootstrapApp();
      if (seq === reloadSeqRef.current) {
        applyBootstrap(payload, keepActiveTopic);
      }
      return payload;
    },
    [applyBootstrap]
  );

  // Initial cold-start load (always lands on TP-INBOX)
  useEffect(() => {
    let mounted = true;
    const seq = ++reloadSeqRef.current;
    ipc
      .bootstrapApp()
      .then((payload) => {
        if (!mounted || seq !== reloadSeqRef.current) return;
        applyBootstrap(payload, false);
      })
      .catch((e) => {
        if (!mounted) return;
        const err = parseAppError(e);
        pushToast(err.message, { tone: 'danger' });
        setState((prev) => ({ ...prev, loaded: true }));
      });
    return () => {
      mounted = false;
    };
  }, [applyBootstrap, pushToast]);

  // Listen for quick-capture & preference broadcasts from Rust / other windows
  useEffect(() => {
    if (!isTauriRuntime()) return;
    const unsubs: Array<() => void> = [];
    listen('fuwrite://capsule-captured', () => {
      reloadAll(true).then(() => {
        playSound('slap', soundEnabledRef.current);
        pushToast('灵感已保存', { tone: 'success' });
      });
    }).then((u) => unsubs.push(u));
    listen<AppPref>('fuwrite://pref-changed', (ev) => {
      document.documentElement.setAttribute('data-theme', ev.payload.theme_mode);
      setState((prev) => ({ ...prev, appPref: ev.payload }));
    }).then((u) => unsubs.push(u));
    return () => {
      unsubs.forEach((u) => u());
    };
  }, [pushToast, reloadAll]);

  // ---- Undo Stack (max 50 steps) ----
  const pushUndo = useCallback((action: UndoAction) => {
    undoStackRef.current = [...undoStackRef.current.slice(-49), action];
  }, []);

  const undoLast = useCallback(async () => {
    const last = undoStackRef.current.pop();
    if (!last) return;
    try {
      const msg = await ipc.runUndoAction(last);
      await reloadAll(true);
      playSound('tick', soundEnabledRef.current);
      pushToast(msg);
    } catch (e) {
      undoStackRef.current.push(last);
      pushToast(parseAppError(e).message, { tone: 'danger' });
    }
  }, [pushToast, reloadAll]);

  // ---- Single-slot PendingAITask & In-place 3-line Overlay (F001 AC-F001-004) ----
  const openByokOverlay = useCallback((task?: PendingAITask) => {
    pendingAiTaskRef.current = task ?? null;
    setState((prev) => ({
      ...prev,
      byokOverlayOpen: true,
      pendingAiTask: task ?? null,
    }));
  }, []);

  const closeByokOverlay = useCallback(() => {
    // Strictly clears PendingAITask slot on close (AC-F001-004)
    pendingAiTaskRef.current = null;
    setState((prev) => ({
      ...prev,
      byokOverlayOpen: false,
      pendingAiTask: null,
    }));
  }, []);

  const resumePendingAiTask = useCallback(async () => {
    const taskToRun = pendingAiTaskRef.current;
    pendingAiTaskRef.current = null;
    setState((prev) => ({ ...prev, byokOverlayOpen: false, pendingAiTask: null }));
    if (taskToRun) {
      await taskToRun.run();
    }
  }, []);

  const handleAiError = useCallback(
    (errRaw: unknown, retryTask?: PendingAITask) => {
      const err = parseAppError(errRaw);
      if (err.code === 'ERR-CV-001' || err.code === 'ERR-AR-003') {
        openByokOverlay(retryTask);
        return;
      }
      if (err.code === 'ERR-ST-003') {
        pushToast(err.message, {
          tone: 'danger',
          actionLabel: '去修复',
          onAction: () => openByokOverlay(retryTask),
        });
        reloadAll(true);
        return;
      }
      playSound('shake', soundEnabledRef.current);
      pushToast(err.message, { tone: 'danger' });
    },
    [openByokOverlay, pushToast, reloadAll]
  );

  // ---- F001 Settings & Preferences ----
  const setThemeMode = useCallback(
    async (mode: ThemeMode) => {
      document.documentElement.setAttribute('data-theme', mode);
      setState((prev) => ({ ...prev, appPref: { ...prev.appPref, theme_mode: mode } }));
      try {
        const pref = await ipc.updateAppPref({ theme_mode: mode });
        setState((prev) => ({ ...prev, appPref: pref }));
        playSound('tick', soundEnabledRef.current);
      } catch (e) {
        pushToast(parseAppError(e).message, { tone: 'danger' });
      }
    },
    [pushToast]
  );

  const toggleTheme = useCallback(() => {
    const next: ThemeMode = state.appPref.theme_mode === 'light' ? 'dark' : 'light';
    void setThemeMode(next);
  }, [setThemeMode, state.appPref.theme_mode]);

  const updatePref = useCallback(
    async (patch: {
      theme_mode?: ThemeMode;
      sound_enabled?: boolean;
      trash_retention_days?: number;
      api_timeout_sec?: number;
      auto_fit_canvas?: boolean;
      auto_expand_article?: boolean;
      onboarding_completed?: boolean;
    }) => {
      try {
        const pref = await ipc.updateAppPref(patch);
        document.documentElement.setAttribute('data-theme', pref.theme_mode);
        setState((prev) => ({ ...prev, appPref: pref }));
      } catch (e) {
        pushToast(parseAppError(e).message, { tone: 'danger' });
      }
    },
    [pushToast]
  );

  const deleteTag = useCallback(
    async (tagId: string) => {
      try {
        const tags = await ipc.deleteTag(tagId);
        setState((prev) => ({
          ...prev,
          tags,
          capsules: prev.capsules.map((c) =>
            c.tag_ids.includes(tagId)
              ? { ...c, tag_ids: c.tag_ids.filter((id) => id !== tagId) }
              : c
          ),
        }));
        pushToast('已删除标签（卡片已保留）');
      } catch (e) {
        pushToast(parseAppError(e).message, { tone: 'danger' });
      }
    },
    [pushToast]
  );

  const saveLlmProfile = useCallback(
    async (input: {
      profile_id?: string | null;
      preset_key?: string | null;
      provider_name: string;
      base_url: string;
      model_name: string;
      api_key?: string | null;
      activate: boolean;
    }) => {
      const saved = await ipc.saveLlmProfile(input);
      await reloadAll(true);
      return saved;
    },
    [reloadAll]
  );

  const activateLlmProfile = useCallback(
    async (profileId: string) => {
      await ipc.activateLlmProfile(profileId);
      await reloadAll(true);
      playSound('tick', soundEnabledRef.current);
    },
    [reloadAll]
  );

  const clearLlmProfileKey = useCallback(
    async (profileId: string) => {
      await ipc.clearLlmProfileKey(profileId);
      await reloadAll(true);
      pushToast('已清空密钥');
    },
    [pushToast, reloadAll]
  );

  const deleteLlmProfile = useCallback(
    async (profileId: string) => {
      const profiles = await ipc.deleteLlmProfile(profileId);
      setState((prev) => ({ ...prev, llmProfiles: profiles }));
      pushToast('已删除卡片');
    },
    [pushToast]
  );

  const restoreDefaultLlmPresets = useCallback(async () => {
    const profiles = await ipc.restoreDefaultLlmPresets();
    setState((prev) => ({ ...prev, llmProfiles: profiles }));
    pushToast('已补回默认预设', { tone: 'success' });
  }, [pushToast]);

  const testLlmProfile = useCallback(
    async (input: {
      profile_id: string;
      override_base_url?: string | null;
      override_model_name?: string | null;
      override_api_key?: string | null;
    }) => {
      const res = await ipc.testLlmProfile(input);
      await reloadAll(true);
      return res;
    },
    [reloadAll]
  );

  const addRelWord = useCallback(async (label: string) => {
    const words = await ipc.addRelWord(label);
    setState((prev) => ({ ...prev, relWords: words }));
    playSound('tick', soundEnabledRef.current);
  }, []);

  const deleteRelWord = useCallback(async (wordId: string) => {
    const words = await ipc.deleteRelWord(wordId);
    setState((prev) => ({ ...prev, relWords: words }));
  }, []);

  const reorderRelWords = useCallback(async (orderedIds: string[]) => {
    const words = await ipc.reorderRelWords(orderedIds);
    setState((prev) => ({ ...prev, relWords: words }));
  }, []);

  const resetDefaultRelWords = useCallback(async () => {
    const words = await ipc.resetDefaultRelWords();
    setState((prev) => ({ ...prev, relWords: words }));
    pushToast('已恢复默认关系词', { tone: 'success' });
  }, [pushToast]);

  const openDataDir = useCallback(async () => {
    try {
      await ipc.openDataDir();
    } catch (e) {
      pushToast(parseAppError(e).message, { tone: 'danger' });
    }
  }, [pushToast]);

  // ---- F002 Workspace, Topics, Capsules, Trash ----
  const selectTopic = useCallback((topicId: string) => {
    setState((prev) => ({ ...prev, activeTopicId: topicId }));
  }, []);

  const createTopic = useCallback(
    async (title: string) => {
      try {
        const tp = await ipc.createTopic(title);
        await reloadAll(true);
        setState((prev) => ({ ...prev, activeTopicId: tp.topic_id }));
        playSound('tick', soundEnabledRef.current);
        return tp;
      } catch (e) {
        pushToast(parseAppError(e).message, { tone: 'danger' });
        return null;
      }
    },
    [pushToast, reloadAll]
  );

  const renameTopic = useCallback(
    async (topicId: string, title: string, expectedVersion?: number) => {
      try {
        await ipc.renameTopic(topicId, title, expectedVersion);
        await reloadAll(true);
      } catch (e) {
        pushToast(parseAppError(e).message, { tone: 'danger' });
      }
    },
    [pushToast, reloadAll]
  );

  const reorderTopics = useCallback(
    async (orderedIds: string[]) => {
      try {
        const topics = await ipc.reorderTopics(orderedIds);
        setState((prev) => ({ ...prev, topics }));
      } catch (e) {
        pushToast(parseAppError(e).message, { tone: 'danger' });
      }
    },
    [pushToast]
  );

  const archiveTopic = useCallback(
    async (topicId: string) => {
      try {
        await ipc.archiveTopic(topicId);
        pushUndo({ kind: 'UndoArchiveTopic', topic_id: topicId, was_archived: false });
        await reloadAll(true);
        pushToast('已归档为只读', { actionLabel: '撤销', onAction: undoLast });
      } catch (e) {
        pushToast(parseAppError(e).message, { tone: 'danger' });
      }
    },
    [pushToast, pushUndo, reloadAll, undoLast]
  );

  const restoreArchivedTopic = useCallback(
    async (topicId: string) => {
      try {
        await ipc.restoreArchivedTopic(topicId);
        pushUndo({ kind: 'UndoArchiveTopic', topic_id: topicId, was_archived: true });
        await reloadAll(true);
        pushToast('已恢复为活跃主题', { tone: 'success' });
      } catch (e) {
        pushToast(parseAppError(e).message, { tone: 'danger' });
      }
    },
    [pushToast, pushUndo, reloadAll]
  );

  const softDeleteTopic = useCallback(
    async (topicId: string) => {
      try {
        const trash = await ipc.softDeleteTopic(topicId);
        pushUndo({ kind: 'UndoTrashItem', trash_id: trash.trash_id, disconnected_link_ids: [] });
        await reloadAll(false);
        pushToast('已移入废纸篓', { actionLabel: '撤销', onAction: undoLast });
      } catch (e) {
        pushToast(parseAppError(e).message, { tone: 'danger' });
      }
    },
    [pushToast, pushUndo, reloadAll, undoLast]
  );

  const createCapsule = useCallback(
    async (input: {
      topic_id: string;
      raw_content: string;
      tag_names: string[];
      source_type: string;
      pos_x?: number;
      pos_y?: number;
    }) => {
      const res = await ipc.createCapsule(input);
      pushUndo({ kind: 'UndoCreateCapsule', capsule_id: res.capsule.capsule_id });
      await reloadAll(true);
      playSound('slap', soundEnabledRef.current);
      return res.capsule;
    },
    [pushUndo, reloadAll]
  );

  const updateCapsule = useCallback(
    async (input: {
      capsule_id: string;
      raw_content?: string;
      tag_names?: string[];
      pos_x?: number;
      pos_y?: number;
      expected_version?: number;
      prevPos?: { x: number; y: number };
    }) => {
      const res = await ipc.updateCapsule({
        capsule_id: input.capsule_id,
        raw_content: input.raw_content,
        tag_names: input.tag_names,
        pos_x: input.pos_x,
        pos_y: input.pos_y,
        expected_version: input.expected_version,
      });
      if (input.prevPos) {
        pushUndo({
          kind: 'UndoUpdateCapsulePos',
          capsule_id: input.capsule_id,
          orig_x: input.prevPos.x,
          orig_y: input.prevPos.y,
        });
      }
      await reloadAll(true);
      return res.capsule;
    },
    [pushUndo, reloadAll]
  );

  const moveCapsule = useCallback(
    async (
      capsuleId: string,
      toTopicId: string,
      targetPos?: { x: number; y: number },
      expectedVersion?: number
    ) => {
      try {
        const res = await ipc.moveCapsule({
          capsule_id: capsuleId,
          to_topic_id: toTopicId,
          target_x: targetPos?.x ?? null,
          target_y: targetPos?.y ?? null,
          expected_version: expectedVersion ?? null,
        });
        pushUndo({
          kind: 'UndoMoveCapsule',
          capsule_id: capsuleId,
          orig_topic_id: res.orig_topic_id,
          orig_x: res.orig_x,
          orig_y: res.orig_y,
          disconnected_link_ids: res.disconnected_link_ids,
          disconnected_links: res.disconnected_links ?? [],
          dismissed_gap_ids: res.dismissed_gap_ids,
        });
        await reloadAll(true);
        playSound('slap', soundEnabledRef.current);
        if (toTopicId === INBOX_TOPIC_ID && res.disconnected_link_ids.length > 0) {
          pushToast('已解除关联并移回自由暂存区', { actionLabel: '撤销', onAction: undoLast });
        } else if (toTopicId === INBOX_TOPIC_ID) {
          pushToast('已移回自由暂存区', { actionLabel: '撤销', onAction: undoLast });
        } else if (res.disconnected_link_ids.length > 0) {
          pushToast('已解除原关联并移动至目标主题', { actionLabel: '撤销', onAction: undoLast });
        }
        return res;
      } catch (e) {
        playSound('shake', soundEnabledRef.current);
        pushToast(parseAppError(e).message, { tone: 'danger' });
        return null;
      }
    },
    [pushToast, pushUndo, reloadAll, undoLast]
  );

  const copyCapsule = useCallback(
    async (capsuleId: string, targetTopicId: string, pos?: { x: number; y: number }) => {
      try {
        const copy = await ipc.copyCapsule(capsuleId, targetTopicId, pos?.x, pos?.y);
        pushUndo({ kind: 'UndoCreateCapsule', capsule_id: copy.capsule_id });
        await reloadAll(true);
        playSound('slap', soundEnabledRef.current);
        pushToast('已复制副本');
        return copy;
      } catch (e) {
        pushToast(parseAppError(e).message, { tone: 'danger' });
        return null;
      }
    },
    [pushToast, pushUndo, reloadAll]
  );

  const createTopicFromCapsules = useCallback(
    async (title: string, capsuleIds: string[]) => {
      try {
        const res = await ipc.createTopicFromCapsules(title, capsuleIds);
        await reloadAll(true);
        setState((prev) => ({ ...prev, activeTopicId: res.topic.topic_id }));
        playSound('confirm', soundEnabledRef.current);
        return res.topic;
      } catch (e) {
        playSound('shake', soundEnabledRef.current);
        pushToast(parseAppError(e).message, { tone: 'danger' });
        return null;
      }
    },
    [pushToast, reloadAll]
  );

  const softDeleteCapsule = useCallback(
    async (capsuleId: string) => {
      try {
        const res = await ipc.softDeleteCapsule(capsuleId);
        pushUndo({
          kind: 'UndoTrashItem',
          trash_id: res.trash_item.trash_id,
          disconnected_link_ids: res.disconnected_link_ids,
          disconnected_links: res.disconnected_links ?? [],
        });
        await reloadAll(true);
        playSound('disconnect', soundEnabledRef.current);
        pushToast('已移入废纸篓', { actionLabel: '撤销', onAction: undoLast });
      } catch (e) {
        pushToast(parseAppError(e).message, { tone: 'danger' });
      }
    },
    [pushToast, pushUndo, reloadAll, undoLast]
  );

  const restoreTrashItem = useCallback(
    async (trashId: string) => {
      try {
        const res = await ipc.restoreTrashItem(trashId);
        await reloadAll(true);
        playSound('confirm', soundEnabledRef.current);
        pushToast(
          res.fell_back_to_inbox ? '原主题不可用，已恢复到自由暂存区' : '已恢复',
          { tone: 'success' }
        );
      } catch (e) {
        pushToast(parseAppError(e).message, { tone: 'danger' });
      }
    },
    [pushToast, reloadAll]
  );

  const purgeTrashItem = useCallback(
    async (trashId: string) => {
      try {
        await ipc.purgeTrashItem(trashId);
        await reloadAll(true);
      } catch (e) {
        pushToast(parseAppError(e).message, { tone: 'danger' });
      }
    },
    [pushToast, reloadAll]
  );

  const emptyTrash = useCallback(async () => {
    try {
      await ipc.emptyTrash();
      await reloadAll(true);
      pushToast('已清空废纸篓');
    } catch (e) {
      pushToast(parseAppError(e).message, { tone: 'danger' });
    }
  }, [pushToast, reloadAll]);

  // ---- F003 & F004 Links & AI Link ----
  const createManualLink = useCallback(
    async (topicId: string, sourceId: string, targetId: string) => {
      try {
        const lk = await ipc.createManualLink(topicId, sourceId, targetId);
        pushUndo({ kind: 'UndoCreateLink', link_id: lk.link_id });
        await reloadAll(true);
        playSound('confirm', soundEnabledRef.current);
        return lk;
      } catch (e) {
        const err = parseAppError(e);
        playSound('shake', soundEnabledRef.current);
        if (err.code === 'ERR-CV-006' && err.detail) {
          setState((prev) => ({ ...prev, flashingDupLinkId: err.detail! }));
          window.setTimeout(
            () => setState((prev) => ({ ...prev, flashingDupLinkId: null })),
            650
          );
        }
        pushToast(err.message, { tone: 'danger' });
        return null;
      }
    },
    [pushToast, pushUndo, reloadAll]
  );

  const updateLinkLabel = useCallback(
    async (link: Link, relationLabel: string, isCustomWord: boolean) => {
      const updated = await ipc.updateLinkLabel(link.link_id, relationLabel, isCustomWord);
      pushUndo({ kind: 'UndoUpdateLink', prev_link: link });
      if (link.confirm_status === 'AI_SUGGESTED') {
        setState((prev) => ({ ...prev, recentlySolidifiedLinkId: link.link_id }));
        window.setTimeout(
          () => setState((prev) => ({ ...prev, recentlySolidifiedLinkId: null })),
          480
        );
      }
      await reloadAll(true);
      playSound('confirm', soundEnabledRef.current);
      return updated;
    },
    [pushUndo, reloadAll]
  );

  const reverseLinkDirection = useCallback(
    async (link: Link) => {
      try {
        await ipc.reverseLinkDirection(link.link_id);
        pushUndo({ kind: 'UndoUpdateLink', prev_link: link });
        await reloadAll(true);
        playSound('confirm', soundEnabledRef.current);
      } catch (e) {
        const err = parseAppError(e);
        playSound('shake', soundEnabledRef.current);
        if (err.code === 'ERR-CV-006' && err.detail) {
          setState((prev) => ({ ...prev, flashingDupLinkId: err.detail! }));
          window.setTimeout(
            () => setState((prev) => ({ ...prev, flashingDupLinkId: null })),
            650
          );
        }
        pushToast(err.message, { tone: 'danger' });
      }
    },
    [pushToast, pushUndo, reloadAll]
  );

  const disconnectLink = useCallback(
    async (link: Link) => {
      try {
        await ipc.disconnectLink(link.link_id);
        pushUndo({
          kind: 'UndoDisconnectLink',
          link_id: link.link_id,
          prev_status: link.confirm_status,
        });
        await reloadAll(true);
        playSound('disconnect', soundEnabledRef.current);
      } catch (e) {
        pushToast(parseAppError(e).message, { tone: 'danger' });
      }
    },
    [pushToast, pushUndo, reloadAll]
  );

  const clearAllTopicLinks = useCallback(
    async (topicId: string) => {
      try {
        const cleared = await ipc.clearAllTopicLinks(topicId);
        if (cleared.length === 0) return;
        pushUndo({ kind: 'UndoClearAllLinks', items: cleared });
        await reloadAll(true);
        playSound('disconnect', soundEnabledRef.current);
        pushToast(`已清空 ${cleared.length} 条连线`, { actionLabel: '撤销', onAction: undoLast });
      } catch (e) {
        pushToast(parseAppError(e).message, { tone: 'danger' });
      }
    },
    [pushToast, pushUndo, reloadAll, undoLast]
  );

  const confirmLink = useCallback(
    async (link: Link) => {
      try {
        await ipc.confirmLink(link.link_id);
        pushUndo({ kind: 'UndoUpdateLink', prev_link: link });
        setState((prev) => ({ ...prev, recentlySolidifiedLinkId: link.link_id }));
        window.setTimeout(
          () => setState((prev) => ({ ...prev, recentlySolidifiedLinkId: null })),
          480
        );
        await reloadAll(true);
        playSound('confirm', soundEnabledRef.current);
      } catch (e) {
        pushToast(parseAppError(e).message, { tone: 'danger' });
      }
    },
    [pushToast, pushUndo, reloadAll]
  );

  const confirmAllLinks = useCallback(
    async (topicId: string) => {
      try {
        const ids = await ipc.confirmAllTopicLinks(topicId);
        await reloadAll(true);
        if (ids.length > 0) {
          playSound('confirm', soundEnabledRef.current);
          pushToast(`已确认 ${ids.length} 条关系`, { tone: 'success' });
        }
      } catch (e) {
        pushToast(parseAppError(e).message, { tone: 'danger' });
      }
    },
    [pushToast, reloadAll]
  );

  const revertAiLayout = useCallback(
    async (topicId: string) => {
      try {
        await ipc.revertAiLayout(topicId);
        await reloadAll(true);
        playSound('disconnect', soundEnabledRef.current);
        pushToast('已撤销未确认的 AI 关联');
      } catch (e) {
        pushToast(parseAppError(e).message, { tone: 'danger' });
      }
    },
    [pushToast, reloadAll]
  );

  const runAiLink = useCallback(
    async (topicId: string) => {
      const reqId = beginAiBusy(topicId, 'link');
      try {
        const res = await ipc.runAiLink(topicId);
        await reloadAll(true);
        if (res.no_suggestions || res.added_links.length === 0) {
          pushToast('暂未发现新的关联建议');
        } else {
          const ids = res.added_links.map((l) => l.link_id);
          setState((prev) => ({ ...prev, recentlyAddedLinkIds: ids }));
          window.setTimeout(
            () => setState((prev) => ({ ...prev, recentlyAddedLinkIds: [] })),
            750
          );
          playSound('grow', soundEnabledRef.current);
        }
      } catch (e) {
        handleAiError(e, { label: 'AI 关联', run: () => runAiLink(topicId) });
      } finally {
        endAiBusy(reqId);
      }
    },
    [beginAiBusy, endAiBusy, handleAiError, pushToast, reloadAll]
  );

  // ---- F005 & F006 Article Synthesis, Cache, Refine, Dual-View, Versions, Export ----
  const generateArticle = useCallback(
    async (
      topicId: string,
      styleTier: StyleTier,
      confirmSuggestedFirst = false,
      forceRegenerate = false
    ) => {
      const reqId = beginAiBusy(topicId, 'article');
      try {
        const res = await ipc.generateArticle(
          topicId,
          styleTier,
          confirmSuggestedFirst,
          forceRegenerate
        );
        await reloadAll(true);
        playSound(res.from_cache ? 'tick' : 'synthesize', soundEnabledRef.current);
        if (res.used_concat_fallback) {
          pushToast('已自动保底原话串联');
        } else if (res.pass2_fallback) {
          pushToast('本轮未完成二轮润色，已保留初稿');
        }
        return res.doc;
      } catch (e) {
        handleAiError(e, {
          label: '生成文章',
          run: async () => {
            await generateArticle(topicId, styleTier, confirmSuggestedFirst, forceRegenerate);
          },
        });
        return null;
      } finally {
        endAiBusy(reqId);
      }
    },
    [beginAiBusy, endAiBusy, handleAiError, pushToast, reloadAll]
  );

  const switchArticleStyle = useCallback(
    async (topicId: string, styleTier: StyleTier) => {
      const reqId = beginAiBusy(topicId, 'article');
      try {
        const res = await ipc.switchArticleStyle(topicId, styleTier);
        await reloadAll(true);
        playSound(res.from_cache ? 'tick' : 'synthesize', soundEnabledRef.current);
        if (res.pass2_fallback) {
          pushToast('本轮未完成二轮润色，已保留初稿');
        }
        return res.doc;
      } catch (e) {
        handleAiError(e, {
          label: '切换成文档位',
          run: async () => {
            await switchArticleStyle(topicId, styleTier);
          },
        });
        return null;
      } finally {
        endAiBusy(reqId);
      }
    },
    [beginAiBusy, endAiBusy, handleAiError, pushToast, reloadAll]
  );

  const refineArticleSpan = useCallback(
    async (topicId: string, spanId: string, instruction: string) => {
      const prevDoc = state.articleDocs.find((d) => d.topic_id === topicId);
      const reqId = beginAiBusy(topicId, 'refine');
      try {
        const doc = await ipc.refineArticleSpan(topicId, spanId, instruction);
        if (prevDoc) {
          pushUndo({
            kind: 'UndoArticleSpans',
            topic_id: topicId,
            style_tier: prevDoc.active_style,
            graph_fingerprint: prevDoc.graph_fingerprint,
            prev_spans: prevDoc.spans,
            prev_is_user_refined: prevDoc.is_user_refined,
          });
        }
        await reloadAll(true);
        playSound('confirm', soundEnabledRef.current);
        return doc;
      } catch (e) {
        if (parseAppError(e).code === 'ERR-AR-010') {
          await reloadAll(true);
        }
        handleAiError(e, {
          label: '局部微调',
          run: async () => {
            await refineArticleSpan(topicId, spanId, instruction);
          },
        });
        return null;
      } finally {
        endAiBusy(reqId);
      }
    },
    [beginAiBusy, endAiBusy, handleAiError, pushUndo, reloadAll, state.articleDocs]
  );

  const refineArticleRange = useCallback(
    async (topicId: string, startChar: number, endChar: number, instruction: string) => {
      const prevDoc = state.articleDocs.find((d) => d.topic_id === topicId);
      const reqId = beginAiBusy(topicId, 'refine');
      try {
        const res = await ipc.refineArticleRange(topicId, startChar, endChar, instruction);
        if (prevDoc) {
          pushUndo({
            kind: 'UndoArticleSpans',
            topic_id: topicId,
            style_tier: prevDoc.active_style,
            graph_fingerprint: prevDoc.graph_fingerprint,
            prev_spans: prevDoc.spans,
            prev_is_user_refined: prevDoc.is_user_refined,
          });
        }
        await reloadAll(true);
        playSound('confirm', soundEnabledRef.current);
        return res;
      } catch (e) {
        if (parseAppError(e).code === 'ERR-AR-010') {
          await reloadAll(true);
        }
        handleAiError(e, {
          label: '划选微调',
          run: async () => {
            await refineArticleRange(topicId, startChar, endChar, instruction);
          },
        });
        return null;
      } finally {
        endAiBusy(reqId);
      }
    },
    [beginAiBusy, endAiBusy, handleAiError, pushUndo, reloadAll, state.articleDocs]
  );

  const restoreRawSpan = useCallback(
    async (topicId: string, spanId: string) => {
      const prevDoc = state.articleDocs.find((d) => d.topic_id === topicId);
      try {
        const doc = await ipc.restoreRawSpan(topicId, spanId);
        if (prevDoc) {
          pushUndo({
            kind: 'UndoArticleSpans',
            topic_id: topicId,
            style_tier: prevDoc.active_style,
            graph_fingerprint: prevDoc.graph_fingerprint,
            prev_spans: prevDoc.spans,
            prev_is_user_refined: prevDoc.is_user_refined,
          });
        }
        await reloadAll(true);
        playSound('confirm', soundEnabledRef.current);
        return doc;
      } catch (e) {
        pushToast(parseAppError(e).message, { tone: 'danger' });
        return null;
      }
    },
    [pushToast, pushUndo, reloadAll, state.articleDocs]
  );

  const deleteBridgeSpan = useCallback(
    async (topicId: string, spanId: string) => {
      const prevDoc = state.articleDocs.find((d) => d.topic_id === topicId);
      try {
        const doc = await ipc.deleteBridgeSpan(topicId, spanId);
        if (prevDoc) {
          pushUndo({
            kind: 'UndoArticleSpans',
            topic_id: topicId,
            style_tier: prevDoc.active_style,
            graph_fingerprint: prevDoc.graph_fingerprint,
            prev_spans: prevDoc.spans,
            prev_is_user_refined: prevDoc.is_user_refined,
          });
        }
        await reloadAll(true);
        playSound('disconnect', soundEnabledRef.current);
        return doc;
      } catch (e) {
        pushToast(parseAppError(e).message, { tone: 'danger' });
        return null;
      }
    },
    [pushToast, pushUndo, reloadAll, state.articleDocs]
  );

  const updateSpanInline = useCallback(
    async (topicId: string, spanId: string, newContent: string) => {
      const prevDoc = state.articleDocs.find((d) => d.topic_id === topicId);
      try {
        const doc = await ipc.updateSpanInline(topicId, spanId, newContent, prevDoc?.version);
        if (prevDoc) {
          pushUndo({
            kind: 'UndoArticleSpans',
            topic_id: topicId,
            style_tier: prevDoc.active_style,
            graph_fingerprint: prevDoc.graph_fingerprint,
            prev_spans: prevDoc.spans,
            prev_is_user_refined: prevDoc.is_user_refined,
          });
        }
        await reloadAll(true);
        return doc;
      } catch (e) {
        pushToast(parseAppError(e).message, { tone: 'danger' });
        return null;
      }
    },
    [pushToast, pushUndo, reloadAll, state.articleDocs]
  );

  const updateArticleFromSource = useCallback(
    async (topicId: string, newMarkdown: string) => {
      const prevDoc = state.articleDocs.find((d) => d.topic_id === topicId);
      try {
        const doc = await ipc.updateArticleFromSource(topicId, newMarkdown, prevDoc?.version);
        if (prevDoc && prevDoc.plain_markdown !== newMarkdown) {
          pushUndo({
            kind: 'UndoArticleSpans',
            topic_id: topicId,
            style_tier: prevDoc.active_style,
            graph_fingerprint: prevDoc.graph_fingerprint,
            prev_spans: prevDoc.spans,
            prev_is_user_refined: prevDoc.is_user_refined,
          });
        }
        await reloadAll(true);
        return doc;
      } catch (e) {
        const err = parseAppError(e);
        if (err.code === 'ERR-AR-010') {
          await reloadAll(true);
        }
        pushToast(err.message, { tone: 'danger' });
        return null;
      }
    },
    [pushToast, pushUndo, reloadAll, state.articleDocs]
  );

  const updateArticleUiPrefs = useCallback(
    async (topicId: string, viewMode?: 'PREVIEW' | 'SOURCE', highlightEnabled?: boolean) => {
      try {
        const doc = await ipc.updateArticleUiPrefs(topicId, viewMode, highlightEnabled);
        if (doc) {
          setState((prev) => ({
            ...prev,
            articleDocs: prev.articleDocs.map((d) => (d.topic_id === topicId ? doc : d)),
          }));
        }
      } catch (e) {
        pushToast(parseAppError(e).message, { tone: 'danger' });
      }
    },
    [pushToast]
  );

  const restoreArticleVersion = useCallback(
    async (topicId: string, versionId: string) => {
      const prevDoc = state.articleDocs.find((d) => d.topic_id === topicId);
      try {
        await ipc.restoreArticleVersion(topicId, versionId);
        if (prevDoc) {
          pushUndo({
            kind: 'UndoArticleSpans',
            topic_id: topicId,
            style_tier: prevDoc.active_style,
            graph_fingerprint: prevDoc.graph_fingerprint,
            prev_spans: prevDoc.spans,
            prev_is_user_refined: prevDoc.is_user_refined,
          });
        }
        await reloadAll(true);
        playSound('confirm', soundEnabledRef.current);
        pushToast('已恢复版本（当前稿已存快照）', { actionLabel: '撤销', onAction: undoLast });
      } catch (e) {
        pushToast(parseAppError(e).message, { tone: 'danger' });
      }
    },
    [pushToast, pushUndo, reloadAll, state.articleDocs, undoLast]
  );

  const clearArticleVersions = useCallback(
    async (topicId: string) => {
      try {
        const count = await ipc.clearArticleVersions(topicId);
        await reloadAll(true);
        if (count > 0) {
          playSound('disconnect', soundEnabledRef.current);
          pushToast(`已清空 ${count} 条历史快照`);
        }
      } catch (e) {
        pushToast(parseAppError(e).message, { tone: 'danger' });
      }
    },
    [pushToast, reloadAll]
  );

  const copyCleanMarkdown = useCallback(
    async (topicId: string, rawMarkdown: string) => {
      try {
        const clean = await ipc.prepareCleanMarkdown(topicId, rawMarkdown);
        await navigator.clipboard.writeText(clean);
        playSound('tick', soundEnabledRef.current);
        pushToast('已复制纯净 Markdown', { tone: 'success' });
      } catch (e) {
        pushToast(parseAppError(e).message, { tone: 'danger' });
      }
    },
    [pushToast]
  );

  const exportMarkdown = useCallback(
    async (topicId: string, rawMarkdown: string) => {
      try {
        const res = await ipc.exportArticleMarkdown(topicId, rawMarkdown);
        if (!res.cancelled) {
          playSound('confirm', soundEnabledRef.current);
          pushToast('已导出 .md 文件', { tone: 'success' });
        }
      } catch (e) {
        pushToast(parseAppError(e).message, { tone: 'danger' });
      }
    },
    [pushToast]
  );

  // ---- F007 Gaps, Interview & Long Capsule Split ----
  const findCanvasGaps = useCallback(
    async (topicId: string) => {
      const reqId = beginAiBusy(topicId, 'gap');
      try {
        const gaps = await ipc.findCanvasGaps(topicId);
        await reloadAll(true);
        if (gaps.length === 0) {
          pushToast('当前思路已很连贯');
        } else {
          playSound('grow', soundEnabledRef.current);
        }
      } catch (e) {
        handleAiError(e, { label: '帮我查漏', run: () => findCanvasGaps(topicId) });
      } finally {
        endAiBusy(reqId);
      }
    },
    [beginAiBusy, endAiBusy, handleAiError, pushToast, reloadAll]
  );

  const dismissGapMark = useCallback(
    async (gapId: string) => {
      try {
        await ipc.dismissGapMark(gapId);
        await reloadAll(true);
      } catch (e) {
        pushToast(parseAppError(e).message, { tone: 'danger' });
      }
    },
    [pushToast, reloadAll]
  );

  const startInterview = useCallback(
    async (topicId: string, targetCapsuleId: string, gapId?: string | null) => {
      const reqId = beginAiBusy(topicId, 'interview');
      try {
        await ipc.startInterview(topicId, targetCapsuleId, gapId);
        await reloadAll(true);
        playSound('tick', soundEnabledRef.current);
      } catch (e) {
        handleAiError(e, {
          label: '发起追问',
          run: () => startInterview(topicId, targetCapsuleId, gapId),
        });
      } finally {
        endAiBusy(reqId);
      }
    },
    [beginAiBusy, endAiBusy, handleAiError, reloadAll]
  );

  const answerInterview = useCallback(
    async (interviewId: string, answerText: string) => {
      const iv = state.interviews.find((i) => i.interview_id === interviewId);
      const reqId = beginAiBusy(iv?.topic_id ?? null, 'interview');
      try {
        const res = await ipc.answerInterview(interviewId, answerText);
        await reloadAll(true);
        playSound('slap', soundEnabledRef.current);
        if (res.auto_completed) {
          pushToast('已补齐逻辑并贴入画布', { tone: 'success' });
        }
        return res;
      } catch (e) {
        handleAiError(e);
        return null;
      } finally {
        endAiBusy(reqId);
      }
    },
    [beginAiBusy, endAiBusy, handleAiError, pushToast, reloadAll, state.interviews]
  );

  const skipInterviewQuestion = useCallback(
    async (interviewId: string) => {
      const iv = state.interviews.find((i) => i.interview_id === interviewId);
      const reqId = beginAiBusy(iv?.topic_id ?? null, 'interview');
      try {
        await ipc.skipInterviewQuestion(interviewId);
        await reloadAll(true);
        playSound('tick', soundEnabledRef.current);
      } catch (e) {
        handleAiError(e);
      } finally {
        endAiBusy(reqId);
      }
    },
    [beginAiBusy, endAiBusy, handleAiError, reloadAll, state.interviews]
  );

  const closeInterview = useCallback(
    async (interviewId: string) => {
      try {
        await ipc.closeInterview(interviewId);
        await reloadAll(true);
      } catch (e) {
        pushToast(parseAppError(e).message, { tone: 'danger' });
      }
    },
    [pushToast, reloadAll]
  );

  const previewCapsuleSplit = useCallback(
    async (capsuleId: string, topicId: string) => {
      const reqId = beginAiBusy(topicId, 'split');
      try {
        const preview = await ipc.previewCapsuleSplit(capsuleId);
        setState((prev) => ({ ...prev, splitPreview: preview }));
        playSound('tick', soundEnabledRef.current);
      } catch (e) {
        handleAiError(e, {
          label: '拆解长胶囊',
          run: () => previewCapsuleSplit(capsuleId, topicId),
        });
      } finally {
        endAiBusy(reqId);
      }
    },
    [beginAiBusy, endAiBusy, handleAiError]
  );

  const cancelSplitPreview = useCallback(() => {
    setState((prev) => ({ ...prev, splitPreview: null }));
  }, []);

  const confirmCapsuleSplit = useCallback(
    async (parentCapsuleId: string, drafts: SplitDraftItem[]) => {
      try {
        const res = await ipc.confirmCapsuleSplit(parentCapsuleId, drafts);
        pushUndo({
          kind: 'UndoSplitCapsule',
          parent_capsule_id: parentCapsuleId,
          child_capsule_ids: res.children.map((c) => c.capsule_id),
          disconnected_parent_link_ids: res.disconnected_parent_link_ids,
        });
        setState((prev) => ({ ...prev, splitPreview: null }));
        await reloadAll(true);
        playSound('slap', soundEnabledRef.current);
        pushToast(`已拆解为 ${res.children.length} 条胶囊`, {
          tone: 'success',
          actionLabel: '撤销',
          onAction: undoLast,
        });
      } catch (e) {
        playSound('shake', soundEnabledRef.current);
        pushToast(parseAppError(e).message, { tone: 'danger' });
      }
    },
    [pushToast, pushUndo, reloadAll, undoLast]
  );

  const activeTopic = useMemo(
    () =>
      state.topics.find((t) => t.topic_id === state.activeTopicId) ??
      state.topics.find((t) => t.is_inbox) ??
      null,
    [state.topics, state.activeTopicId]
  );

  const activeLlmProfile = useMemo(
    () => state.llmProfiles.find((p) => p.is_active) ?? state.llmProfiles[0] ?? null,
    [state.llmProfiles]
  );

  return {
    state,
    activeTopic,
    activeLlmProfile,
    reloadAll,
    pushToast,
    dismissToast,
    undoLast,
    openByokOverlay,
    closeByokOverlay,
    resumePendingAiTask,
    setThemeMode,
    toggleTheme,
    updatePref,
    saveLlmProfile,
    activateLlmProfile,
    clearLlmProfileKey,
    deleteLlmProfile,
    restoreDefaultLlmPresets,
    testLlmProfile,
    addRelWord,
    deleteRelWord,
    reorderRelWords,
    resetDefaultRelWords,
    deleteTag,
    openDataDir,
    selectTopic,
    createTopic,
    renameTopic,
    reorderTopics,
    archiveTopic,
    restoreArchivedTopic,
    softDeleteTopic,
    createCapsule,
    updateCapsule,
    moveCapsule,
    copyCapsule,
    createTopicFromCapsules,
    softDeleteCapsule,
    restoreTrashItem,
    purgeTrashItem,
    emptyTrash,
    createManualLink,
    updateLinkLabel,
    reverseLinkDirection,
    disconnectLink,
    clearAllTopicLinks,
    confirmLink,
    confirmAllLinks,
    revertAiLayout,
    runAiLink,
    generateArticle,
    switchArticleStyle,
    refineArticleSpan,
    refineArticleRange,
    restoreRawSpan,
    deleteBridgeSpan,
    updateSpanInline,
    updateArticleFromSource,
    updateArticleUiPrefs,
    restoreArticleVersion,
    clearArticleVersions,
    copyCleanMarkdown,
    exportMarkdown,
    findCanvasGaps,
    dismissGapMark,
    startInterview,
    answerInterview,
    skipInterviewQuestion,
    closeInterview,
    previewCapsuleSplit,
    cancelSplitPreview,
    confirmCapsuleSplit,
  };
}

export type FuWriteStore = ReturnType<typeof useFuWriteStore>;
