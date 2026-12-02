import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  Highlighter,
  History,
  PanelRightClose,
  PanelRightOpen,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import type { AppStore } from '../store/useAppStore';
import type { StyleTier, TextSpan } from '../types/domain';
import { computeArticleStats, computeGraphFingerprint } from '../utils/graph';
import { playSound } from '../utils/sound';
import { CopilotSprite } from './CopilotSprite';

interface ArticleWorkbenchProps {
  store: AppStore;
}

const STYLE_TIERS: Array<{ id: StyleTier; label: string }> = [
  { id: 'CONCAT_ONLY', label: '仅做串联' },
  { id: 'LIGHT_SMOOTH', label: '轻度顺句' },
  { id: 'FORMAL_ARTICLE', label: '正式成文' },
];

// Fixed layout widths — zero free-drag squishing or button wrapping
const COMPACT_WIDTH_PX = 240;
const EXPANDED_WIDTH_PX = 540;

export const ArticleWorkbench: React.FC<ArticleWorkbenchProps> = ({ store }) => {
  const [genPromptOpen, setGenPromptOpen] = useState(false);
  const [snapshotOpen, setSnapshotOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isCompact, setIsCompact] = useState(false);

  // Selected sentence spotlight (floating capsule docks cleanly below scroll area — zero text overlap)
  const [focusedSpan, setFocusedSpan] = useState<TextSpan | null>(null);
  const [nlPrompt, setNlPrompt] = useState('');
  const [restoredFlashId, setRestoredFlashId] = useState<string | null>(null);

  // Debounced Source mode textarea buffer (500ms NUM-04)
  const [sourceDraft, setSourceDraft] = useState('');
  const debounceTimerRef = useRef<number | null>(null);
  const historyBtnWrapRef = useRef<HTMLDivElement>(null);

  const activeTopic = store.state.topics.find((t) => t.topic_id === store.state.activeTopicId);
  const doc = activeTopic ? store.state.articles[activeTopic.topic_id] : undefined;

  const topicCaps = useMemo(
    () =>
      store.state.capsules.filter(
        (c) => c.topic_id === store.state.activeTopicId && c.status === 'ACTIVE'
      ),
    [store.state.activeTopicId, store.state.capsules]
  );

  const topicLinks = useMemo(
    () =>
      store.state.links.filter(
        (l) => l.topic_id === store.state.activeTopicId && l.confirm_status !== 'DISCONNECTED'
      ),
    [store.state.activeTopicId, store.state.links]
  );

  const unconfirmedCount = useMemo(
    () => topicLinks.filter((l) => l.confirm_status === 'AI_SUGGESTED').length,
    [topicLinks]
  );

  const currentFp = useMemo(() => computeGraphFingerprint(topicCaps, topicLinks), [topicCaps, topicLinks]);
  const isGraphStale = Boolean(doc && doc.spans.length > 0 && doc.graph_fingerprint && doc.graph_fingerprint !== currentFp);

  const stats = useMemo(() => computeArticleStats(doc?.spans ?? []), [doc?.spans]);
  const topicVersions = useMemo(
    () => store.state.versions.filter((v) => v.topic_id === store.state.activeTopicId),
    [store.state.activeTopicId, store.state.versions]
  );

  const tagMap = useMemo(() => new Map(store.state.tags.map((t) => [t.tag_id, t.name])), [store.state.tags]);

  useEffect(() => {
    setSourceDraft(doc?.plain_markdown ?? '');
  }, [doc?.plain_markdown, store.state.activeTopicId]);

  useEffect(() => {
    setFocusedSpan(null);
    setNlPrompt('');
    setSnapshotOpen(false);
    setGenPromptOpen(false);
    setIsCompact(false);
  }, [store.state.activeTopicId]);

  useEffect(() => {
    if (doc?.doc_status === 'GENERATING') {
      setIsCompact(false);
      setFocusedSpan(null);
    }
  }, [doc?.doc_status]);

  // Close snapshot popover on outside click & close spotlight on Esc
  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      if (historyBtnWrapRef.current && !historyBtnWrapRef.current.contains(e.target as Node)) {
        setSnapshotOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFocusedSpan(null);
        setSnapshotOpen(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  if (!activeTopic || activeTopic.is_inbox) return null;

  const isEmpty = !doc || doc.doc_status === 'EMPTY';
  const isReadOnly = activeTopic.status === 'ARCHIVED' || doc?.doc_status === 'READ_ONLY';
  const isGenerating = doc?.doc_status === 'GENERATING';
  const isRefining = doc?.doc_status === 'REFINING';

  const effectiveWidth = isEmpty || isCompact ? COMPACT_WIDTH_PX : EXPANDED_WIDTH_PX;

  const handleEmptyGenerateClick = () => {
    if (unconfirmedCount > 0) {
      setGenPromptOpen((v) => !v);
      return;
    }
    setIsCompact(false);
    store.generateArticle(activeTopic.topic_id);
  };

  const handleCopyMarkdown = async () => {
    if (!doc) return;
    try {
      await navigator.clipboard.writeText(doc.plain_markdown);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = doc.plain_markdown;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(true);
    playSound('confirm', store.state.pref.sound_enabled);
    store.pushToast('已复制', { ms: 2000 });
    window.setTimeout(() => setCopied(false), 1200);
  };

  const handleExportMarkdown = () => {
    if (!doc) return;
    const blob = new Blob([doc.plain_markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeTopic.title}.md`;
    a.click();
    URL.revokeObjectURL(url);
    playSound('confirm', store.state.pref.sound_enabled);
    store.pushToast('已导出 .md', { ms: 2000 });
  };

  const handleSourceChange = (val: string) => {
    setSourceDraft(val);
    if (debounceTimerRef.current) window.clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = window.setTimeout(() => {
      store.updateArticleFromSource(activeTopic.topic_id, val);
    }, 500);
  };

  const handleSpanClick = (e: React.MouseEvent<HTMLSpanElement>, sp: TextSpan) => {
    e.stopPropagation();
    if (isReadOnly) return;
    setFocusedSpan(sp);
    setNlPrompt('');
    playSound('tick', store.state.pref.sound_enabled);
    // Smoothly bring the selected sentence into the calm center of the scroll viewport
    const el = e.currentTarget;
    window.requestAnimationFrame(() => {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

  const submitNaturalLanguageRefine = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!focusedSpan || !nlPrompt.trim() || isRefining) return;
    const instruction = nlPrompt.trim();
    const spanId = focusedSpan.span_id;
    setNlPrompt('');
    await store.refineSpan(activeTopic.topic_id, spanId, 'CUSTOM', instruction);
    setFocusedSpan(null);
  };

  const activeTierIdx = STYLE_TIERS.findIndex((t) => t.id === (doc?.active_style ?? 'LIGHT_SMOOTH'));
  const activeTierLabel = STYLE_TIERS[activeTierIdx]?.label ?? '轻度顺句';
  const focusedSourceCapsule = focusedSpan?.source_capsule_id
    ? store.state.capsules.find((c) => c.capsule_id === focusedSpan.source_capsule_id)
    : null;

  return (
    <aside
      className="relative flex h-full shrink-0 flex-col border-l"
      style={{
        width: `${effectiveWidth}px`,
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-hairline)',
        transition: 'width 320ms var(--ease-spring-drawer)',
      }}
    >
      {/* EMPTY STATE (Fixed 240px) */}
      {isEmpty ? (
        <div className="relative flex flex-1 flex-col items-center justify-center p-6">
          <div className="relative flex flex-col items-center gap-4">
            <CopilotSprite mood={isGenerating ? 'thinking' : 'idle'} size={34} />

            {!isReadOnly && (
              <div className="relative">
                <button
                  type="button"
                  onClick={handleEmptyGenerateClick}
                  className="flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-full px-5 py-2.5 text-[13.5px] font-medium transition-all hover:-translate-y-0.5 active:scale-95"
                  style={{
                    backgroundColor: 'var(--accent)',
                    color: 'var(--text-on-accent)',
                    boxShadow: 'var(--shadow-float)',
                  }}
                >
                  <Sparkles size={14} strokeWidth={1.9} />
                  <span>生成文章</span>
                </button>

                {genPromptOpen && (
                  <div
                    className="glass-surface anim-pop-in absolute bottom-12 left-1/2 z-30 flex w-48 -translate-x-1/2 flex-col gap-1 rounded-xl border p-1.5"
                    style={{ borderColor: 'var(--border-strong)', boxShadow: 'var(--shadow-float)' }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setGenPromptOpen(false);
                        setIsCompact(false);
                        store.generateArticle(activeTopic.topic_id, { confirmUnconfirmedFirst: true });
                      }}
                      className="cursor-pointer whitespace-nowrap rounded-lg px-2.5 py-1.5 text-left text-[12px] font-medium"
                      style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
                    >
                      全部确认并生成
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setGenPromptOpen(false);
                        setIsCompact(false);
                        store.generateArticle(activeTopic.topic_id, { confirmUnconfirmedFirst: false });
                      }}
                      className="cursor-pointer whitespace-nowrap rounded-lg px-2.5 py-1.5 text-left text-[12px] hover:bg-[var(--bg-surface-hover)]"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      仅按已确认关系生成
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      ) : isCompact ? (
        /* COMPACT MODE (Fixed 240px — shrunk back to original size, zero squishing) */
        <>
          <div
            className="flex h-11 shrink-0 items-center justify-between gap-2 border-b px-3"
            style={{ borderColor: 'var(--border-hairline)' }}
          >
            <button
              type="button"
              onClick={() => {
                setIsCompact(false);
                playSound('tick', store.state.pref.sound_enabled);
              }}
              className="flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1 text-[12px] font-medium transition-colors hover:bg-[var(--accent-soft)]"
              style={{ color: 'var(--accent)' }}
              title="展开成文工作台"
            >
              <PanelRightOpen size={14} strokeWidth={1.7} />
              <span>展开</span>
            </button>

            <div className="flex shrink-0 items-center gap-0.5">
              <button
                type="button"
                onClick={handleCopyMarkdown}
                className="cursor-pointer rounded-md p-1.5 transition-colors hover:bg-[var(--bg-surface-hover)]"
                style={{ color: copied ? 'var(--accent)' : 'var(--text-secondary)' }}
                title="复制"
                aria-label="复制"
              >
                {copied ? <Check size={14} strokeWidth={2.1} /> : <Copy size={14} strokeWidth={1.7} />}
              </button>
              <button
                type="button"
                onClick={handleExportMarkdown}
                className="cursor-pointer rounded-md p-1.5 transition-colors hover:bg-[var(--bg-surface-hover)]"
                style={{ color: 'var(--text-primary)' }}
                title="导出 .md"
                aria-label="导出"
              >
                <Download size={14} strokeWidth={1.7} />
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setIsCompact(false);
              playSound('tick', store.state.pref.sound_enabled);
            }}
            className="group flex flex-1 cursor-pointer flex-col overflow-hidden p-4 text-left transition-colors hover:bg-[var(--bg-surface-hover)]"
          >
            <span
              className="mb-2 inline-flex w-fit shrink-0 items-center rounded-full px-2 py-0.5 text-[10.5px] font-medium"
              style={{ backgroundColor: 'var(--bg-tag)', color: 'var(--text-secondary)' }}
            >
              {activeTierLabel}
            </span>
            <p
              className="line-clamp-[14] whitespace-pre-wrap text-[12.5px] leading-[1.75]"
              style={{ color: 'var(--text-secondary)' }}
            >
              {doc?.plain_markdown}
            </p>
          </button>

          <div
            className="flex h-8 shrink-0 items-center justify-between border-t px-3 text-[11px] tabular-nums"
            style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-muted)' }}
          >
            <span>{stats.totalChars} 字</span>
            <span>原话 {stats.ratio}%</span>
          </div>
        </>
      ) : (
        /* EXPANDED WORKBENCH (Fixed 540px — Clean 2-Row Header, Zero Clipping, Anchored Popover) */
        <>
          {/* Header Row 1: One-click Shrink + 3-Tier Switcher | Copy & Export */}
          <div
            className="flex h-11 shrink-0 items-center justify-between gap-3 border-b px-3.5"
            style={{ borderColor: 'var(--border-hairline)' }}
          >
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsCompact(true);
                  setSnapshotOpen(false);
                  setFocusedSpan(null);
                  playSound('tick', store.state.pref.sound_enabled);
                }}
                className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors hover:bg-[var(--bg-surface-hover)]"
                style={{ color: 'var(--text-secondary)' }}
                title="缩小到原始尺寸"
                aria-label="缩小到原始尺寸"
              >
                <PanelRightClose size={15} strokeWidth={1.7} />
              </button>

              <div
                className="relative grid shrink-0 grid-cols-3 rounded-lg p-0.5 text-[12px]"
                style={{ backgroundColor: 'var(--bg-input)' }}
              >
                <div
                  className="pointer-events-none absolute top-0.5 bottom-0.5 w-1/3 rounded-md transition-transform duration-200"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    boxShadow: 'var(--shadow-card)',
                    transform: `translateX(${activeTierIdx * 100}%)`,
                    transitionTimingFunction: 'var(--ease-spring-snap)',
                  }}
                />
                {STYLE_TIERS.map((tier) => {
                  const active = doc?.active_style === tier.id;
                  return (
                    <button
                      key={tier.id}
                      type="button"
                      disabled={isGenerating}
                      onClick={() => store.switchArticleStyle(activeTopic.topic_id, tier.id)}
                      className="relative z-10 cursor-pointer whitespace-nowrap px-3 py-1 font-medium transition-colors"
                      style={{ color: active ? 'var(--text-primary)' : 'var(--text-secondary)' }}
                    >
                      {tier.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={handleCopyMarkdown}
                className="flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1 text-[12px] transition-transform hover:bg-[var(--bg-surface-hover)] active:scale-95"
                style={{ color: copied ? 'var(--accent)' : 'var(--text-secondary)' }}
              >
                {copied ? <Check size={13} strokeWidth={2.2} /> : <Copy size={13} strokeWidth={1.7} />}
                <span>复制</span>
              </button>

              <button
                type="button"
                onClick={handleExportMarkdown}
                className="flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 py-1 text-[12px] font-medium transition-transform hover:bg-[var(--bg-surface-hover)] active:scale-95"
                style={{
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                <Download size={13} strokeWidth={1.7} />
                <span>导出</span>
              </button>
            </div>
          </div>

          {/* Header Row 2: Secondary View & History Controls (outside overflow-y-auto so popover never clips!) */}
          <div
            className="relative z-30 flex h-9 shrink-0 items-center justify-between border-b px-3.5 text-[12px]"
            style={{
              backgroundColor: 'var(--bg-sidebar)',
              borderColor: 'var(--border-hairline)',
            }}
          >
            <div className="flex items-center gap-1">
              {doc?.view_mode === 'PREVIEW' && (
                <button
                  type="button"
                  onClick={() => store.toggleArticleHighlight(activeTopic.topic_id)}
                  className="flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 transition-colors hover:bg-[var(--bg-surface-hover)]"
                  style={{
                    backgroundColor: doc.highlight_enabled ? 'var(--accent-soft)' : undefined,
                    color: doc.highlight_enabled ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  <Highlighter size={13} strokeWidth={1.7} />
                  <span>双色</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setFocusedSpan(null);
                  store.setArticleViewMode(
                    activeTopic.topic_id,
                    doc?.view_mode === 'PREVIEW' ? 'SOURCE' : 'PREVIEW'
                  );
                }}
                className="flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 transition-colors hover:bg-[var(--bg-surface-hover)]"
                style={{ color: 'var(--text-secondary)' }}
              >
                {doc?.view_mode === 'PREVIEW' ? <Code2 size={13} /> : <Eye size={13} />}
                <span>{doc?.view_mode === 'PREVIEW' ? '源码' : '预览'}</span>
              </button>

              {/* Anchored History Button + Connected Popover */}
              {!isReadOnly && (
                <div ref={historyBtnWrapRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setSnapshotOpen((v) => !v)}
                    className="flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 transition-colors hover:bg-[var(--bg-surface-hover)]"
                    style={{
                      color: snapshotOpen ? 'var(--accent)' : 'var(--text-secondary)',
                      backgroundColor: snapshotOpen ? 'var(--accent-soft)' : undefined,
                    }}
                  >
                    <History size={13} strokeWidth={1.7} />
                    <span>历史</span>
                  </button>

                  {snapshotOpen && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="glass-surface anim-pop-in absolute left-0 top-[34px] z-40 flex max-h-[380px] w-[328px] flex-col rounded-2xl border p-3"
                      style={{
                        borderColor: 'var(--border-strong)',
                        boxShadow: 'var(--shadow-float)',
                      }}
                    >
                      {/* Pointer notch physically connecting popover to History button */}
                      <div
                        className="pointer-events-none absolute -top-1.5 left-5 h-3 w-3 rotate-45 border-l border-t"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-strong)',
                        }}
                      />

                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-[12.5px] font-medium">版本快照</span>
                        <button
                          type="button"
                          onClick={() => setSnapshotOpen(false)}
                          className="cursor-pointer rounded p-0.5 hover:bg-[var(--bg-surface-hover)]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <X size={13} />
                        </button>
                      </div>

                      {topicVersions.length === 0 ? (
                        <div className="py-8 text-center text-[12px]" style={{ color: 'var(--text-muted)' }}>
                          暂无快照
                        </div>
                      ) : (
                        <div className="flex flex-col gap-1.5 overflow-y-auto pr-0.5">
                          {topicVersions.map((av) => {
                            const tierLabel = STYLE_TIERS.find((t) => t.id === av.style_tier)?.label ?? '';
                            return (
                              <div
                                key={av.version_id}
                                className="group rounded-xl border p-2.5 transition-colors hover:border-[var(--border-strong)]"
                                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
                              >
                                <div
                                  className="mb-1 flex items-center justify-between text-[11px]"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  <span>
                                    {av.created_at.slice(11, 16)} · {tierLabel} · 原话 {av.user_origin_ratio}%
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      store.restoreArticleVersion(activeTopic.topic_id, av.version_id);
                                      setSnapshotOpen(false);
                                    }}
                                    className="flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 font-medium opacity-85 transition-opacity hover:bg-[var(--accent-soft)] group-hover:opacity-100"
                                    style={{ color: 'var(--accent)' }}
                                  >
                                    <RotateCcw size={11} />
                                    <span>恢复版本</span>
                                  </button>
                                </div>
                                <p
                                  className="line-clamp-2 text-[12px] leading-relaxed"
                                  style={{ color: 'var(--text-secondary)' }}
                                >
                                  {av.summary_excerpt}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Only show update pill when graph actually changed (no duplicate static refresh icon) */}
            {!isReadOnly && isGraphStale && (
              <button
                type="button"
                onClick={() => store.generateArticle(activeTopic.topic_id)}
                className="flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11.5px] font-medium transition-transform active:scale-95"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: 'var(--accent)' }} />
                <span>画布已更新 · 重新生成</span>
              </button>
            )}
          </div>

          {/* Main Editor / Dual-Color Preview Body (Scrollable — NEVER covered by floating capsule) */}
          <div
            className="relative flex-1 overflow-y-auto px-6 py-6"
            onClick={() => setFocusedSpan(null)}
          >
            {isGenerating ? (
              <div className="flex h-full flex-col items-center justify-center gap-3">
                <CopilotSprite mood="thinking" size={28} />
                <div className="flex w-52 flex-col gap-2">
                  <div className="h-2.5 w-full animate-pulse rounded-full" style={{ backgroundColor: 'var(--bg-input)' }} />
                  <div className="h-2.5 w-4/5 animate-pulse rounded-full" style={{ backgroundColor: 'var(--bg-input)' }} />
                  <div className="h-2.5 w-3/5 animate-pulse rounded-full" style={{ backgroundColor: 'var(--bg-input)' }} />
                </div>
              </div>
            ) : doc?.view_mode === 'SOURCE' ? (
              <textarea
                value={sourceDraft}
                readOnly={isReadOnly}
                onChange={(e) => handleSourceChange(e.target.value)}
                className="no-focus-ring font-mono-code selectable-text h-full min-h-[360px] w-full resize-none bg-transparent text-[13.5px] leading-[1.8] outline-none"
                style={{ color: 'var(--text-primary)' }}
              />
            ) : (
              <div className="selectable-text relative mx-auto max-w-[490px] whitespace-pre-wrap pb-8 text-[15px] leading-[2.05]">
                <div>
                  {doc?.spans.map((sp) => {
                    const isUser = sp.origin_type === 'USER_RAW' || sp.origin_type === 'USER_EDITED';
                    const isFlashing = restoredFlashId === sp.span_id;
                    const hasSpotlight = focusedSpan !== null;
                    const isFocused = focusedSpan?.span_id === sp.span_id;

                    const highlightStyle: React.CSSProperties = isFocused
                      ? {
                          backgroundColor: isUser ? 'var(--accent-soft)' : 'var(--ai-soft)',
                          borderBottom: `2px solid ${isUser ? 'var(--accent)' : 'var(--ai-color)'}`,
                          color: 'var(--text-primary)',
                        }
                      : doc.highlight_enabled
                        ? {
                            backgroundColor: isUser ? 'var(--human-hl-bg)' : 'var(--ai-hl-bg)',
                            borderBottom: `1.5px solid ${
                              isUser ? 'var(--human-hl-border)' : 'var(--ai-hl-border)'
                            }`,
                          }
                        : {};

                    return (
                      <span
                        key={sp.span_id}
                        style={highlightStyle}
                        className={`span-multiline-hl cursor-pointer ${
                          hasSpotlight
                            ? isFocused
                              ? 'span-spotlight-active'
                              : 'span-spotlight-dim'
                            : 'span-spotlight-active'
                        } ${isFlashing ? 'anim-raw-flash' : ''}`}
                        onClick={(e) => handleSpanClick(e, sp)}
                      >
                        {sp.content}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Floating Natural-Language Refine Capsule — dedicated bottom dock outside scroll area, 0% text overlap */}
          {focusedSpan && !isReadOnly && doc?.view_mode === 'PREVIEW' && (
            <div className="shrink-0 px-4 pb-3 pt-1">
              <div
                onClick={(e) => e.stopPropagation()}
                className="glass-surface capsule-focus-shell anim-pop-in mx-auto max-w-[500px] rounded-[20px] border p-2.5"
                style={{
                  borderColor: 'var(--border-strong)',
                  boxShadow: 'var(--shadow-float)',
                }}
              >
                {/* Natural-Language Instruction Input Row */}
                <form onSubmit={submitNaturalLanguageRefine} className="flex items-center gap-2">
                  <CopilotSprite mood={isRefining ? 'thinking' : 'curious'} size={20} />
                  <input
                    type="text"
                    autoFocus
                    disabled={isRefining}
                    value={nlPrompt}
                    onChange={(e) => setNlPrompt(e.target.value)}
                    placeholder="告诉 AI 怎么改这句（如：更口语、缩短一半、改成反问）…"
                    className="no-focus-ring flex-1 bg-transparent text-[12.5px] outline-none"
                    style={{ color: 'var(--text-primary)' }}
                  />
                  <button
                    type="submit"
                    disabled={isRefining || !nlPrompt.trim()}
                    aria-label="发送微调指令"
                    className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full transition-transform active:scale-90 disabled:opacity-35"
                    style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
                  >
                    <ArrowUp size={14} strokeWidth={2.2} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setFocusedSpan(null)}
                    aria-label="关闭微调胶囊"
                    className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full hover:bg-[var(--bg-surface-hover)]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <X size={13} />
                  </button>
                </form>

                {/* Quick Tactile Chips */}
                <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t pt-2" style={{ borderColor: 'var(--border-hairline)' }}>
                  {focusedSpan.source_capsule_id ? (
                    <>
                      {[
                        { label: '太书面了', action: 'LESS_FORMAL' as const },
                        { label: '别升华', action: 'NO_ELEVATE' as const },
                      ].map((chip) => (
                        <button
                          key={chip.label}
                          type="button"
                          disabled={isRefining}
                          onClick={async () => {
                            const id = focusedSpan.span_id;
                            await store.refineSpan(activeTopic.topic_id, id, chip.action);
                            setFocusedSpan(null);
                          }}
                          className="cursor-pointer whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] transition-colors hover:bg-[var(--bg-surface-hover)]"
                          style={{ backgroundColor: 'var(--bg-tag)', color: 'var(--text-secondary)' }}
                        >
                          {chip.label}
                        </button>
                      ))}
                      <button
                        type="button"
                        disabled={isRefining}
                        onClick={async () => {
                          const id = focusedSpan.span_id;
                          await store.refineSpan(activeTopic.topic_id, id, 'CUSTOM', '精简缩短');
                          setFocusedSpan(null);
                        }}
                        className="cursor-pointer whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] transition-colors hover:bg-[var(--bg-surface-hover)]"
                        style={{ backgroundColor: 'var(--bg-tag)', color: 'var(--text-secondary)' }}
                      >
                        精简一点
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const id = focusedSpan.span_id;
                          store.refineSpan(activeTopic.topic_id, id, 'RESTORE_RAW');
                          setRestoredFlashId(id);
                          window.setTimeout(() => setRestoredFlashId(null), 600);
                          setFocusedSpan(null);
                        }}
                        className="ml-auto cursor-pointer whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors hover:opacity-90"
                        style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                      >
                        用回原词
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="text-[11px]" style={{ color: 'var(--ai-color)' }}>
                        AI 衔接
                      </span>
                      <button
                        type="button"
                        disabled={isRefining}
                        onClick={async () => {
                          const id = focusedSpan.span_id;
                          await store.refineSpan(activeTopic.topic_id, id, 'REPHRASE');
                          setFocusedSpan(null);
                        }}
                        className="cursor-pointer whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] transition-colors hover:bg-[var(--bg-surface-hover)]"
                        style={{ backgroundColor: 'var(--bg-tag)', color: 'var(--text-secondary)' }}
                      >
                        换说法
                      </button>
                      <button
                        type="button"
                        disabled={isRefining}
                        onClick={async () => {
                          const id = focusedSpan.span_id;
                          await store.refineSpan(activeTopic.topic_id, id, 'LESS_FORMAL');
                          setFocusedSpan(null);
                        }}
                        className="cursor-pointer whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] transition-colors hover:bg-[var(--bg-surface-hover)]"
                        style={{ backgroundColor: 'var(--bg-tag)', color: 'var(--text-secondary)' }}
                      >
                        更口语
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          store.refineSpan(activeTopic.topic_id, focusedSpan.span_id, 'DELETE_BRIDGE');
                          setFocusedSpan(null);
                        }}
                        className="ml-auto cursor-pointer whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-medium hover:bg-[var(--danger-soft)]"
                        style={{ color: 'var(--danger)' }}
                      >
                        删除过渡句
                      </button>
                    </>
                  )}
                </div>

                {/* Inline Source Capsule Reference when clicking an original-voice span */}
                {focusedSourceCapsule && (
                  <div
                    className="mt-2 rounded-xl px-2.5 py-2 text-[11.5px] leading-relaxed"
                    style={{ backgroundColor: 'var(--bg-input)', color: 'var(--text-secondary)' }}
                  >
                    <div className="mb-1 flex flex-wrap items-center gap-1">
                      <span className="font-medium" style={{ color: 'var(--accent)' }}>
                        源胶囊
                      </span>
                      {focusedSourceCapsule.tag_ids.map((id) => (
                        <span
                          key={id}
                          className="rounded-full px-1.5 py-0.2 text-[10px]"
                          style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-secondary)' }}
                        >
                          {tagMap.get(id)}
                        </span>
                      ))}
                    </div>
                    <p className="line-clamp-2">{focusedSourceCapsule.raw_content}</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Subtle Footer Stats */}
          <div
            className="flex h-8 shrink-0 items-center justify-between border-t px-4 text-[11px] tabular-nums"
            style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-muted)' }}
          >
            <div className="flex items-center gap-3 whitespace-nowrap">
              <span>{stats.totalChars} 字</span>
              {doc?.view_mode === 'PREVIEW' && <span>原话 {stats.ratio}%</span>}
            </div>
            {doc?.view_mode === 'PREVIEW' && doc.highlight_enabled && (
              <div className="flex items-center gap-3 whitespace-nowrap">
                <span className="flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: 'var(--accent)' }} />
                  <span>原话</span>
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: 'var(--ai-color)' }} />
                  <span>AI 衔接</span>
                </span>
              </div>
            )}
          </div>
        </>
      )}
    </aside>
  );
};
