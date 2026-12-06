import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Download,
  Eye,
  Sparkles,
  History,
  Loader2,
  Maximize2,
  Minimize2,
  Palette,
  RefreshCw,
  RotateCcw,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import type { FuWriteStore } from '../store/useFuWriteStore';
import type { StyleTier, TextSpan, Topic } from '../types/domain';
import { computeArticleStats, computeGraphFingerprint, getParticipatingCapsules } from '../utils/graph';
import { CopilotSprite } from './CopilotSprite';
import { MarkdownSpanPreview, type TextCharRange } from './MarkdownSpanPreview';
import { playSound } from '../utils/sound';

const STYLE_TIERS: Array<{ key: StyleTier; label: string }> = [
  { key: 'CONCAT_ONLY', label: '轻度顺句' },
  { key: 'LIGHT_SMOOTH', label: '输出段落' },
  { key: 'FORMAL_ARTICLE', label: '输出文章' },
];

function formatTagLine(tagNames: string[]): string {
  return tagNames.map((t) => `#${t}`).join(' ');
}

function withTrailingTagLine(body: string, tagNames: string[]): string {
  if (tagNames.length === 0) return body;
  const tagLine = formatTagLine(tagNames);
  const trimmedEnd = body.replace(/\s+$/, '');
  if (!trimmedEnd) return tagLine;
  const lines = trimmedEnd.split('\n');
  if (lines[lines.length - 1].trim() === tagLine) return trimmedEnd;
  return `${trimmedEnd}\n\n${tagLine}`;
}

function stripTrailingTagLine(source: string, tagNames: string[]): string {
  if (tagNames.length === 0) return source;
  const trimmedEnd = source.replace(/\s+$/, '');
  if (!trimmedEnd) return '';
  const lines = trimmedEnd.split('\n');
  const last = lines[lines.length - 1].trim();
  const expected = formatTagLine(tagNames);
  if (last === expected || /^#[^\s#]+(?:\s+#[^\s#]+)*$/.test(last)) {
    lines.pop();
    return lines.join('\n').replace(/\s+$/, '');
  }
  return source;
}

interface ArticleWorkbenchProps {
  store: FuWriteStore;
  topic: Topic;
  branchPromptOpen: boolean;
  onCloseBranchPrompt: () => void;
  onTriggerGenerate: (forceRegen: boolean) => void;
  onConfirmBranchGenerate: (confirmAllFirst: boolean) => void;
}

/**
 * F005 + F006 Article Workbench:
 * - Strictly fixed 240px <-> 540px dual-width (zero free-drag resizer)
 * - 3-tier StyleCache zero-cost instant switch + stale graph subtle pill
 * - Cross-line highlight + frosted glass single-span spotlight + zero-occlusion minimal RefineCapsule
 * - Preview double-click inline edit + 500ms debounced Source view with auto-flush
 * - Anchored VersionPopover (with top caret, outside scroll container) + WYSIWYG Copy & Native .md Export
 */
