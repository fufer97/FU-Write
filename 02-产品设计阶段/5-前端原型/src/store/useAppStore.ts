import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ArticleVersion,
  Capsule,
  CapsuleSourceType,
  DemoPreset,
  GapMark,
  InterviewSession,
  LayoutUndoSnap,
  Link,
  RefineActionType,
  SplitPreview,
  StyleTier,
  TextSpan,
  ThemeMode,
  ToastMessage,
  Topic,
  ViewMode,
} from '../types/domain';
import { BUILTIN_REL_WORDS, buildPresetState, type WorkspaceState } from '../data/mockSeed';
import {
  computeArticleStats,
  computeGraphFingerprint,
  computeReadingOrder,
  nowString,
  spansToPlainMarkdown,
} from '../utils/graph';
import { playSound } from '../utils/sound';
import { inferProviderName, maskApiKey, refineSelectedText, synthesizeArticleSpans, testByokConnection } from '../utils/byok';

const STORAGE_KEY = 'iw-prototype-state-v1';
const THEME_KEY = 'iw-prototype-theme-v1';

let idCounter = 100;
function nextCode(prefix: 'TP' | 'CP' | 'LK' | 'IV' | 'AV' | 'RW'): string {
  idCounter += 1;
  return `${prefix}-20261202-${String(idCounter).padStart(4, '0')}`;
}

export function useAppStore() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === 'dark' ? 'dark' : 'light';
  });

  const [state, setState] = useState<WorkspaceState>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw) as WorkspaceState;
    } catch {
      // ignore corrupted storage
    }
    return buildPresetState('stage_canvas');
  });

  const [undoStack, setUndoStack] = useState<WorkspaceState[]>([]);
  const [layoutSnap, setLayoutSnap] = useState<LayoutUndoSnap | null>(null);
  const [activeInterview, setActiveInterview] = useState<InterviewSession | null>(null);
  const [splitPreview, setSplitPreview] = useState<SplitPreview | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [recentlySlappedId, setRecentlySlappedId] = useState<string | null>(null);
  const [recentlySolidifiedId, setRecentlySolidifiedId] = useState<string | null>(null);
  const [recentlyGrownIds, setRecentlyGrownIds] = useState<string[]>([]);
  const [synthesizingCapsuleIds, setSynthesizingCapsuleIds] = useState<string[]>([]);
  const [isAiBusy, setIsAiBusy] = useState(false);

  // In-place 3-line BYOK overlay pending action queue
  const [byokOverlayOpen, setByokOverlayOpen] = useState(false);
  const pendingAiActionRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  useEffect(() => {
    try {
      // Never persist runtime_api_key in localStorage (mirrors OP-01 Keychain isolation)
      const safeState: WorkspaceState = {
        ...state,
        llmConfig: { ...state.llmConfig, runtime_api_key: undefined },
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(safeState));
    } catch {
      // ignore quota error
    }
  }, [state]);

  const soundOn = state.pref.sound_enabled;

  const pushToast = useCallback(
    (text: string, opts?: { tone?: ToastMessage['tone']; actionLabel?: string; onAction?: () => void; ms?: number }) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-2), { id, text, tone: opts?.tone ?? 'neutral', actionLabel: opts?.actionLabel, onAction: opts?.onAction }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, opts?.ms ?? 3600);
    },
    []
  );

  const commitWithUndo = useCallback((updater: (prev: WorkspaceState) => WorkspaceState) => {
    setState((prev) => {
      setUndoStack((stack) => [...stack.slice(-24), prev]);
      return updater(prev);
    });
  }, []);

  const undo = useCallback(() => {
    setUndoStack((stack) => {
      if (stack.length === 0) return stack;
      const previous = stack[stack.length - 1];
      setState(previous);
      playSound('tick', soundOn);
      pushToast('已撤销', { ms: 1800 });
      return stack.slice(0, -1);
    });
  }, [pushToast, soundOn]);

  const loadPreset = useCallback(
    (preset: DemoPreset) => {
      const next = buildPresetState(preset);
      setState(next);
      setUndoStack([]);
      setLayoutSnap(null);
      setActiveInterview(null);
      setSplitPreview(null);
      setByokOverlayOpen(false);
      pendingAiActionRef.current = null;
      playSound('tick', next.pref.sound_enabled);
      const labelMap: Record<DemoPreset, string> = {
        stage_capture: '已切换：素材捕获与暂存区态',
        stage_canvas: '已切换：画布整理与 AI 关联态',
        stage_article: '已切换：已成文双色与缓存态',
        cold_unconfigured: '已切换：首次未配 Key 冷启动态',
      };
      pushToast(labelMap[preset], { ms: 2200 });
    },
    [pushToast]
  );

  const ensureByokOrRun = useCallback(
    (action: () => void) => {
      if (state.llmConfig.conn_status === 'UNCONFIGURED') {
        pendingAiActionRef.current = action;
        setByokOverlayOpen(true);
        return;
      }
      action();
    },
    [state.llmConfig.conn_status]
  );

  // ---- Module 01: Topics, Tags, Capsules, Trash ----

  const ensureTagIds = useCallback((tagNames: string[], existingTags: WorkspaceState['tags']) => {
    const nextTags = [...existingTags];
    const ids: string[] = [];
    for (const raw of tagNames.slice(0, 10)) {
      const clean = raw.trim().slice(0, 20);
      if (!clean) continue;
      const found = nextTags.find((t) => t.name.toLowerCase() === clean.toLowerCase());
      if (found) {
        if (!ids.includes(found.tag_id)) ids.push(found.tag_id);
      } else {
        const newTag = { tag_id: `tag-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, name: clean, created_at: nowString() };
        nextTags.push(newTag);
        ids.push(newTag.tag_id);
      }
    }
    return { nextTags, tagIds: ids };
  }, []);

  const createTopic = useCallback(
    (title = '未命名主题', initialCapsuleIds: string[] = []) => {
      const cleanTitle = title.trim().slice(0, 60) || '未命名主题';
      const topicId = nextCode('TP');
      const now = nowString();
      commitWithUndo((prev) => {
        const newTopic: Topic = {
          topic_id: topicId,
          title: cleanTitle,
          is_inbox: false,
          status: 'ACTIVE',
          archived_at: null,
          created_at: now,
          updated_at: now,
          version: 1,
        };
        const movedCaps = prev.capsules.map((c, idx) =>
          initialCapsuleIds.includes(c.capsule_id)
            ? {
                ...c,
                topic_id: topicId,
                pos_x: 84 + (idx % 2) * 320,
                pos_y: 110 + Math.floor(idx / 2) * 190,
                updated_at: now,
                version: c.version + 1,
              }
            : c
        );
        return {
          ...prev,
          topics: [prev.topics[0], newTopic, ...prev.topics.slice(1)],
          capsules: movedCaps,
          articles: {
            ...prev.articles,
            [topicId]: {
              doc_id: `doc-${topicId}`,
              topic_id: topicId,
              doc_status: 'EMPTY',
              active_style: 'LIGHT_SMOOTH',
              view_mode: 'PREVIEW',
              highlight_enabled: true,
              graph_fingerprint: '',
              is_user_refined: false,
              spans: [],
              plain_markdown: '',
              updated_at: now,
            },
          },
          activeTopicId: topicId,
        };
      });
      playSound('slap', soundOn);
      return topicId;
    },
    [commitWithUndo, soundOn]
  );

  const renameTopic = useCallback(
    (topicId: string, title: string) => {
      const clean = title.trim().slice(0, 60) || '未命名主题';
      commitWithUndo((prev) => ({
        ...prev,
        topics: prev.topics.map((t) =>
          t.topic_id === topicId && !t.is_inbox ? { ...t, title: clean, updated_at: nowString(), version: t.version + 1 } : t
        ),
      }));
    },
    [commitWithUndo]
  );

  const archiveTopic = useCallback(
    (topicId: string) => {
      const now = nowString();
      commitWithUndo((prev) => {
        const target = prev.topics.find((t) => t.topic_id === topicId);
        if (!target || target.is_inbox) return prev;
        const doc = prev.articles[topicId];
        return {
          ...prev,
          topics: prev.topics.map((t) =>
            t.topic_id === topicId ? { ...t, status: 'ARCHIVED', archived_at: now, updated_at: now } : t
          ),
          articles: doc
            ? { ...prev.articles, [topicId]: { ...doc, doc_status: 'READ_ONLY' } }
            : prev.articles,
        };
      });
      playSound('tick', soundOn);
      pushToast('已归档', { actionLabel: '撤销', onAction: undo, ms: 4000 });
    },
    [commitWithUndo, pushToast, soundOn, undo]
  );

  const restoreTopic = useCallback(
    (topicId: string) => {
      const now = nowString();
      commitWithUndo((prev) => {
        const doc = prev.articles[topicId];
        return {
          ...prev,
          topics: prev.topics.map((t) =>
            t.topic_id === topicId ? { ...t, status: 'ACTIVE', archived_at: null, updated_at: now } : t
          ),
          trash: prev.trash.filter((item) => !(item.entity_type === 'TOPIC' && item.entity_id === topicId)),
          articles: doc
            ? { ...prev.articles, [topicId]: { ...doc, doc_status: doc.spans.length > 0 ? 'READY' : 'EMPTY' } }
            : prev.articles,
          activeTopicId: topicId,
        };
      });
      playSound('confirm', soundOn);
      pushToast('已恢复主题', { ms: 2400 });
    },
    [commitWithUndo, pushToast, soundOn]
  );

  const trashTopic = useCallback(
    (topicId: string) => {
      const now = nowString();
      commitWithUndo((prev) => {
        const target = prev.topics.find((t) => t.topic_id === topicId);
        if (!target || target.is_inbox) return prev;
        const remainingActive = prev.topics.find((t) => t.topic_id !== topicId && (t.status === 'ACTIVE' || t.is_inbox));
        return {
          ...prev,
          topics: prev.topics.map((t) => (t.topic_id === topicId ? { ...t, status: 'TRASHED', updated_at: now } : t)),
          trash: [
            {
              trash_id: `trash-${Date.now()}`,
              entity_type: 'TOPIC',
              entity_id: topicId,
              summary: target.title,
              origin_topic_id: null,
              deleted_at: now,
              expire_at: now,
              days_remaining: prev.pref.trash_retention_days,
            },
            ...prev.trash,
          ],
          activeTopicId: prev.activeTopicId === topicId ? (remainingActive?.topic_id ?? 'TP-INBOX') : prev.activeTopicId,
        };
      });
      playSound('disconnect', soundOn);
      pushToast('已移入废纸篓', { actionLabel: '撤销', onAction: undo, ms: 4000 });
    },
    [commitWithUndo, pushToast, soundOn, undo]
  );

  const createCapsule = useCallback(
    (params: {
      topicId: string;
      content: string;
      tagNames: string[];
      sourceType: CapsuleSourceType;
      posX?: number;
      posY?: number;
      originCapsuleId?: string | null;
    }) => {
      const trimmed = params.content.trim().slice(0, 5000);
      if (!trimmed) return null;
      const capId = nextCode('CP');
      const now = nowString();

      commitWithUndo((prev) => {
        const targetTopic = prev.topics.find((t) => t.topic_id === params.topicId);
        if (targetTopic && targetTopic.status === 'ARCHIVED') {
          return prev;
        }
        const { nextTags, tagIds } = ensureTagIds(params.tagNames, prev.tags);
        const siblings = prev.capsules.filter((c) => c.topic_id === params.topicId && c.status === 'ACTIVE');
        const defaultX = 88 + (siblings.length % 2) * 330 + (siblings.length % 3) * 16;
        const defaultY = 104 + Math.floor(siblings.length / 2) * 185;
        const cap: Capsule = {
          capsule_id: capId,
          topic_id: params.topicId,
          raw_content: trimmed,
          char_count: trimmed.length,
          tag_ids: tagIds,
          source_type: params.sourceType,
          origin_capsule_id: params.originCapsuleId ?? null,
          pos_x: params.posX ?? defaultX,
          pos_y: params.posY ?? defaultY,
          status: 'ACTIVE',
          created_at: now,
          updated_at: now,
          version: 1,
        };
        return {
          ...prev,
          tags: nextTags,
          capsules: [...prev.capsules, cap],
          topics: prev.topics.map((t) => (t.topic_id === params.topicId ? { ...t, updated_at: now } : t)),
        };
      });

      setRecentlySlappedId(capId);
      window.setTimeout(() => setRecentlySlappedId((cur) => (cur === capId ? null : cur)), 450);
      playSound('slap', soundOn);
      return capId;
    },
    [commitWithUndo, ensureTagIds, soundOn]
  );

  const updateCapsule = useCallback(
    (capsuleId: string, content: string, tagNames: string[]) => {
      const trimmed = content.trim().slice(0, 5000);
      if (!trimmed) return;
      const now = nowString();
      commitWithUndo((prev) => {
        const { nextTags, tagIds } = ensureTagIds(tagNames, prev.tags);
        return {
          ...prev,
          tags: nextTags,
          capsules: prev.capsules.map((c) =>
            c.capsule_id === capsuleId
              ? { ...c, raw_content: trimmed, char_count: trimmed.length, tag_ids: tagIds, updated_at: now, version: c.version + 1 }
              : c
          ),
        };
      });
      playSound('slap', soundOn);
    },
    [commitWithUndo, ensureTagIds, soundOn]
  );

  const moveCapsulePosition = useCallback((capsuleId: string, x: number, y: number) => {
    setState((prev) => ({
      ...prev,
      capsules: prev.capsules.map((c) => (c.capsule_id === capsuleId ? { ...c, pos_x: Math.round(x), pos_y: Math.round(y) } : c)),
    }));
  }, []);

  const moveCapsuleToTopic = useCallback(
    (
      capsuleId: string,
      targetTopicId: string,
      posX?: number,
      posY?: number,
      undoOriginPos?: { x: number; y: number }
    ) => {
      const targetTopic = state.topics.find((t) => t.topic_id === targetTopicId);
      if (targetTopic?.status === 'ARCHIVED') {
        playSound('shake', soundOn);
        pushToast('已归档，请先恢复', { ms: 3000 });
        return;
      }
      const now = nowString();
      const movingToInbox = targetTopicId === 'TP-INBOX';

      setState((prev) => {
        // Preserve original pre-drag coordinate in undo snapshot so ⌘Z returns capsule cleanly to origin
        const snapshotForUndo = undoOriginPos
          ? {
              ...prev,
              capsules: prev.capsules.map((c) =>
                c.capsule_id === capsuleId
                  ? { ...c, pos_x: undoOriginPos.x, pos_y: undoOriginPos.y }
                  : c
              ),
            }
          : prev;
        setUndoStack((stack) => [...stack.slice(-24), snapshotForUndo]);

        const existingInTarget = prev.capsules.filter((c) => c.topic_id === targetTopicId && c.status === 'ACTIVE').length;
        return {
          ...prev,
          capsules: prev.capsules.map((c) =>
            c.capsule_id === capsuleId
              ? {
                  ...c,
                  topic_id: targetTopicId,
                  pos_x: posX ?? 120 + (existingInTarget % 2) * 320,
                  pos_y: posY ?? 120 + Math.floor(existingInTarget / 2) * 185,
                  updated_at: now,
                  version: c.version + 1,
                }
              : c
          ),
          // Disconnect all links & dismiss anchored gaps (P05 cascade)
          links: prev.links.map((l) =>
            l.source_capsule_id === capsuleId || l.target_capsule_id === capsuleId
              ? { ...l, confirm_status: 'DISCONNECTED', updated_at: now }
              : l
          ),
          gaps: prev.gaps.map((g) => (g.anchor_capsule_ids.includes(capsuleId) ? { ...g, status: 'DISMISSED' } : g)),
        };
      });
      if (activeInterview?.target_capsule_id === capsuleId) {
        setActiveInterview(null);
      }
      setRecentlySlappedId(capsuleId);
      window.setTimeout(() => setRecentlySlappedId((cur) => (cur === capsuleId ? null : cur)), 450);
      playSound('slap', soundOn);
      if (movingToInbox) {
        pushToast('已解除关联并移回自由暂存区', { actionLabel: '撤销', onAction: undo, ms: 4000 });
      }
    },
    [activeInterview?.target_capsule_id, pushToast, soundOn, state.topics, undo]
  );

  const copyCapsuleToTopic = useCallback(
    (capsuleId: string, targetTopicId: string) => {
      const src = state.capsules.find((c) => c.capsule_id === capsuleId);
      if (!src) return;
      const targetTopic = state.topics.find((t) => t.topic_id === targetTopicId);
      if (targetTopic?.status === 'ARCHIVED') {
        playSound('shake', soundOn);
        pushToast('已归档，请先恢复', { ms: 3000 });
        return;
      }
      const tagMap = new Map(state.tags.map((t) => [t.tag_id, t.name]));
      const tagNames = src.tag_ids.map((id) => tagMap.get(id)).filter(Boolean) as string[];
      createCapsule({
        topicId: targetTopicId,
        content: src.raw_content,
        tagNames,
        sourceType: 'COPY',
        originCapsuleId: src.capsule_id,
        posX: targetTopicId === src.topic_id ? src.pos_x + 36 : undefined,
        posY: targetTopicId === src.topic_id ? src.pos_y + 36 : undefined,
      });
      pushToast('已复制副本', { ms: 2000 });
    },
    [createCapsule, pushToast, soundOn, state.capsules, state.tags, state.topics]
  );

  const trashCapsule = useCallback(
    (capsuleId: string) => {
      const now = nowString();
      commitWithUndo((prev) => {
        const cap = prev.capsules.find((c) => c.capsule_id === capsuleId);
        if (!cap) return prev;
        return {
          ...prev,
          capsules: prev.capsules.map((c) => (c.capsule_id === capsuleId ? { ...c, status: 'TRASHED', updated_at: now } : c)),
          links: prev.links.map((l) =>
            l.source_capsule_id === capsuleId || l.target_capsule_id === capsuleId
              ? { ...l, confirm_status: 'DISCONNECTED', updated_at: now }
              : l
          ),
          gaps: prev.gaps.map((g) => (g.anchor_capsule_ids.includes(capsuleId) ? { ...g, status: 'DISMISSED' } : g)),
          trash: [
            {
              trash_id: `trash-${Date.now()}`,
              entity_type: 'CAPSULE',
              entity_id: capsuleId,
              summary: cap.raw_content.slice(0, 40),
              origin_topic_id: cap.topic_id,
              deleted_at: now,
              expire_at: now,
              days_remaining: prev.pref.trash_retention_days,
            },
            ...prev.trash,
          ],
        };
      });
      if (activeInterview?.target_capsule_id === capsuleId) setActiveInterview(null);
      playSound('disconnect', soundOn);
      pushToast('已移入废纸篓', { actionLabel: '撤销', onAction: undo, ms: 4000 });
    },
    [activeInterview?.target_capsule_id, commitWithUndo, pushToast, soundOn, undo]
  );

  const restoreTrashItem = useCallback(
    (trashId: string) => {
      const item = state.trash.find((t) => t.trash_id === trashId);
      if (!item) return;
      if (item.entity_type === 'TOPIC') {
        restoreTopic(item.entity_id);
        return;
      }
      const originTopic = state.topics.find((t) => t.topic_id === item.origin_topic_id);
      const fellBackToInbox = !originTopic || originTopic.status === 'TRASHED' || originTopic.status === 'ARCHIVED';
      const destTopicId = fellBackToInbox ? 'TP-INBOX' : originTopic.topic_id;
      const now = nowString();

      commitWithUndo((prev) => ({
        ...prev,
        capsules: prev.capsules.map((c) =>
          c.capsule_id === item.entity_id ? { ...c, status: 'ACTIVE', topic_id: destTopicId, updated_at: now } : c
        ),
        trash: prev.trash.filter((t) => t.trash_id !== trashId),
      }));
      playSound('confirm', soundOn);
      pushToast(fellBackToInbox ? '已恢复至自由暂存区' : '已恢复', { ms: 2800 });
    },
    [commitWithUndo, pushToast, restoreTopic, soundOn, state.topics, state.trash]
  );

  const purgeTrashItem = useCallback(
    (trashId: string) => {
      commitWithUndo((prev) => {
        const item = prev.trash.find((t) => t.trash_id === trashId);
        if (!item) return prev;
        return {
          ...prev,
          trash: prev.trash.filter((t) => t.trash_id !== trashId),
          topics:
            item.entity_type === 'TOPIC'
              ? prev.topics.filter((t) => t.topic_id !== item.entity_id)
              : prev.topics,
          capsules:
            item.entity_type === 'CAPSULE'
              ? prev.capsules.filter((c) => c.capsule_id !== item.entity_id)
              : prev.capsules,
        };
      });
      playSound('disconnect', soundOn);
    },
    [commitWithUndo, soundOn]
  );

  const emptyTrash = useCallback(() => {
    commitWithUndo((prev) => {
      const trashedTopicIds = new Set(prev.trash.filter((t) => t.entity_type === 'TOPIC').map((t) => t.entity_id));
      const trashedCapIds = new Set(prev.trash.filter((t) => t.entity_type === 'CAPSULE').map((t) => t.entity_id));
      return {
        ...prev,
        trash: [],
        topics: prev.topics.filter((t) => !trashedTopicIds.has(t.topic_id)),
        capsules: prev.capsules.filter((c) => !trashedCapIds.has(c.capsule_id)),
      };
    });
    playSound('disconnect', soundOn);
    pushToast('废纸篓已清空', { ms: 2000 });
  }, [commitWithUndo, pushToast, soundOn]);

  // ---- Module 02: Logic Canvas (Manual Links, AI 关联, 查漏/采访, 拆解) ----

  const createManualLink = useCallback(
    (topicId: string, sourceId: string, targetId: string) => {
      if (sourceId === targetId) return;
      const dup = state.links.find(
        (l) =>
          l.topic_id === topicId &&
          l.source_capsule_id === sourceId &&
          l.target_capsule_id === targetId &&
          l.confirm_status !== 'DISCONNECTED'
      );
      if (dup) {
        playSound('shake', soundOn);
        return;
      }
      const linkId = nextCode('LK');
      const now = nowString();
      const defaultWord = state.relWords[1]?.label ?? state.relWords[0]?.label ?? '因此';
      commitWithUndo((prev) => ({
        ...prev,
        links: [
          ...prev.links,
          {
            link_id: linkId,
            topic_id: topicId,
            source_capsule_id: sourceId,
            target_capsule_id: targetId,
            relation_label: defaultWord,
            is_custom_word: false,
            origin_type: 'MANUAL',
            confirm_status: 'CONFIRMED',
            ai_batch_id: null,
            created_at: now,
            updated_at: now,
          },
        ],
      }));
      setRecentlySolidifiedId(linkId);
      window.setTimeout(() => setRecentlySolidifiedId((cur) => (cur === linkId ? null : cur)), 500);
      playSound('confirm', soundOn);
    },
    [commitWithUndo, soundOn, state.links, state.relWords]
  );

  const updateLinkLabel = useCallback(
    (linkId: string, label: string, isCustom: boolean) => {
      const clean = label.trim().slice(0, 12);
      if (!clean) return;
      const now = nowString();
      commitWithUndo((prev) => ({
        ...prev,
        links: prev.links.map((l) =>
          l.link_id === linkId
            ? { ...l, relation_label: clean, is_custom_word: isCustom, confirm_status: 'CONFIRMED', updated_at: now }
            : l
        ),
      }));
      setRecentlySolidifiedId(linkId);
      window.setTimeout(() => setRecentlySolidifiedId((cur) => (cur === linkId ? null : cur)), 500);
      playSound('confirm', soundOn);
    },
    [commitWithUndo, soundOn]
  );

  const confirmLink = useCallback(
    (linkId: string) => {
      const now = nowString();
      commitWithUndo((prev) => ({
        ...prev,
        links: prev.links.map((l) => (l.link_id === linkId ? { ...l, confirm_status: 'CONFIRMED', updated_at: now } : l)),
      }));
      setRecentlySolidifiedId(linkId);
      window.setTimeout(() => setRecentlySolidifiedId((cur) => (cur === linkId ? null : cur)), 500);
      playSound('confirm', soundOn);
    },
    [commitWithUndo, soundOn]
  );

  const confirmAllLinks = useCallback(
    (topicId: string) => {
      const now = nowString();
      commitWithUndo((prev) => ({
        ...prev,
        links: prev.links.map((l) =>
          l.topic_id === topicId && l.confirm_status === 'AI_SUGGESTED'
            ? { ...l, confirm_status: 'CONFIRMED', updated_at: now }
            : l
        ),
      }));
      playSound('confirm', soundOn);
    },
    [commitWithUndo, soundOn]
  );

  const disconnectLink = useCallback(
    (linkId: string) => {
      const now = nowString();
      commitWithUndo((prev) => ({
        ...prev,
        links: prev.links.map((l) => (l.link_id === linkId ? { ...l, confirm_status: 'DISCONNECTED', updated_at: now } : l)),
      }));
      playSound('disconnect', soundOn);
    },
    [commitWithUndo, soundOn]
  );

  const runAiLink = useCallback(
    (topicId: string) => {
      const topicCaps = state.capsules.filter((c) => c.topic_id === topicId && c.status === 'ACTIVE');
      if (topicCaps.length < 2) {
        playSound('shake', soundOn);
        pushToast('先贴几条灵感吧', { ms: 2600 });
        return;
      }

      ensureByokOrRun(async () => {
        setIsAiBusy(true);
        await new Promise((r) => setTimeout(r, 420));

        const snapId = `snap-${Date.now()}`;
        const now = nowString();

        setState((prev) => {
          const caps = prev.capsules.filter((c) => c.topic_id === topicId && c.status === 'ACTIVE');
          const beforePositions: Record<string, { x: number; y: number }> = {};
          caps.forEach((c) => {
            beforePositions[c.capsule_id] = { x: c.pos_x, y: c.pos_y };
          });

          const existingConfirmed = prev.links.filter(
            (l) => l.topic_id === topicId && l.confirm_status === 'CONFIRMED'
          );
          const existingPairs = new Set(
            prev.links
              .filter((l) => l.topic_id === topicId && l.confirm_status !== 'DISCONNECTED')
              .map((l) => `${l.source_capsule_id}->${l.target_capsule_id}`)
          );

          // Gentle tidy 2-column grid layout keeping reading flow clean
          const order = computeReadingOrder(caps, existingConfirmed);
          const orderedCaps = [...caps].sort(
            (a, b) => (order[a.capsule_id] ?? 999) - (order[b.capsule_id] ?? 999)
          );

          const rearrangedPos = new Map<string, { x: number; y: number }>();
          orderedCaps.forEach((c, i) => {
            const col = i % 2;
            const row = Math.floor(i / 2);
            rearrangedPos.set(c.capsule_id, {
              x: 72 + col * 344,
              y: 100 + row * 204,
            });
          });

          const suggestedLabels = ['进一步', '导致了', '换个角度', '举个例子', '因此'];
          const newLinks: Link[] = [];
          for (let i = 0; i < orderedCaps.length - 1; i++) {
            const src = orderedCaps[i];
            const tgt = orderedCaps[i + 1];
            const pairKey = `${src.capsule_id}->${tgt.capsule_id}`;
            if (!existingPairs.has(pairKey)) {
              newLinks.push({
                link_id: nextCode('LK'),
                topic_id: topicId,
                source_capsule_id: src.capsule_id,
                target_capsule_id: tgt.capsule_id,
                relation_label: suggestedLabels[i % suggestedLabels.length],
                is_custom_word: false,
                origin_type: 'AI_LINK',
                confirm_status: 'AI_SUGGESTED',
                ai_batch_id: snapId,
                created_at: now,
                updated_at: now,
              });
            }
          }

          // Proactively spot 1 logical gap if no open gap exists yet
          const hasOpenGap = prev.gaps.some((g) => g.topic_id === topicId && g.status === 'OPEN');
          const addedGaps: GapMark[] = [];
          if (!hasOpenGap && orderedCaps.length >= 2) {
            addedGaps.push({
              gap_id: `gap-${Date.now()}`,
              topic_id: topicId,
              anchor_type: 'BETWEEN_CAPSULES',
              anchor_capsule_ids: [orderedCaps[0].capsule_id, orderedCaps[1].capsule_id],
              gap_summary: '缺少具体生活事例',
              status: 'OPEN',
              ai_batch_id: snapId,
            });
          }

          setLayoutSnap({
            snap_id: snapId,
            topic_id: topicId,
            before_positions: beforePositions,
            added_link_ids: newLinks.map((l) => l.link_id),
            added_gap_ids: addedGaps.map((g) => g.gap_id),
            is_reverted: false,
          });
          setRecentlyGrownIds(newLinks.map((l) => l.link_id));
          window.setTimeout(() => setRecentlyGrownIds([]), 700);

          return {
            ...prev,
            capsules: prev.capsules.map((c) => {
              const p = rearrangedPos.get(c.capsule_id);
              return p ? { ...c, pos_x: p.x, pos_y: p.y } : c;
            }),
            links: [...prev.links, ...newLinks],
            gaps: [...prev.gaps, ...addedGaps],
          };
        });

        setIsAiBusy(false);
        playSound('grow', soundOn);
      });
    },
    [ensureByokOrRun, pushToast, soundOn, state.capsules]
  );

  const revertLastAiLink = useCallback(() => {
    if (!layoutSnap || layoutSnap.is_reverted) return;
    const snap = layoutSnap;
    setState((prev) => ({
      ...prev,
      capsules: prev.capsules.map((c) => {
        const oldPos = snap.before_positions[c.capsule_id];
        return oldPos ? { ...c, pos_x: oldPos.x, pos_y: oldPos.y } : c;
      }),
      links: prev.links.filter((l) => !snap.added_link_ids.includes(l.link_id)),
      gaps: prev.gaps.filter((g) => !snap.added_gap_ids.includes(g.gap_id)),
    }));
    setLayoutSnap(null);
    playSound('disconnect', soundOn);
  }, [layoutSnap, soundOn]);

  const runCheckGaps = useCallback(
    (topicId: string) => {
      const topicCaps = state.capsules.filter((c) => c.topic_id === topicId && c.status === 'ACTIVE');
      if (topicCaps.length === 0) {
        playSound('shake', soundOn);
        pushToast('先贴几条灵感吧', { ms: 2400 });
        return;
      }
      ensureByokOrRun(async () => {
        setIsAiBusy(true);
        await new Promise((r) => setTimeout(r, 380));
        setState((prev) => {
          const open = prev.gaps.filter((g) => g.topic_id === topicId && g.status === 'OPEN');
          if (open.length >= 2) return prev;
          const caps = prev.capsules.filter((c) => c.topic_id === topicId && c.status === 'ACTIVE');
          const gap: GapMark =
            open.length === 0 && caps.length >= 2
              ? {
                  gap_id: `gap-${Date.now()}`,
                  topic_id: topicId,
                  anchor_type: 'BETWEEN_CAPSULES',
                  anchor_capsule_ids: [caps[0].capsule_id, caps[1].capsule_id],
                  gap_summary: '缺少具体生活事例',
                  status: 'OPEN',
                  ai_batch_id: null,
                }
              : {
                  gap_id: `gap-${Date.now()}`,
                  topic_id: topicId,
                  anchor_type: 'ON_CAPSULE',
                  anchor_capsule_ids: [caps[caps.length - 1].capsule_id],
                  gap_summary: '观点可以补一个反差细节',
                  status: 'OPEN',
                  ai_batch_id: null,
                };
          return { ...prev, gaps: [...prev.gaps, gap] };
        });
        setIsAiBusy(false);
        playSound('grow', soundOn);
      });
    },
    [ensureByokOrRun, pushToast, soundOn, state.capsules]
  );

  const dismissGap = useCallback(
    (gapId: string) => {
      setState((prev) => ({
        ...prev,
        gaps: prev.gaps.map((g) => (g.gap_id === gapId ? { ...g, status: 'DISMISSED' } : g)),
      }));
      playSound('tick', soundOn);
    },
    [soundOn]
  );

  const startInterview = useCallback(
    (topicId: string, targetCapsuleId: string, gapId: string | null = null) => {
      ensureByokOrRun(() => {
        const questionPool = [
          '能举一个最近让你突然意识到「离开 AI 居然写不顺了」的具体瞬间吗？',
          '当时那一刻，你最卡壳的是开头、逻辑顺序，还是措辞？',
          '如果不靠工具润色，你原本想对听众脱口而出的那句大实话是什么？',
        ];
        const session: InterviewSession = {
          interview_id: nextCode('IV'),
          topic_id: topicId,
          gap_id: gapId,
          target_capsule_id: targetCapsuleId,
          status: 'ACTIVE',
          round_count: 0,
          turns: [
            {
              turn_id: `turn-${Date.now()}`,
              round_no: 1,
              question_text: questionPool[0],
              answer_text: null,
              generated_capsule_id: null,
              turn_status: 'ASKING',
            },
          ],
        };
        setActiveInterview(session);
        playSound('tick', soundOn);
      });
    },
    [ensureByokOrRun, soundOn]
  );

  const switchInterviewQuestion = useCallback(() => {
    if (!activeInterview) return;
    const altQuestions = [
      '有没有哪一次你把 AI 改好的文字发出去，回头看却觉得完全不像自己？',
      '如果只用一句大白话向朋友吐槽这件事，你会怎么开头？',
      '你觉得「工具辅助」和「工具代笔」之间的分界线具体在哪里？',
    ];
    const nextIdx = activeInterview.turns.length % altQuestions.length;
    setActiveInterview((prev) => {
      if (!prev) return null;
      const updated = prev.turns.map((t, i) =>
        i === prev.turns.length - 1 ? { ...t, turn_status: 'SKIPPED' as const } : t
      );
      return {
        ...prev,
        turns: [
          ...updated,
          {
            turn_id: `turn-${Date.now()}`,
            round_no: prev.round_count + 1,
            question_text: altQuestions[nextIdx],
            answer_text: null,
            generated_capsule_id: null,
            turn_status: 'ASKING',
          },
        ],
      };
    });
    playSound('tick', soundOn);
  }, [activeInterview, soundOn]);

  const submitInterviewAnswer = useCallback(
    (answerText: string) => {
      const trimmed = answerText.trim();
      if (!trimmed || !activeInterview) return;
      const targetCap = state.capsules.find((c) => c.capsule_id === activeInterview.target_capsule_id);
      const posX = (targetCap?.pos_x ?? 180) + 170;
      const posY = (targetCap?.pos_y ?? 140) + 90;

      const newCapId = createCapsule({
        topicId: activeInterview.topic_id,
        content: trimmed,
        tagNames: ['真实事例'],
        sourceType: 'INTERVIEW',
        posX,
        posY,
      });

      if (newCapId) {
        const now = nowString();
        setState((prev) => ({
          ...prev,
          links: [
            ...prev.links,
            {
              link_id: nextCode('LK'),
              topic_id: activeInterview.topic_id,
              source_capsule_id: activeInterview.target_capsule_id,
              target_capsule_id: newCapId,
              relation_label: '举个例子',
              is_custom_word: false,
              origin_type: 'INTERVIEW_FILL',
              confirm_status: 'CONFIRMED',
              ai_batch_id: null,
              created_at: now,
              updated_at: now,
            },
          ],
          gaps: activeInterview.gap_id
            ? prev.gaps.map((g) => (g.gap_id === activeInterview.gap_id ? { ...g, status: 'RESOLVED' } : g))
            : prev.gaps,
        }));

        const nextRound = activeInterview.round_count + 1;
        if (nextRound >= 5) {
          setActiveInterview(null);
          pushToast('已贴入画布', { ms: 2000 });
        } else {
          const followUps = [
            '这个画面很有代入感。那一刻之后，这件事改变了你的什么习惯？',
            '顺着这个感受往下说，你希望读者读完后最先产生哪种共鸣？',
            '还有没有另一个角度想顺手补进来？没有的话直接关闭气泡就好。',
          ];
          setActiveInterview((prev) => {
            if (!prev) return null;
            const updatedTurns = prev.turns.map((t, i) =>
              i === prev.turns.length - 1
                ? { ...t, answer_text: trimmed, generated_capsule_id: newCapId, turn_status: 'ANSWERED' as const }
                : t
            );
            return {
              ...prev,
              target_capsule_id: newCapId,
              round_count: nextRound,
              turns: [
                ...updatedTurns,
                {
                  turn_id: `turn-${Date.now()}`,
                  round_no: nextRound + 1,
                  question_text: followUps[(nextRound - 1) % followUps.length],
                  answer_text: null,
                  generated_capsule_id: null,
                  turn_status: 'ASKING',
                },
              ],
            };
          });
        }
      }
    },
    [activeInterview, createCapsule, pushToast, state.capsules]
  );

  const openSplitPreview = useCallback(
    (capsuleId: string) => {
      const cap = state.capsules.find((c) => c.capsule_id === capsuleId);
      if (!cap || cap.char_count <= 80) return;
      ensureByokOrRun(async () => {
        setIsAiBusy(true);
        await new Promise((r) => setTimeout(r, 340));
        // Split by Chinese sentence punctuation cleanly while preserving author's wording
        const parts = cap.raw_content
          .split(/[；。！？]/)
          .map((s) => s.trim())
          .filter((s) => s.length >= 6);
        const drafts =
          parts.length >= 2
            ? parts.slice(0, 4).map((p, idx) => ({
                id: `draft-${idx}`,
                suggested_text: `${p}。`,
                suggested_tags: idx === 0 ? ['写作手感'] : ['AI依赖'],
              }))
            : [
                { id: 'draft-0', suggested_text: cap.raw_content.slice(0, Math.ceil(cap.raw_content.length / 2)), suggested_tags: ['写作手感'] },
                { id: 'draft-1', suggested_text: cap.raw_content.slice(Math.ceil(cap.raw_content.length / 2)), suggested_tags: ['AI依赖'] },
              ];
        setSplitPreview({
          preview_id: `split-${Date.now()}`,
          parent_capsule_id: capsuleId,
          draft_items: drafts,
          status: 'PREVIEWING',
        });
        setIsAiBusy(false);
        playSound('tick', soundOn);
      });
    },
    [ensureByokOrRun, soundOn, state.capsules]
  );

  const confirmSplitPreview = useCallback(
    (items: SplitPreview['draft_items']) => {
      if (!splitPreview) return;
      const parent = state.capsules.find((c) => c.capsule_id === splitPreview.parent_capsule_id);
      if (!parent) return;
      items.forEach((item, idx) => {
        if (!item.suggested_text.trim()) return;
        createCapsule({
          topicId: parent.topic_id,
          content: item.suggested_text,
          tagNames: item.suggested_tags,
          sourceType: 'SPLIT',
          originCapsuleId: parent.capsule_id,
          posX: parent.pos_x + 320,
          posY: parent.pos_y + idx * 140 - 40,
        });
      });
      setSplitPreview(null);
      pushToast('已拆解，母胶囊原话已保留', { ms: 2600 });
    },
    [createCapsule, pushToast, splitPreview, state.capsules]
  );

  // ---- Module 03: Article Workbench (3-Tier Cache, Dual Color, Dual View, AV Snapshots) ----

  const generateArticle = useCallback(
    (topicId: string, opts?: { confirmUnconfirmedFirst?: boolean; tier?: StyleTier }) => {
      const topic = state.topics.find((t) => t.topic_id === topicId);
      const topicCaps = state.capsules.filter((c) => c.topic_id === topicId && c.status === 'ACTIVE');
      if (!topic || topicCaps.length === 0) {
        playSound('shake', soundOn);
        pushToast('先在画布贴几条灵感再生成', { ms: 2600 });
        return;
      }

      ensureByokOrRun(async () => {
        const tier = opts?.tier ?? state.articles[topicId]?.active_style ?? 'LIGHT_SMOOTH';
        const now = nowString();

        // Optionally confirm all dashed links first
        let effectiveLinks = state.links.filter((l) => l.topic_id === topicId);
        if (opts?.confirmUnconfirmedFirst) {
          effectiveLinks = effectiveLinks.map((l) =>
            l.confirm_status === 'AI_SUGGESTED' ? { ...l, confirm_status: 'CONFIRMED', updated_at: now } : l
          );
          setState((prev) => ({
            ...prev,
            links: prev.links.map((l) =>
              l.topic_id === topicId && l.confirm_status === 'AI_SUGGESTED'
                ? { ...l, confirm_status: 'CONFIRMED', updated_at: now }
                : l
            ),
          }));
        }

        const fp = computeGraphFingerprint(topicCaps, effectiveLinks);
        const existingDoc = state.articles[topicId];

        // Trigger sequential synthesis glow across canvas cards in reading_order
        const order = computeReadingOrder(topicCaps, effectiveLinks);
        const orderedIds = [...topicCaps]
          .sort((a, b) => (order[a.capsule_id] ?? 999) - (order[b.capsule_id] ?? 999))
          .map((c) => c.capsule_id);
        setSynthesizingCapsuleIds(orderedIds);

        setState((prev) => ({
          ...prev,
          articles: {
            ...prev.articles,
            [topicId]: {
              ...(prev.articles[topicId] ?? {
                doc_id: `doc-${topicId}`,
                topic_id: topicId,
                view_mode: 'PREVIEW',
                highlight_enabled: true,
                graph_fingerprint: '',
                is_user_refined: false,
                spans: [],
                plain_markdown: '',
                updated_at: now,
              }),
              doc_status: 'GENERATING',
              active_style: tier,
            },
          },
        }));

        const spans = await synthesizeArticleSpans(topic.title, topicCaps, effectiveLinks, tier, state.llmConfig);
        const plain = spansToPlainMarkdown(spans);

        setState((prev) => {
          const curDoc = prev.articles[topicId];
          let nextVersions = prev.versions;

          // Auto-save AV snapshot ONLY when regenerating over existing changed graph or user-refined draft (NUM-01)
          if (curDoc && curDoc.spans.length > 0 && (curDoc.graph_fingerprint !== fp || curDoc.is_user_refined)) {
            const stats = computeArticleStats(curDoc.spans);
            const av: ArticleVersion = {
              version_id: nextCode('AV'),
              topic_id: topicId,
              trigger_reason: curDoc.is_user_refined ? 'OVERWRITE_REFINED' : 'GRAPH_REGEN',
              style_tier: curDoc.active_style,
              graph_fingerprint: curDoc.graph_fingerprint,
              spans: curDoc.spans,
              plain_markdown: curDoc.plain_markdown,
              summary_excerpt: curDoc.plain_markdown.replace(/\s+/g, ' ').trim().slice(0, 40),
              user_origin_ratio: stats.ratio,
              created_at: now,
            };
            const topicVersions = [av, ...prev.versions.filter((v) => v.topic_id === topicId)].slice(0, 20);
            nextVersions = [...topicVersions, ...prev.versions.filter((v) => v.topic_id !== topicId)];
          }

          const cacheEntry = {
            cache_id: `cache-${topicId}-${tier}-${Date.now()}`,
            topic_id: topicId,
            graph_fingerprint: fp,
            style_tier: tier,
            spans,
            plain_markdown: plain,
            is_user_refined: false,
            hit_count: 1,
            cached_at: now,
          };

          const filteredCaches = prev.styleCaches.filter(
            (c) => !(c.topic_id === topicId && c.graph_fingerprint === fp && c.style_tier === tier)
          );

          return {
            ...prev,
            versions: nextVersions,
            styleCaches: [...filteredCaches, cacheEntry],
            articles: {
              ...prev.articles,
              [topicId]: {
                doc_id: `doc-${topicId}`,
                topic_id: topicId,
                doc_status: 'READY',
                active_style: tier,
                view_mode: existingDoc?.view_mode ?? 'PREVIEW',
                highlight_enabled: existingDoc?.highlight_enabled ?? true,
                graph_fingerprint: fp,
                is_user_refined: false,
                spans,
                plain_markdown: plain,
                updated_at: now,
              },
            },
          };
        });

        setSynthesizingCapsuleIds([]);
        playSound('synthesize', soundOn);
      });
    },
    [ensureByokOrRun, pushToast, soundOn, state.articles, state.capsules, state.links, state.llmConfig, state.topics]
  );

  const switchArticleStyle = useCallback(
    (topicId: string, tier: StyleTier) => {
      const doc = state.articles[topicId];
      if (!doc || doc.active_style === tier) return;
      playSound('tick', soundOn);

      // Check local 3-tier cache under same fingerprint (0 API cost, 0 AV snapshot)
      const hit = state.styleCaches.find(
        (c) => c.topic_id === topicId && c.graph_fingerprint === doc.graph_fingerprint && c.style_tier === tier
      );
      if (hit) {
        setState((prev) => ({
          ...prev,
          styleCaches: prev.styleCaches.map((c) =>
            c.cache_id === hit.cache_id ? { ...c, hit_count: c.hit_count + 1 } : c
          ),
          articles: {
            ...prev.articles,
            [topicId]: {
              ...prev.articles[topicId],
              active_style: tier,
              spans: hit.spans,
              plain_markdown: hit.plain_markdown,
              is_user_refined: hit.is_user_refined,
            },
          },
        }));
        return;
      }

      if (doc.doc_status === 'READ_ONLY') {
        pushToast('已归档主题仅可查看已缓存档位', { ms: 2400 });
        return;
      }

      // Cache miss -> generate and cache for this tier without spawning AV snapshot
      ensureByokOrRun(async () => {
        const topic = state.topics.find((t) => t.topic_id === topicId);
        const topicCaps = state.capsules.filter((c) => c.topic_id === topicId && c.status === 'ACTIVE');
        const topicLinks = state.links.filter((l) => l.topic_id === topicId);
        if (!topic) return;

        setState((prev) => ({
          ...prev,
          articles: {
            ...prev.articles,
            [topicId]: { ...prev.articles[topicId], doc_status: 'GENERATING', active_style: tier },
          },
        }));

        const spans = await synthesizeArticleSpans(topic.title, topicCaps, topicLinks, tier, state.llmConfig);
        const plain = spansToPlainMarkdown(spans);
        const now = nowString();

        setState((prev) => {
          const fp = prev.articles[topicId].graph_fingerprint;
          return {
            ...prev,
            styleCaches: [
              ...prev.styleCaches,
              {
                cache_id: `cache-${topicId}-${tier}-${Date.now()}`,
                topic_id: topicId,
                graph_fingerprint: fp,
                style_tier: tier,
                spans,
                plain_markdown: plain,
                is_user_refined: false,
                hit_count: 1,
                cached_at: now,
              },
            ],
            articles: {
              ...prev.articles,
              [topicId]: {
                ...prev.articles[topicId],
                doc_status: 'READY',
                active_style: tier,
                spans,
                plain_markdown: plain,
                updated_at: now,
              },
            },
          };
        });
        playSound('confirm', soundOn);
      });
    },
    [ensureByokOrRun, pushToast, soundOn, state.articles, state.capsules, state.links, state.llmConfig, state.styleCaches, state.topics]
  );

  const setArticleViewMode = useCallback(
    (topicId: string, viewMode: ViewMode) => {
      playSound('tick', soundOn);
      setState((prev) => ({
        ...prev,
        articles: {
          ...prev.articles,
          [topicId]: { ...prev.articles[topicId], view_mode: viewMode },
        },
      }));
    },
    [soundOn]
  );

  const toggleArticleHighlight = useCallback(
    (topicId: string) => {
      playSound('tick', soundOn);
      setState((prev) => ({
        ...prev,
        articles: {
          ...prev.articles,
          [topicId]: { ...prev.articles[topicId], highlight_enabled: !prev.articles[topicId].highlight_enabled },
        },
      }));
    },
    [soundOn]
  );

  const refineSpan = useCallback(
    async (topicId: string, spanId: string, action: RefineActionType | 'CUSTOM', customInstruction?: string) => {
      const doc = state.articles[topicId];
      if (!doc) return;
      const target = doc.spans.find((s) => s.span_id === spanId);
      if (!target) return;

      const applySpans = (nextSpans: TextSpan[]) => {
        const plain = spansToPlainMarkdown(nextSpans);
        const now = nowString();
        commitWithUndo((prev) => {
          const cur = prev.articles[topicId];
          return {
            ...prev,
            styleCaches: prev.styleCaches.map((c) =>
              c.topic_id === topicId && c.graph_fingerprint === cur.graph_fingerprint && c.style_tier === cur.active_style
                ? { ...c, spans: nextSpans, plain_markdown: plain, is_user_refined: true }
                : c
            ),
            articles: {
              ...prev.articles,
              [topicId]: { ...cur, doc_status: 'READY', spans: nextSpans, plain_markdown: plain, is_user_refined: true, updated_at: now },
            },
          };
        });
      };

      if (action === 'DELETE_BRIDGE') {
        applySpans(doc.spans.filter((s) => s.span_id !== spanId));
        playSound('disconnect', soundOn);
        return;
      }

      if (action === 'RESTORE_RAW') {
        const cap = state.capsules.find((c) => c.capsule_id === target.source_capsule_id);
        if (!cap) return;
        applySpans(
          doc.spans.map((s) =>
            s.span_id === spanId ? { ...s, content: cap.raw_content, origin_type: 'USER_RAW' } : s
          )
        );
        playSound('confirm', soundOn);
        return;
      }

      ensureByokOrRun(async () => {
        setState((prev) => ({
          ...prev,
          articles: { ...prev.articles, [topicId]: { ...prev.articles[topicId], doc_status: 'REFINING' } },
        }));
        const nextText = await refineSelectedText(target.content, action, customInstruction, state.llmConfig);
        applySpans(
          doc.spans.map((s) =>
            s.span_id === spanId
              ? { ...s, content: nextText, origin_type: s.origin_type === 'AI_BRIDGE' ? 'AI_BRIDGE' : 'USER_EDITED' }
              : s
          )
        );
        playSound('confirm', soundOn);
      });
    },
    [commitWithUndo, ensureByokOrRun, soundOn, state.articles, state.capsules, state.llmConfig]
  );

  // Source mode direct edit -> preserves untouched spans and marks modified text as USER_EDITED (NUM-02)
  const updateArticleFromSource = useCallback((topicId: string, nextMarkdown: string) => {
    setState((prev) => {
      const cur = prev.articles[topicId];
      if (!cur || cur.plain_markdown === nextMarkdown) return prev;

      // Keep matching spans from original where exact substring still aligns, mark new/edited chunks as USER_EDITED
      const nextSpans: TextSpan[] = [];
      let cursor = 0;
      let seq = 1;
      for (const sp of cur.spans) {
        const idx = nextMarkdown.indexOf(sp.content, cursor);
        if (idx !== -1) {
          if (idx > cursor) {
            nextSpans.push({
              span_id: `sp-edit-${seq}-${Date.now().toString(36)}`,
              seq_no: seq++,
              content: nextMarkdown.slice(cursor, idx),
              origin_type: 'USER_EDITED',
              source_capsule_id: null,
            });
          }
          nextSpans.push({ ...sp, seq_no: seq++ });
          cursor = idx + sp.content.length;
        }
      }
      if (cursor < nextMarkdown.length) {
        nextSpans.push({
          span_id: `sp-edit-tail-${Date.now().toString(36)}`,
          seq_no: seq++,
          content: nextMarkdown.slice(cursor),
          origin_type: 'USER_EDITED',
          source_capsule_id: null,
        });
      }

      const now = nowString();
      return {
        ...prev,
        styleCaches: prev.styleCaches.map((c) =>
          c.topic_id === topicId && c.graph_fingerprint === cur.graph_fingerprint && c.style_tier === cur.active_style
            ? { ...c, spans: nextSpans, plain_markdown: nextMarkdown, is_user_refined: true }
            : c
        ),
        articles: {
          ...prev.articles,
          [topicId]: {
            ...cur,
            spans: nextSpans,
            plain_markdown: nextMarkdown,
            is_user_refined: true,
            updated_at: now,
          },
        },
      };
    });
  }, []);

  const restoreArticleVersion = useCallback(
    (topicId: string, versionId: string) => {
      const target = state.versions.find((v) => v.version_id === versionId);
      if (!target) return;
      const now = nowString();

      commitWithUndo((prev) => {
        const cur = prev.articles[topicId];
        let nextVersions = prev.versions;
        if (cur && cur.spans.length > 0) {
          const stats = computeArticleStats(cur.spans);
          const guardAv: ArticleVersion = {
            version_id: nextCode('AV'),
            topic_id: topicId,
            trigger_reason: 'PRE_RESTORE_GUARD',
            style_tier: cur.active_style,
            graph_fingerprint: cur.graph_fingerprint,
            spans: cur.spans,
            plain_markdown: cur.plain_markdown,
            summary_excerpt: cur.plain_markdown.replace(/\s+/g, ' ').trim().slice(0, 40),
            user_origin_ratio: stats.ratio,
            created_at: now,
          };
          nextVersions = [guardAv, ...prev.versions].slice(0, 20);
        }

        return {
          ...prev,
          versions: nextVersions,
          articles: {
            ...prev.articles,
            [topicId]: {
              ...cur,
              doc_status: 'READY',
              active_style: target.style_tier,
              graph_fingerprint: target.graph_fingerprint,
              spans: target.spans,
              plain_markdown: target.plain_markdown,
              is_user_refined: true,
              updated_at: now,
            },
          },
        };
      });

      playSound('confirm', soundOn);
      pushToast('已恢复版本', { actionLabel: '撤销', onAction: undo, ms: 4000 });
    },
    [commitWithUndo, pushToast, soundOn, state.versions, undo]
  );

  // ---- Module 04: Settings & BYOK ----

  const saveAndTestByok = useCallback(
    async (baseUrl: string, modelName: string, apiKeyInput: string, continuePending = false) => {
      const effectiveKey = apiKeyInput.trim() || state.llmConfig.runtime_api_key || state.llmConfig.api_key_masked;
      const res = await testByokConnection(baseUrl, modelName, effectiveKey, state.pref.api_timeout_sec);
      const now = nowString();

      if (!res.ok) {
        setState((prev) => ({
          ...prev,
          llmConfig: {
            ...prev.llmConfig,
            base_url: baseUrl.trim(),
            model_name: modelName.trim(),
            conn_status: res.error?.includes('无效') ? 'AUTH_FAILED' : 'UNREACHABLE',
            last_tested_at: now,
            last_latency_ms: null,
          },
        }));
        playSound('shake', soundOn);
        return res;
      }

      setState((prev) => ({
        ...prev,
        llmConfig: {
          config_id: 'default',
          provider_name: inferProviderName(baseUrl),
          base_url: baseUrl.trim().replace(/\/+$/, ''),
          model_name: modelName.trim(),
          keychain_ref: 'iw.byok.default',
          api_key_masked: maskApiKey(effectiveKey),
          runtime_api_key: apiKeyInput.trim() || prev.llmConfig.runtime_api_key,
          conn_status: 'CONNECTED',
          last_tested_at: now,
          last_latency_ms: res.latencyMs,
        },
      }));
      playSound('confirm', soundOn);

      if (continuePending) {
        window.setTimeout(() => {
          setByokOverlayOpen(false);
          const fn = pendingAiActionRef.current;
          pendingAiActionRef.current = null;
          fn?.();
        }, 260);
      }
      return res;
    },
    [soundOn, state.llmConfig.api_key_masked, state.llmConfig.runtime_api_key, state.pref.api_timeout_sec]
  );

  const clearByok = useCallback(() => {
    setState((prev) => ({
      ...prev,
      llmConfig: {
        config_id: 'default',
        provider_name: '',
        base_url: '',
        model_name: '',
        keychain_ref: '',
        api_key_masked: '',
        conn_status: 'UNCONFIGURED',
        last_tested_at: null,
        last_latency_ms: null,
      },
    }));
    playSound('disconnect', soundOn);
    pushToast('已清空模型配置', { ms: 2200 });
  }, [pushToast, soundOn]);

  const addRelWord = useCallback(
    (label: string) => {
      const clean = label.trim().slice(0, 12);
      if (!clean) return false;
      if (state.relWords.length >= 30) {
        pushToast('关系词最多保留 30 条', { ms: 2400 });
        return false;
      }
      if (state.relWords.some((w) => w.label === clean)) {
        playSound('shake', soundOn);
        pushToast('该关系词已存在', { ms: 2000 });
        return false;
      }
      setState((prev) => ({
        ...prev,
        relWords: [
          ...prev.relWords,
          { word_id: nextCode('RW'), label: clean, sort_order: prev.relWords.length + 1, is_builtin: false },
        ],
      }));
      playSound('slap', soundOn);
      return true;
    },
    [pushToast, soundOn, state.relWords]
  );

  const deleteRelWord = useCallback(
    (wordId: string) => {
      if (state.relWords.length <= 1) return;
      setState((prev) => ({
        ...prev,
        relWords: prev.relWords
          .filter((w) => w.word_id !== wordId)
          .map((w, idx) => ({ ...w, sort_order: idx + 1 })),
      }));
      playSound('disconnect', soundOn);
    },
    [soundOn, state.relWords.length]
  );

  const reorderRelWords = useCallback(
    (fromIdx: number, toIdx: number) => {
      if (fromIdx === toIdx) return;
      setState((prev) => {
        const list = [...prev.relWords];
        const [moved] = list.splice(fromIdx, 1);
        list.splice(toIdx, 0, moved);
        return {
          ...prev,
          relWords: list.map((w, idx) => ({ ...w, sort_order: idx + 1 })),
        };
      });
      playSound('tick', soundOn);
    },
    [soundOn]
  );

  const resetRelWords = useCallback(() => {
    setState((prev) => ({
      ...prev,
      relWords: BUILTIN_REL_WORDS.map((w) => ({ ...w })),
    }));
    playSound('confirm', soundOn);
    pushToast('已恢复默认关系词', { ms: 2200 });
  }, [pushToast, soundOn]);

  const updatePref = useCallback((patch: Partial<WorkspaceState['pref']>) => {
    setState((prev) => ({ ...prev, pref: { ...prev.pref, ...patch } }));
  }, []);

  const setActiveTopic = useCallback((topicId: string) => {
    setActiveInterview(null);
    setSplitPreview(null);
    setState((prev) => ({ ...prev, activeTopicId: topicId }));
  }, []);

  return {
    theme,
    setTheme,
    state,
    toasts,
    pushToast,
    undo,
    canUndo: undoStack.length > 0,
    loadPreset,
    layoutSnap,
    activeInterview,
    setActiveInterview,
    splitPreview,
    setSplitPreview,
    recentlySlappedId,
    recentlySolidifiedId,
    recentlyGrownIds,
    synthesizingCapsuleIds,
    isAiBusy,
    byokOverlayOpen,
    setByokOverlayOpen,
    cancelByokPending: () => {
      pendingAiActionRef.current = null;
      setByokOverlayOpen(false);
    },
    setActiveTopic,
    createTopic,
    renameTopic,
    archiveTopic,
    restoreTopic,
    trashTopic,
    createCapsule,
    updateCapsule,
    moveCapsulePosition,
    moveCapsuleToTopic,
    copyCapsuleToTopic,
    trashCapsule,
    restoreTrashItem,
    purgeTrashItem,
    emptyTrash,
    createManualLink,
    updateLinkLabel,
    confirmLink,
    confirmAllLinks,
    disconnectLink,
    runAiLink,
    revertLastAiLink,
    runCheckGaps,
    dismissGap,
    startInterview,
    switchInterviewQuestion,
    submitInterviewAnswer,
    openSplitPreview,
    confirmSplitPreview,
    generateArticle,
    switchArticleStyle,
    setArticleViewMode,
    toggleArticleHighlight,
    refineSpan,
    updateArticleFromSource,
    restoreArticleVersion,
    saveAndTestByok,
    clearByok,
    addRelWord,
    deleteRelWord,
    reorderRelWords,
    resetRelWords,
    updatePref,
  };
}

export type AppStore = ReturnType<typeof useAppStore>;