export const ArticleWorkbench: React.FC<ArticleWorkbenchProps> = ({
  store,
  topic,
  branchPromptOpen,
  onCloseBranchPrompt,
  onTriggerGenerate,
  onConfirmBranchGenerate,
}) => {
  // Setting「成文区自动展开」(default OFF): on topic entry expand only when ON and the topic already has generated text
  const shouldAutoExpandOnEntry = (topicId: string): boolean => {
    if (!store.state.appPref.auto_expand_article) return false;
    const d = store.state.articleDocs.find((x) => x.topic_id === topicId);
    return Boolean(d && d.plain_markdown.trim().length > 0);
  };
  const [compactCollapsed, setCompactCollapsed] = useState(() => !shouldAutoExpandOnEntry(topic.topic_id));
  const [focusedSpanId, setFocusedSpanId] = useState<string | null>(null);
  const [focusedRange, setFocusedRange] = useState<TextCharRange | null>(null);
  const [editingSpanId, setEditingSpanId] = useState<string | null>(null);
  const [inlineDraft, setInlineDraft] = useState('');
  const [refineInput, setRefineInput] = useState('');
  const [sourceRefOpen, setSourceRefOpen] = useState(false);
  const [flashedSpanId, setFlashedSpanId] = useState<string | null>(null);
  const [flashedRange, setFlashedRange] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [confirmClearHistory, setConfirmClearHistory] = useState(false);

  // Source view local draft + 500ms debounce timer
  const [sourceDraft, setSourceDraft] = useState('');
  const dirtySourceRef = useRef(false);
  const debounceRef = useRef<number | null>(null);
  const clickTimerRef = useRef<number | null>(null);
  const justDraggedRef = useRef(false);
  const refineInputRef = useRef<HTMLInputElement>(null);
  const historyWrapRef = useRef<HTMLDivElement>(null);

  const isArchived = topic.status === 'ARCHIVED';
  const isGenerating =
    store.state.aiBusyTopicId === topic.topic_id && store.state.aiBusyKind === 'article';
  const isRefining =
    store.state.aiBusyTopicId === topic.topic_id && store.state.aiBusyKind === 'refine';

  const topicCapsules = useMemo(
    () =>
      store.state.capsules.filter(
        (c) => c.topic_id === topic.topic_id && c.status === 'ACTIVE' && !c.is_folded_origin
      ),
    [store.state.capsules, topic.topic_id]
  );

  const topicLinks = useMemo(
    () =>
      store.state.links.filter(
        (l) => l.topic_id === topic.topic_id && l.confirm_status !== 'DISCONNECTED'
      ),
    [store.state.links, topic.topic_id]
  );

  const confirmedLinkCount = useMemo(
    () => topicLinks.filter((l) => l.confirm_status === 'CONFIRMED').length,
    [topicLinks]
  );

  const canGenerateArticle =
    !isArchived &&
    (topicCapsules.length === 1 || (topicCapsules.length >= 2 && confirmedLinkCount >= 1));

  const doc = useMemo(
    () => store.state.articleDocs.find((d) => d.topic_id === topic.topic_id) ?? null,
    [store.state.articleDocs, topic.topic_id]
  );

  const hasArticle = Boolean(doc && doc.plain_markdown.trim().length > 0);
  const liveFingerprint = useMemo(
    () => computeGraphFingerprint(topicCapsules, topicLinks),
    [topicCapsules, topicLinks]
  );
  const isGraphStale =
    hasArticle && !isArchived && Boolean(doc?.graph_fingerprint) && doc?.graph_fingerprint !== liveFingerprint;

  const topicVersions = useMemo(
    () => store.state.articleVersions.filter((v) => v.topic_id === topic.topic_id),
    [store.state.articleVersions, topic.topic_id]
  );

  const cachedTiers = useMemo(() => {
    const fp = isArchived ? doc?.graph_fingerprint ?? '' : liveFingerprint;
    const set = new Set<StyleTier>();
    for (const c of store.state.styleCaches) {
      if (c.topic_id === topic.topic_id && c.graph_fingerprint === fp) {
        set.add(c.style_tier);
      }
    }
    return set;
  }, [doc?.graph_fingerprint, isArchived, liveFingerprint, store.state.styleCaches, topic.topic_id]);

  const participatingTagNames = useMemo(() => {
    const part = getParticipatingCapsules(topicCapsules, topicLinks);
    const sourceCaps = part.length > 0 ? part : topicCapsules;
    const tagById = new Map(store.state.tags.map((t) => [t.tag_id, t.name]));
    const seen = new Set<string>();
    const names: string[] = [];
    for (const cap of sourceCaps) {
      for (const tid of cap.tag_ids) {
        const name = tagById.get(tid);
        if (name && !seen.has(name)) {
          seen.add(name);
          names.push(name);
        }
      }
    }
    return names;
  }, [store.state.tags, topicCapsules, topicLinks]);

  // Flush pending 500ms source edit immediately when switching view/topic/copy/export
  const flushSourceEdit = useCallback(async () => {
    if (debounceRef.current) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    if (dirtySourceRef.current && doc && !isArchived) {
      dirtySourceRef.current = false;
      await store.updateArticleFromSource(
        topic.topic_id,
        stripTrailingTagLine(sourceDraft, participatingTagNames)
      );
    }
  }, [doc, isArchived, participatingTagNames, sourceDraft, store, topic.topic_id]);

  // Sync sourceDraft when doc updates externally
  useEffect(() => {
    if (!dirtySourceRef.current) {
      setSourceDraft(withTrailingTagLine(doc?.plain_markdown ?? '', participatingTagNames));
    }
  }, [doc?.plain_markdown, participatingTagNames, topic.topic_id]);

  // Reset transient spotlight/popover state on topic change
  useEffect(() => {
    setFocusedSpanId(null);
    setFocusedRange(null);
    setEditingSpanId(null);
    setHistoryOpen(false);
    setCompactCollapsed(!shouldAutoExpandOnEntry(topic.topic_id));
    dirtySourceRef.current = false;
    // Entry-time decision only; later setting/doc changes must not re-collapse while the user is reading
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topic.topic_id]);

  // Auto-focus refine input when drag-selection spotlight opens, and clear if doc shrank past range (e.g. Undo)
  useEffect(() => {
    if (!focusedRange) return;
    const totalChars = Array.from(doc?.plain_markdown ?? '').length;
    if (focusedRange.endChar > totalChars || focusedRange.startChar >= focusedRange.endChar) {
      setFocusedRange(null);
      return;
    }
    window.setTimeout(() => refineInputRef.current?.focus(), 20);
  }, [doc?.plain_markdown, focusedRange]);

  // Auto-expand when entering generating state
  useEffect(() => {
    if (isGenerating) setCompactCollapsed(false);
  }, [isGenerating]);

  // Close history popover on outside click / Esc
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (editingSpanId) {
          setEditingSpanId(null);
        } else if (focusedSpanId || focusedRange) {
          setFocusedSpanId(null);
          setFocusedRange(null);
        } else if (historyOpen) {
          setHistoryOpen(false);
        } else if (branchPromptOpen) {
          onCloseBranchPrompt();
        }
      }
    };
    const onClick = (e: MouseEvent) => {
      if (historyOpen && historyWrapRef.current && !historyWrapRef.current.contains(e.target as Node)) {
        setHistoryOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onClick);
    };
  }, [branchPromptOpen, editingSpanId, focusedRange, focusedSpanId, historyOpen, onCloseBranchPrompt]);

  const focusedSpan = useMemo(
    () => (focusedSpanId && doc ? doc.spans.find((s) => s.span_id === focusedSpanId) ?? null : null),
    [doc, focusedSpanId]
  );

  const focusedSourceCapsule = useMemo(() => {
    if (!focusedSpan?.source_capsule_id) return null;
    return store.state.capsules.find((c) => c.capsule_id === focusedSpan.source_capsule_id) ?? null;
  }, [focusedSpan, store.state.capsules]);

  const stats = useMemo(
    () => (doc ? computeArticleStats(doc.spans) : { totalChars: 0, userChars: 0, ratio: 0 }),
    [doc]
  );

  // Strict fixed dual width: 240px (EMPTY or compact collapsed) <-> 540px (expanded / generating)
  const panelWidth = (!hasArticle && !isGenerating) || compactCollapsed ? 240 : 540;

  const allowSingleClickSpan = doc?.active_style !== 'FORMAL_ARTICLE';
  const hasSpotlight = Boolean(focusedSpan || focusedRange);

  const handleRangeSelect = (range: TextCharRange) => {
    if (isArchived) return;
    justDraggedRef.current = true;
    window.setTimeout(() => {
      justDraggedRef.current = false;
    }, 140);
    if (clickTimerRef.current) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
    }
    setFocusedSpanId(null);
    setFocusedRange(range);
    setSourceRefOpen(false);
    setRefineInput('');
  };

  const handleSpanClick = (span: TextSpan, el: HTMLElement) => {
    if (isArchived || !allowSingleClickSpan || editingSpanId === span.span_id || justDraggedRef.current) return;
    if (clickTimerRef.current) window.clearTimeout(clickTimerRef.current);
    clickTimerRef.current = window.setTimeout(() => {
      if (justDraggedRef.current) return;
      setFocusedRange(null);
      setFocusedSpanId((prev) => (prev === span.span_id ? null : span.span_id));
      setSourceRefOpen(false);
      setRefineInput('');
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 180);
  };

  const handleSpanDoubleClick = (span: TextSpan) => {
    if (isArchived) return;
    if (clickTimerRef.current) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
    }
    setFocusedSpanId(null);
    setFocusedRange(null);
    setEditingSpanId(span.span_id);
    setInlineDraft(span.content);
  };

  const commitInlineEdit = async (span: TextSpan) => {
    setEditingSpanId(null);
    if (inlineDraft !== span.content) {
      await store.updateSpanInline(topic.topic_id, span.span_id, inlineDraft);
    }
  };

  const handleSubmitRefine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!focusedSpan && !focusedRange) return;
    const inst = refineInput.trim();
    if (!inst) {
      playSound('shake', store.state.appPref.sound_enabled);
      return;
    }

    if (focusedRange) {
      const res = await store.refineArticleRange(
        topic.topic_id,
        focusedRange.startChar,
        focusedRange.endChar,
        inst
      );
      if (res) {
        setRefineInput('');
        setFocusedRange({ startChar: res.new_start_char, endChar: res.new_end_char });
        setFlashedRange(true);
        window.setTimeout(() => setFlashedRange(false), 700);
      }
      return;
    }

    if (focusedSpan) {
      const updated = await store.refineArticleSpan(topic.topic_id, focusedSpan.span_id, inst);
      if (updated) {
        setRefineInput('');
        setFlashedSpanId(focusedSpan.span_id);
        window.setTimeout(() => setFlashedSpanId(null), 700);
        // Intentionally KEEP spotlight focus on current span after refine (F006 AC-F006-001)
      }
    }
  };

  const handleRestoreRaw = async () => {
    if (!focusedSpan) return;
    const updated = await store.restoreRawSpan(topic.topic_id, focusedSpan.span_id);
    if (updated) {
      setFlashedSpanId(focusedSpan.span_id);
      window.setTimeout(() => setFlashedSpanId(null), 600);
    }
  };

  const handleDeleteBridge = async () => {
    if (!focusedSpan) return;
    const sid = focusedSpan.span_id;
    setFocusedSpanId(null);
    await store.deleteBridgeSpan(topic.topic_id, sid);
  };

  const handleSourceChange = (val: string) => {
    setSourceDraft(val);
    dirtySourceRef.current = true;
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(() => {
      dirtySourceRef.current = false;
      void store.updateArticleFromSource(
        topic.topic_id,
        stripTrailingTagLine(val, participatingTagNames)
      );
    }, 500);
  };

  const handleToggleViewMode = async () => {
    if (!doc) return;
    await flushSourceEdit();
    const next = doc.view_mode === 'PREVIEW' ? 'SOURCE' : 'PREVIEW';
    setFocusedSpanId(null);
    setFocusedRange(null);
    setEditingSpanId(null);
    await store.updateArticleUiPrefs(topic.topic_id, next, undefined);
  };

  const handleCopy = async () => {
    await flushSourceEdit();
    const md =
      doc?.view_mode === 'SOURCE'
        ? sourceDraft
        : withTrailingTagLine(doc?.plain_markdown ?? '', participatingTagNames);
    await store.copyCleanMarkdown(topic.topic_id, md);
  };

  const handleExport = async () => {
    await flushSourceEdit();
    const md =
      doc?.view_mode === 'SOURCE'
        ? sourceDraft
        : withTrailingTagLine(doc?.plain_markdown ?? '', participatingTagNames);
    await store.exportMarkdown(topic.topic_id, md);
  };

  const canShowRestoreRaw = Boolean(
    focusedSpan &&
      focusedSpan.source_capsule_id &&
      focusedSourceCapsule &&
      focusedSpan.content.trim() !== focusedSourceCapsule.raw_content.trim()
  );
  const canShowDeleteBridge = Boolean(
    focusedSpan && !focusedSpan.source_capsule_id && focusedSpan.origin_type === 'AI_BRIDGE'
  );

  return (
    <aside
      data-testid="article-workbench"
      data-width={panelWidth}
      style={{
        width: `${panelWidth}px`,
        backgroundColor: 'var(--bg-window)',
        borderColor: 'var(--border-hairline)',
        transition: 'width 320ms var(--ease-spring-drawer)',
      }}
      className="relative flex h-full shrink-0 flex-col overflow-hidden border-l"
    >
      {/* Unconfirmed dashed-links 2-branch prompt popover */}
      {branchPromptOpen && (
        <div
          className="glass-surface anim-pop-in absolute top-14 right-4 z-40 w-[224px] rounded-[16px] border p-3"
          style={{ borderColor: 'var(--ai-pill-border)', boxShadow: 'var(--shadow-float)' }}
        >
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[12px] font-medium" style={{ color: 'var(--text-primary)' }}>
              画布还有未确认虚线
            </span>
            <button
              type="button"
              onClick={onCloseBranchPrompt}
              className="cursor-pointer rounded p-0.5 opacity-60 hover:opacity-100"
            >
              <X size={12} />
            </button>
          </div>
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => onConfirmBranchGenerate(true)}
              className="w-full cursor-pointer whitespace-nowrap rounded-lg px-2.5 py-1.5 text-left text-[12px] font-medium"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
            >
              全部确认并生成
            </button>
            <button
              type="button"
              onClick={() => onConfirmBranchGenerate(false)}
              className="w-full cursor-pointer whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-left text-[12px] hover:bg-[var(--bg-surface-hover)]"
              style={{ borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
            >
              仅按已确认关系生成
            </button>
          </div>
        </div>
      )}

      {/* Case 1: Empty 240px calm whitespace before first generation */}
      {!hasArticle && !isGenerating && (
        <div className="flex flex-1 flex-col items-center justify-center gap-3.5 px-6 text-center">
          <CopilotSprite mood={isArchived ? 'offline' : 'idle'} size={34} />
          {canGenerateArticle && (
            <button
              type="button"
              onClick={() => onTriggerGenerate(false)}
              className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-full px-4 py-2 text-[12.5px] font-medium transition-transform active:scale-95"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
            >
              <Sparkles size={13.5} />
              生成文章
            </button>
          )}
        </div>
      )}

      {/* Case 2: Generating skeleton shimmer (540px) */}
      {isGenerating && (
        <div className="flex flex-1 flex-col p-6">
          <div className="mb-6 flex items-center gap-2.5">
            <CopilotSprite mood="thinking" size={22} />
            <span className="text-[13px] font-medium" style={{ color: 'var(--text-secondary)' }}>
              正在串联成文…
            </span>
          </div>
          <div className="space-y-3.5">
            {[92, 100, 78, 96, 84, 62].map((w, i) => (
              <div
                key={i}
                className="anim-breathe h-3.5 rounded-full"
                style={{
                  width: `${w}%`,
                  backgroundColor: 'var(--bg-input)',
                  animationDelay: `${i * 120}ms`,
                }}
              />
            ))}
          </div>
        </div>
      )}

      {/* Case 3: Compact collapsed 240px preview after generation */}
      {hasArticle && !isGenerating && compactCollapsed && doc && (
        <div className="flex h-full flex-col">
          <div
            className="flex h-[48px] shrink-0 items-center justify-between border-b px-3"
            style={{ borderColor: 'var(--border-hairline)' }}
          >
            <button
              type="button"
              onClick={() => setCompactCollapsed(false)}
              className="flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-lg px-2 py-1 text-[12px] font-medium hover:bg-[var(--bg-surface-hover)]"
              style={{ color: 'var(--accent)' }}
            >
              <Maximize2 size={13} />
              展开
            </button>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void handleCopy()}
                title="复制"
                aria-label="复制"
                className="cursor-pointer rounded-lg p-1.5 hover:bg-[var(--bg-surface-hover)]"
                style={{ color: 'var(--text-secondary)' }}
              >
                <Copy size={13.5} />
              </button>
              <button
                type="button"
                onClick={() => void handleExport()}
                title="导出"
                aria-label="导出"
                className="cursor-pointer rounded-lg p-1.5 hover:bg-[var(--bg-surface-hover)]"
                style={{ color: 'var(--text-secondary)' }}
              >
                <Download size={13.5} />
              </button>
            </div>
          </div>

          <div
            onClick={() => setCompactCollapsed(false)}
            className="flex-1 cursor-pointer overflow-y-auto px-4 py-4 text-[12px] leading-relaxed opacity-85 hover:opacity-100"
            style={{ color: 'var(--text-secondary)' }}
          >
            {doc.plain_markdown}
          </div>
        </div>
      )}

      {/* Case 4: Full Expanded 540px Article Workbench */}
      {hasArticle && !isGenerating && !compactCollapsed && doc && (
        <div className="flex h-full flex-col">
          {/* Row 1: Collapse + 3-Tier Switcher + Copy + Export */}
          <div
            className="flex h-[48px] shrink-0 items-center justify-between gap-2 border-b px-4"
            style={{ borderColor: 'var(--border-hairline)' }}
          >
            <button
              type="button"
              onClick={() => setCompactCollapsed(true)}
              title="缩小"
              aria-label="缩小"
              className="flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-lg px-2 py-1 text-[12px] hover:bg-[var(--bg-surface-hover)]"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Minimize2 size={13} />
              缩小
            </button>

            <div className="flex items-center gap-0.5 rounded-xl p-0.5" style={{ backgroundColor: 'var(--bg-input)' }}>
              {STYLE_TIERS.map((tier) => {
                const active = doc.active_style === tier.key;
                const isCached = cachedTiers.has(tier.key);
                const disabled = isArchived && !isCached && !active;
                return (
                  <button
                    key={tier.key}
                    type="button"
                    disabled={disabled}
                    onClick={async () => {
                      if (active) return;
                      await flushSourceEdit();
                      setFocusedSpanId(null);
                      setFocusedRange(null);
                      await store.switchArticleStyle(topic.topic_id, tier.key);
                    }}
                    className="cursor-pointer whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1 text-[11.5px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                    style={{
                      backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                      color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                      boxShadow: active ? 'var(--shadow-card)' : 'none',
                    }}
                  >
                    {tier.label}
                  </button>
                );
              })}
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-lg px-2 py-1 text-[11.5px] hover:bg-[var(--bg-surface-hover)]"
                style={{ color: 'var(--text-secondary)' }}
              >
                <Copy size={12.5} />
                复制
              </button>
              <button
                type="button"
                onClick={() => void handleExport()}
                className="flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1 text-[11.5px] font-medium"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
              >
                <Download size={12.5} />
                导出
              </button>
            </div>
          </div>

          {/* Row 2: Highlight toggle + View toggle + Anchored History + Conditional stale-graph pill */}
          <div
            className="relative flex h-[40px] shrink-0 items-center justify-between gap-2 border-b px-4"
            style={{ borderColor: 'var(--border-hairline)' }}
          >
            <div className="flex items-center gap-1.5">
              {doc.view_mode === 'PREVIEW' && (
                <button
                  type="button"
                  onClick={() =>
                    void store.updateArticleUiPrefs(
                      topic.topic_id,
                      undefined,
                      !doc.highlight_enabled
                    )
                  }
                  className="flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-lg px-2 py-1 text-[11.5px] transition-colors"
                  style={{
                    backgroundColor: doc.highlight_enabled ? 'var(--accent-soft)' : 'transparent',
                    color: doc.highlight_enabled ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  <Palette size={12.5} />
                  双色
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleToggleViewMode()}
                className="flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-lg px-2 py-1 text-[11.5px] hover:bg-[var(--bg-surface-hover)]"
                style={{ color: 'var(--text-secondary)' }}
              >
                {doc.view_mode === 'PREVIEW' ? <Code2 size={12.5} /> : <Eye size={12.5} />}
                {doc.view_mode === 'PREVIEW' ? '源码' : '预览'}
              </button>

              {/* Anchored History Popover outside scroll container (never clipped) */}
              <div ref={historyWrapRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setHistoryOpen((v) => !v);
                    setConfirmClearHistory(false);
                  }}
                  className="flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-lg px-2 py-1 text-[11.5px] hover:bg-[var(--bg-surface-hover)]"
                  style={{
                    backgroundColor: historyOpen ? 'var(--bg-surface-hover)' : 'transparent',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <History size={12.5} />
                  历史
                  {topicVersions.length > 0 && (
                    <span className="text-[10.5px] opacity-70">{topicVersions.length}</span>
                  )}
                </button>

                {historyOpen && (
                  <div
                    className="glass-surface anim-pop-in absolute top-full left-0 z-40 mt-2 w-[280px] rounded-[16px] border p-2.5"
                    style={{
                      borderColor: 'var(--border-strong)',
                      boxShadow: 'var(--shadow-float)',
                    }}
                  >
                    {/* Top pointing caret */}
                    <div
                      className="absolute -top-1.5 left-5 h-3 w-3 rotate-45 border-t border-l"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-strong)',
                      }}
                    />

                    {topicVersions.length === 0 ? (
                      <div className="py-5 text-center text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                        暂无历史快照
                      </div>
                    ) : (
                      <div className="max-h-[260px] space-y-1.5 overflow-y-auto">
                        {topicVersions.map((ver) => (
                          <div
                            key={ver.version_id}
                            className="flex items-start justify-between gap-2 rounded-[10px] border p-2"
                            style={{
                              borderColor: 'var(--border-hairline)',
                              backgroundColor: 'var(--bg-canvas)',
                            }}
                          >
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[11.5px]" style={{ color: 'var(--text-primary)' }}>
                                {ver.summary_excerpt || '历史快照'}
                              </p>
                              <span className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                                {ver.created_at.slice(5, 16)} · 原话 {ver.user_origin_ratio}%
                              </span>
                            </div>
                            {!isArchived && (
                              <button
                                type="button"
                                onClick={async () => {
                                  setHistoryOpen(false);
                                  setConfirmClearHistory(false);
                                  await store.restoreArticleVersion(topic.topic_id, ver.version_id);
                                }}
                                className="cursor-pointer whitespace-nowrap shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium hover:bg-[var(--bg-surface-hover)]"
                                style={{ color: 'var(--accent)' }}
                              >
                                恢复版本
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {topicVersions.length > 0 && !isArchived && (
                      <div
                        className="mt-2 flex items-center justify-between border-t pt-2"
                        style={{ borderColor: 'var(--border-hairline)' }}
                      >
                        <span className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                          共 {topicVersions.length} 版
                        </span>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!confirmClearHistory) {
                              setConfirmClearHistory(true);
                              return;
                            }
                            setConfirmClearHistory(false);
                            setHistoryOpen(false);
                            await store.clearArticleVersions(topic.topic_id);
                          }}
                          className="flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium hover:bg-[var(--danger-soft)]"
                          style={{
                            color: 'var(--danger)',
                            backgroundColor: confirmClearHistory ? 'var(--danger-soft)' : 'transparent',
                          }}
                        >
                          <Trash2 size={11} />
                          {confirmClearHistory ? '确认清空' : '清空历史'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {isGraphStale && (
              <button
                type="button"
                onClick={() => onTriggerGenerate(true)}
                className="flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                <RefreshCw size={11} />
                画布已更新 · 重新生成
              </button>
            )}
          </div>

          {/* Main scrollable reading / source editing surface */}
          {doc.view_mode === 'SOURCE' ? (
            <div className="flex flex-1 flex-col overflow-hidden p-5">
              <textarea
                value={sourceDraft}
                readOnly={isArchived}
                onChange={(e) => handleSourceChange(e.target.value)}
                onBlur={() => void flushSourceEdit()}
                aria-label="Markdown 源码"
                className="font-mono-code no-focus-ring selectable-text h-full w-full resize-none bg-transparent text-[13px] leading-[1.85] outline-none"
                style={{ color: 'var(--text-primary)' }}
              />
            </div>
          ) : (
            <div
              className="flex-1 overflow-y-auto px-6 py-5"
              onClick={() => {
                if (justDraggedRef.current) return;
                if (focusedSpanId) setFocusedSpanId(null);
                if (focusedRange) setFocusedRange(null);
              }}
            >
              <MarkdownSpanPreview
                spans={doc.spans}
                highlightEnabled={doc.highlight_enabled}
                isArchived={isArchived}
                allowSingleClickSpan={allowSingleClickSpan}
                focusedSpanId={focusedSpanId}
                focusedRange={focusedRange}
                editingSpanId={editingSpanId}
                flashedSpanId={flashedSpanId}
                flashedRange={flashedRange}
                inlineDraft={inlineDraft}
                onChangeInlineDraft={setInlineDraft}
                onCommitInlineEdit={(s) => void commitInlineEdit(s)}
                onCancelInlineEdit={() => setEditingSpanId(null)}
                onSpanClick={handleSpanClick}
                onSpanDoubleClick={handleSpanDoubleClick}
                onRangeSelect={handleRangeSelect}
              />
            </div>
          )}

          {/* Zero-Occlusion Minimal Refine Capsule (rendered OUTSIDE scroll container per F006!) */}
          {doc.view_mode === 'PREVIEW' && hasSpotlight && !isArchived && (
            <div
              className="shrink-0 border-t px-4 py-3"
              style={{ borderColor: 'var(--border-hairline)', backgroundColor: 'var(--bg-canvas)' }}
              onClick={(e) => e.stopPropagation()}
            >
              <form
                onSubmit={handleSubmitRefine}
                className="capsule-focus-shell flex items-center gap-2 rounded-[16px] border px-3 py-2"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-strong)' }}
              >
                <CopilotSprite mood={isRefining ? 'thinking' : 'curious'} size={18} />
                <input
                  ref={refineInputRef}
                  type="text"
                  value={refineInput}
                  disabled={isRefining}
                  onChange={(e) => setRefineInput(e.target.value)}
                  placeholder={focusedRange ? '告诉我这段怎么改…' : '告诉我这句怎么改…'}
                  aria-label="局部微调指令"
                  className="no-focus-ring selectable-text min-w-0 flex-1 bg-transparent text-[12.5px] outline-none"
                  style={{ color: 'var(--text-primary)' }}
                />
                <button
                  type="submit"
                  disabled={isRefining}
                  aria-label="微调"
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full disabled:opacity-50"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
                >
                  {isRefining ? <Loader2 size={13} className="animate-spin" /> : <Send size={12.5} />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFocusedSpanId(null);
                    setFocusedRange(null);
                  }}
                  aria-label="退出聚光灯"
                  className="cursor-pointer rounded-full p-1 hover:bg-[var(--bg-surface-hover)]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X size={13} />
                </button>
              </form>

              {/* Strictly minimal contextual controls: ONLY useful action + collapsible source capsule */}
              {(canShowRestoreRaw || canShowDeleteBridge || focusedSourceCapsule) && (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1">
                  <div className="flex items-center gap-1.5">
                    {canShowRestoreRaw && (
                      <button
                        type="button"
                        onClick={() => void handleRestoreRaw()}
                        className="flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                        style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                      >
                        <RotateCcw size={11} />
                        用回原词
                      </button>
                    )}
                    {canShowDeleteBridge && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteBridge()}
                        className="flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium hover:bg-[var(--danger-soft)]"
                        style={{ color: 'var(--danger)' }}
                      >
                        <Trash2 size={11} />
                        删除过渡句
                      </button>
                    )}
                  </div>

                  {focusedSourceCapsule && (
                    <button
                      type="button"
                      onClick={() => setSourceRefOpen((v) => !v)}
                      className="flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 text-[11px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {sourceRefOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                      源胶囊原话
                    </button>
                  )}
                </div>
              )}

              {sourceRefOpen && focusedSourceCapsule && (
                <div
                  className="selectable-text mt-2 rounded-[10px] border px-3 py-2 text-[11.5px] leading-relaxed"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {focusedSourceCapsule.raw_content}
                </div>
              )}
            </div>
          )}

          {/* Subtle status footer */}
          <div
            className="flex h-[32px] shrink-0 items-center justify-between border-t px-5 text-[11px]"
            style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-muted)' }}
          >
            <span>{stats.totalChars} 字</span>
            <span>原话占比 {stats.ratio}%</span>
          </div>
        </div>
      )}
    </aside>
  );
};
