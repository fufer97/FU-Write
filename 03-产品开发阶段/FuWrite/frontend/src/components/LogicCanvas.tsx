import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowLeftRight,
  Check,
  CheckCheck,
  Copy,
  Edit3,
  FileText,
  Loader2,
  Maximize2,
  MessageCircleQuestion,
  Minus,
  Plus,
  RotateCcw,
  Scissors,
  SearchCheck,
  Sparkles,
  Tag as TagIcon,
  Trash2,
  Undo2,
  Unlink,
} from 'lucide-react';
import { INBOX_TOPIC_ID, type FuWriteStore } from '../store/useFuWriteStore';
import type { Capsule, GapMark, Link, Topic } from '../types/domain';
import { computeReadingOrder } from '../utils/graph';
import { CapsuleEditorCard, type CapsuleEditorCardHandle } from './CapsuleEditorCard';
import { CopilotSprite } from './CopilotSprite';
import { InboxDrawer } from './InboxDrawer';
import {
  FoldedOriginCard,
  GapMarkLayer,
  InterviewBubble,
  SplitPreviewModal,
} from './InterviewAndSplit';
import { CANVAS_CARD_W, LinkLayer, type LinkDraftPreview } from './LinkLayer';
import { RelationWordPopover } from './RelationWordPopover';

interface LogicCanvasProps {
  store: FuWriteStore;
  topic: Topic;
  onHoverDropTopic: (topicId: string | null) => void;
  onRequestGenerateArticle: (forceRegen: boolean) => void;
}

/**
 * F003 + F004 + F005 + F007 Complete Minimalist Logic Canvas.
 * Strictly obeys PSD-008 button visibility thresholds & AGENTS.md UI minimalism principles.
 */
export const LogicCanvas: React.FC<LogicCanvasProps> = ({
  store,
  topic,
  onHoverDropTopic,
  onRequestGenerateArticle,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [cameraGliding, setCameraGliding] = useState(false);
  const cameraGlideTimerRef = useRef<number | null>(null);

  // Real measured heights via ResizeObserver (fixes prototype hardcoded 128px bug)
  const [heightMap, setHeightMap] = useState<Record<string, number>>({});
  const cardElsRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const observerRef = useRef<ResizeObserver | null>(null);

  const [creatingAt, setCreatingAt] = useState<{ x: number; y: number } | null>(null);
  const creatorRef = useRef<CapsuleEditorCardHandle>(null);
  const editorRef = useRef<CapsuleEditorCardHandle>(null);
  const autoFitDoneTopicRef = useRef<string | null>(null);
  const [editingCapId, setEditingCapId] = useState<string | null>(null);
  const [editingLink, setEditingLink] = useState<{ link: Link; x: number; y: number } | null>(null);

  const [blankCtx, setBlankCtx] = useState<{ x: number; y: number; worldX: number; worldY: number } | null>(null);
  const [cardCtx, setCardCtx] = useState<{ x: number; y: number; cap: Capsule } | null>(null);
  const [linkCtx, setLinkCtx] = useState<{ x: number; y: number; link: Link; midX: number; midY: number } | null>(null);

  const [inboxDropHover, setInboxDropHover] = useState(false);
  const [draggingCap, setDraggingCap] = useState<{
    cap: Capsule;
    startClientX: number;
    startClientY: number;
    curX: number;
    curY: number;
    velX: number;
    moved: boolean;
  } | null>(null);

  const [linkDraft, setLinkDraft] = useState<LinkDraftPreview | null>(null);
  const [hoveredTargetCapId, setHoveredTargetCapId] = useState<string | null>(null);

  const isArchived = topic.status === 'ARCHIVED';
  const isBusyThisTopic = store.state.aiBusyTopicId === topic.topic_id;
  const isSynthesizing = isBusyThisTopic && store.state.aiBusyKind === 'article';

  const topicCapsules = useMemo(
    () =>
      store.state.capsules.filter(
        (c) => c.topic_id === topic.topic_id && c.status === 'ACTIVE' && !c.is_folded_origin
      ),
    [store.state.capsules, topic.topic_id]
  );

  const foldedOriginCaps = useMemo(
    () =>
      store.state.capsules.filter(
        (c) => c.topic_id === topic.topic_id && c.status === 'ACTIVE' && c.is_folded_origin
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

  const topicGaps = useMemo(
    () => store.state.gapMarks.filter((g) => g.topic_id === topic.topic_id && g.status === 'OPEN'),
    [store.state.gapMarks, topic.topic_id]
  );

  const activeInterview = useMemo(
    () =>
      store.state.interviews.find(
        (iv) => iv.topic_id === topic.topic_id && iv.status === 'ACTIVE'
      ) ?? null,
    [store.state.interviews, topic.topic_id]
  );

  const confirmedLinks = useMemo(
    () => topicLinks.filter((l) => l.confirm_status === 'CONFIRMED'),
    [topicLinks]
  );
  const unconfirmedCount = useMemo(
    () => topicLinks.filter((l) => l.confirm_status === 'AI_SUGGESTED').length,
    [topicLinks]
  );

  const readingOrder = useMemo(
    () => computeReadingOrder(topicCapsules, topicLinks),
    [topicCapsules, topicLinks]
  );

  const existingArticle = useMemo(
    () => store.state.articleDocs.find((d) => d.topic_id === topic.topic_id && d.plain_markdown.trim().length > 0),
    [store.state.articleDocs, topic.topic_id]
  );

  // PSD-008 strict button visibility gates
  const canRunAiCanvas = !isArchived && topicCapsules.length >= 2;
  const canGenerateArticle =
    !isArchived &&
    (topicCapsules.length === 1 || (topicCapsules.length >= 2 && confirmedLinks.length >= 1));

  const tagMap = useMemo(
    () => new Map(store.state.tags.map((t) => [t.tag_id, t.name])),
    [store.state.tags]
  );

  // Reset transient states on topic switch
  useEffect(() => {
    setCreatingAt(null);
    setEditingCapId(null);
    setEditingLink(null);
    setBlankCtx(null);
    setCardCtx(null);
    setLinkCtx(null);
  }, [topic.topic_id]);

  // Global click closes context menus
  useEffect(() => {
    const close = () => {
      setBlankCtx(null);
      setCardCtx(null);
      setLinkCtx(null);
    };
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, []);

  // ResizeObserver for exact card height measurement
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      setHeightMap((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const entry of entries) {
          const cid = (entry.target as HTMLElement).getAttribute('data-capsule-id');
          if (!cid) continue;
          const h = Math.round((entry.target as HTMLElement).offsetHeight || entry.contentRect.height);
          if (h > 0 && next[cid] !== h) {
            next[cid] = h;
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    });
    observerRef.current = ro;
    cardElsRef.current.forEach((el) => ro.observe(el));
    return () => ro.disconnect();
  }, []);

  const bindCardRef = useCallback((cid: string, el: HTMLDivElement | null) => {
    const prev = cardElsRef.current.get(cid);
    if (prev && observerRef.current) observerRef.current.unobserve(prev);
    if (el) {
      cardElsRef.current.set(cid, el);
      observerRef.current?.observe(el);
    } else {
      cardElsRef.current.delete(cid);
    }
  }, []);

  // Mac trackpad two-finger pan & cursor-anchored pinch/⌘-wheel zoom
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const rect = el.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        setZoom((z) => {
          const next = Math.min(1.5, Math.max(0.25, z * (1 - e.deltaY * 0.008)));
          const ratio = next / z;
          setPan((p) => ({
            x: mx - (mx - p.x) * ratio,
            y: my - (my - p.y) * ratio,
          }));
          return next;
        });
      } else {
        setPan((p) => ({ x: p.x - e.deltaX, y: p.y - e.deltaY }));
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // Card drag (move on canvas OR cross-zone drag to sidebar / inbox button)
  useEffect(() => {
    if (!draggingCap) return;
    const onMove = (e: MouseEvent) => {
      const dx = (e.clientX - draggingCap.startClientX) / zoom;
      const dy = (e.clientY - draggingCap.startClientY) / zoom;
      const moved = draggingCap.moved || Math.hypot(dx, dy) > 3;
      const nextX = draggingCap.cap.pos_x + dx;
      const nextY = draggingCap.cap.pos_y + dy;
      const velX = nextX - draggingCap.curX;

      const el = document.elementFromPoint(e.clientX, e.clientY);
      const dropZone = el?.closest('[data-drop-topic-id]') as HTMLElement | null;
      const tid = dropZone?.getAttribute('data-drop-topic-id') ?? null;
      setInboxDropHover(tid === INBOX_TOPIC_ID);
      onHoverDropTopic(tid && tid !== topic.topic_id ? tid : null);

      setDraggingCap((prev) => (prev ? { ...prev, curX: nextX, curY: nextY, velX, moved } : null));
    };

    const onUp = (e: MouseEvent) => {
      const snap = draggingCap;
      setDraggingCap(null);
      setInboxDropHover(false);
      onHoverDropTopic(null);
      if (!snap.moved) return;

      const el = document.elementFromPoint(e.clientX, e.clientY);
      const dropZone = el?.closest('[data-drop-topic-id]') as HTMLElement | null;
      const targetTopicId = dropZone?.getAttribute('data-drop-topic-id');
      if (targetTopicId && targetTopicId !== topic.topic_id) {
        void store.moveCapsule(snap.cap.capsule_id, targetTopicId, undefined, snap.cap.version);
      } else {
        void store.updateCapsule({
          capsule_id: snap.cap.capsule_id,
          pos_x: Math.round(snap.curX),
          pos_y: Math.round(snap.curY),
          expected_version: snap.cap.version,
          prevPos: { x: snap.cap.pos_x, y: snap.cap.pos_y },
        });
      }
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [draggingCap, onHoverDropTopic, store, topic.topic_id, zoom]);

  // Manual link anchor drag -> magnetic snap + auto-open RelationWordPopover at midpoint (F003)
  useEffect(() => {
    if (!linkDraft) return;
    const onMove = (e: MouseEvent) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const wx = (e.clientX - rect.left - pan.x) / zoom;
      const wy = (e.clientY - rect.top - pan.y) / zoom;

      // 16px magnetic snap hit detection
      const hit = topicCapsules.find((c) => {
        if (c.capsule_id === linkDraft.sourceId) return false;
        const h = heightMap[c.capsule_id] ?? 116;
        return wx >= c.pos_x - 16 && wx <= c.pos_x + CANVAS_CARD_W + 16 && wy >= c.pos_y - 16 && wy <= c.pos_y + h + 16;
      });
      setHoveredTargetCapId(hit?.capsule_id ?? null);
      setLinkDraft((prev) => (prev ? { ...prev, toX: wx, toY: wy } : null));
    };

    const onUp = async () => {
      const snap = linkDraft;
      const targetId = hoveredTargetCapId;
      setLinkDraft(null);
      setHoveredTargetCapId(null);
      if (!targetId) return;

      const created = await store.createManualLink(topic.topic_id, snap.sourceId, targetId);
      if (created) {
        const src = topicCapsules.find((c) => c.capsule_id === snap.sourceId);
        const tgt = topicCapsules.find((c) => c.capsule_id === targetId);
        if (src && tgt) {
          const midX = (src.pos_x + tgt.pos_x + CANVAS_CARD_W) / 2;
          const midY = (src.pos_y + tgt.pos_y + 116) / 2;
          setEditingLink({ link: created, x: midX, y: midY });
        }
      }
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [heightMap, hoveredTargetCapId, linkDraft, pan.x, pan.y, store, topic.topic_id, topicCapsules, zoom]);

  // Blank canvas drag to pan
  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0 || e.target !== e.currentTarget) return;
    // Blank click while creating/editing: empty -> discard; has content/tags -> save (same as「保存」)
    if (creatingAt) creatorRef.current?.handleBlankClick();
    if (editingCapId) editorRef.current?.handleBlankClick();
    if (editingLink) setEditingLink(null);

    const startX = e.clientX;
    const startY = e.clientY;
    const origPan = { ...pan };
    const onMove = (me: MouseEvent) => {
      setPan({ x: origPan.x + (me.clientX - startX), y: origPan.y + (me.clientY - startY) });
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleCanvasDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isArchived || e.target !== e.currentTarget) return;
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const maxScreenX = Math.max(16, rect.width - 324);
    const maxScreenY = Math.max(16, rect.height - 220);
    const screenX = Math.max(16, Math.min(maxScreenX, e.clientX - rect.left));
    const screenY = Math.max(16, Math.min(maxScreenY, e.clientY - rect.top));
    const x = Math.round((screenX - pan.x) / zoom);
    const y = Math.round((screenY - pan.y) / zoom);
    setEditingCapId(null);
    setCreatingAt({ x, y });
  };

  const fitView = useCallback(() => {
    setCameraGliding(true);
    if (cameraGlideTimerRef.current) window.clearTimeout(cameraGlideTimerRef.current);
    cameraGlideTimerRef.current = window.setTimeout(() => setCameraGliding(false), 520);

    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || topicCapsules.length === 0) {
      setPan({ x: 0, y: 0 });
      setZoom(1);
      return;
    }
    const minX = Math.min(...topicCapsules.map((c) => c.pos_x));
    const maxX = Math.max(...topicCapsules.map((c) => c.pos_x + CANVAS_CARD_W));
    const minY = Math.min(...topicCapsules.map((c) => c.pos_y));
    const maxY = Math.max(...topicCapsules.map((c) => c.pos_y + (heightMap[c.capsule_id] ?? 116)));
    const w = maxX - minX + 128;
    const h = maxY - minY + 128;
    // Zoom is clamped to (0, 100%]: never magnify above 100%
    const nextZ = Math.min(1, Math.max(0.2, Math.min(rect.width / w, rect.height / h)));
    setZoom(nextZ);
    setPan({
      x: rect.width / 2 - ((minX + maxX) / 2) * nextZ,
      y: rect.height / 2 - ((minY + maxY) / 2) * nextZ,
    });
  }, [heightMap, topicCapsules]);

  useEffect(() => {
    return () => {
      if (cameraGlideTimerRef.current) window.clearTimeout(cameraGlideTimerRef.current);
    };
  }, []);

  // Auto-fit camera once per topic entry (setting「自动调整画布比例」, default ON, zoom <= 100%)
  useEffect(() => {
    autoFitDoneTopicRef.current = null;
  }, [topic.topic_id]);

  useEffect(() => {
    if (!store.state.appPref.auto_fit_canvas) return;
    if (autoFitDoneTopicRef.current === topic.topic_id) return;
    if (topicCapsules.length === 0) return;
    if (!topicCapsules.every((c) => heightMap[c.capsule_id])) return;
    autoFitDoneTopicRef.current = topic.topic_id;
    fitView();
  }, [fitView, heightMap, store.state.appPref.auto_fit_canvas, topic.topic_id, topicCapsules]);

  const handleDropFromInboxDrawer = useCallback(
    (cap: Capsule, clientX: number, clientY: number) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      // Only drop if cursor released inside canvas bounds (smooth bounce-back otherwise)
      if (
        clientX < rect.left ||
        clientX > rect.right ||
        clientY < rect.top ||
        clientY > rect.bottom
      ) {
        return;
      }
      const wx = Math.round((clientX - rect.left - pan.x) / zoom - CANVAS_CARD_W / 2);
      const wy = Math.round((clientY - rect.top - pan.y) / zoom - 40);
      void store.moveCapsule(cap.capsule_id, topic.topic_id, { x: wx, y: wy }, cap.version);
    },
    [pan.x, pan.y, store, topic.topic_id, zoom]
  );

  const dragOverrides = useMemo(() => {
    if (!draggingCap) return {};
    return { [draggingCap.cap.capsule_id]: { x: draggingCap.curX, y: draggingCap.curY } };
  }, [draggingCap]);

  return (
    <section className="relative flex h-full min-w-0 flex-1 flex-col overflow-hidden">
      {/* Crisp Minimal Top Bar — strictly obeys PSD-008 visibility gates */}
      <div
        className="flex h-[48px] shrink-0 items-center justify-between gap-3 border-b px-5"
        style={{ backgroundColor: 'var(--bg-window)', borderColor: 'var(--border-hairline)' }}
      >
        <div className="flex min-w-0 items-center gap-2">
          <h1 className="truncate text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>
            {topic.title}
          </h1>
          {isArchived && (
            <>
              <span
                className="flex items-center gap-1 whitespace-nowrap shrink-0 rounded-full px-2 py-0.5 text-[11px]"
                style={{ backgroundColor: 'var(--bg-tag)', color: 'var(--text-muted)' }}
              >
                <Archive size={11} />
                已归档
              </span>
              <button
                type="button"
                onClick={() => void store.restoreArchivedTopic(topic.topic_id)}
                className="flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1 text-[11.5px] font-medium hover:bg-[var(--bg-surface-hover)]"
                style={{ color: 'var(--accent)' }}
              >
                <RotateCcw size={12} />
                恢复
              </button>
            </>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {!isArchived && topicLinks.length >= 1 && (
            <button
              type="button"
              disabled={isBusyThisTopic}
              onClick={() => void store.clearAllTopicLinks(topic.topic_id)}
              className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border px-2.5 py-1.5 text-[12px] font-medium transition-colors hover:bg-[var(--bg-surface-hover)] disabled:opacity-55"
              style={{ borderColor: 'var(--border-strong)', color: 'var(--text-secondary)' }}
            >
              <Unlink size={13} />
              <span>清空连线</span>
            </button>
          )}

          {canRunAiCanvas && (
            <>
              <button
                type="button"
                disabled={isBusyThisTopic}
                onClick={() => void store.runAiLink(topic.topic_id)}
                className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border px-2.5 py-1.5 text-[12px] font-medium transition-colors hover:bg-[var(--bg-surface-hover)] disabled:opacity-55"
                style={{ borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
              >
                <CopilotSprite
                  mood={isBusyThisTopic && store.state.aiBusyKind === 'link' ? 'thinking' : 'idle'}
                  size={16}
                />
                <span>AI 关联</span>
              </button>

              <button
                type="button"
                disabled={isBusyThisTopic}
                onClick={() => void store.findCanvasGaps(topic.topic_id)}
                className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border px-2.5 py-1.5 text-[12px] font-medium transition-colors hover:bg-[var(--bg-surface-hover)] disabled:opacity-55"
                style={{ borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
              >
                {isBusyThisTopic && store.state.aiBusyKind === 'gap' ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <SearchCheck size={13} style={{ color: 'var(--ai-color)' }} />
                )}
                <span>帮我查漏</span>
              </button>
            </>
          )}

          {canGenerateArticle && (
            <button
              type="button"
              disabled={isBusyThisTopic}
              onClick={() => onRequestGenerateArticle(Boolean(existingArticle))}
              className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 text-[12px] font-medium transition-transform active:scale-95 disabled:opacity-55"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
            >
              {isSynthesizing ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <FileText size={13} />
              )}
              <span>生成文章</span>
            </button>
          )}
        </div>
      </div>

      {/* Infinite Dot-Grid Canvas */}
      <div
        ref={containerRef}
        onMouseDown={handleCanvasMouseDown}
        onDoubleClick={handleCanvasDoubleClick}
        onContextMenu={(e) => {
          if (e.target !== e.currentTarget) return;
          e.preventDefault();
          const rect = containerRef.current?.getBoundingClientRect();
          if (!rect) return;
          setBlankCtx({
            x: e.clientX,
            y: e.clientY,
            worldX: Math.round((e.clientX - rect.left - pan.x) / zoom),
            worldY: Math.round((e.clientY - rect.top - pan.y) / zoom),
          });
        }}
        className="canvas-dot-grid relative flex-1 overflow-hidden"
        style={{
          backgroundPosition: `${pan.x}px ${pan.y}px`,
          backgroundSize: `${22 * zoom}px ${22 * zoom}px`,
        }}
      >
        {topicCapsules.length === 0 && foldedOriginCaps.length === 0 && !creatingAt && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2.5 opacity-75">
            <CopilotSprite mood={isArchived ? 'offline' : 'idle'} size={32} />
            {!isArchived && (
              <span className="text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
                双击空白贴入灵感
              </span>
            )}
          </div>
        )}

        {/* World transform container */}
        <div
          data-camera-glide={cameraGliding ? 'true' : 'false'}
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: '0 0',
          }}
          className="canvas-world pointer-events-none absolute inset-0"
        >
          {/* SVG & Pill Links */}
          <LinkLayer
            capsules={topicCapsules}
            links={topicLinks}
            heightMap={heightMap}
            dragOverrides={dragOverrides}
            preview={linkDraft}
            readOnly={isArchived}
            recentlyAddedIds={store.state.recentlyAddedLinkIds}
            recentlySolidifiedId={store.state.recentlySolidifiedLinkId}
            flashingDupId={store.state.flashingDupLinkId}
            synthesizing={isSynthesizing}
            onEditLink={(link, x, y) => setEditingLink({ link, x, y })}
            onConfirmLink={(link) => void store.confirmLink(link)}
            onDisconnectLink={(link) => void store.disconnectLink(link)}
            onLinkContextMenu={(e, link, midX, midY) =>
              setLinkCtx({ x: e.clientX, y: e.clientY, link, midX, midY })
            }
          />

          {/* Gap Marks (F007) */}
          <GapMarkLayer
            gaps={topicGaps}
            capsules={topicCapsules}
            heightMap={heightMap}
            readOnly={isArchived}
            onStartInterviewFromGap={(gap: GapMark) =>
              void store.startInterview(topic.topic_id, gap.anchor_capsule_ids[0], gap.gap_id)
            }
            onDismissGap={(gid) => void store.dismissGapMark(gid)}
          />

          {/* Folded Parent Originals (F007) */}
          {foldedOriginCaps.map((cap) => (
            <FoldedOriginCard
              key={cap.capsule_id}
              capsule={cap}
              zoom={zoom}
              readOnly={isArchived}
              onMoveEnd={(x, y) =>
                void store.updateCapsule({
                  capsule_id: cap.capsule_id,
                  pos_x: x,
                  pos_y: y,
                  prevPos: { x: cap.pos_x, y: cap.pos_y },
                })
              }
            />
          ))}

          {/* Active Capsules */}
          {topicCapsules.map((cap) => {
            const isDragging = draggingCap?.cap.capsule_id === cap.capsule_id;
            const x = isDragging ? draggingCap.curX : cap.pos_x;
            const y = isDragging ? draggingCap.curY : cap.pos_y;
            const tilt = isDragging ? Math.max(-3.5, Math.min(3.5, draggingCap.velX * 0.2)) : 0;
            const orderNo = readingOrder[cap.capsule_id];
            const isParticipating = orderNo !== undefined;
            const isTargetGlow = hoveredTargetCapId === cap.capsule_id;
            const canSplit = !isArchived && cap.char_count > 80;

            if (editingCapId === cap.capsule_id) {
              return (
                <div
                  key={cap.capsule_id}
                  style={{ left: x, top: y }}
                  className="pointer-events-auto absolute z-30"
                >
                  <CapsuleEditorCard
                    ref={editorRef}
                    initialContent={cap.raw_content}
                    initialTags={cap.tag_ids.map((id) => tagMap.get(id) ?? '').filter(Boolean)}
                    allTags={store.state.tags}
                    allCapsules={store.state.capsules}
                    soundEnabled={store.state.appPref.sound_enabled}
                    onSave={async (raw, tagNames) => {
                      await store.updateCapsule({
                        capsule_id: cap.capsule_id,
                        raw_content: raw,
                        tag_names: tagNames,
                        expected_version: cap.version,
                      });
                      setEditingCapId(null);
                    }}
                    onCancel={() => setEditingCapId(null)}
                  />
                </div>
              );
            }

            return (
              <div
                key={cap.capsule_id}
                ref={(el) => bindCardRef(cap.capsule_id, el)}
                data-capsule-id={cap.capsule_id}
                style={{
                  left: x,
                  top: y,
                  width: CANVAS_CARD_W,
                  transform: `rotate(${tilt}deg)`,
                  opacity: isSynthesizing && !isParticipating ? 0.55 : 1,
                  animationDelay: isSynthesizing && orderNo ? `${(orderNo - 1) * 110}ms` : undefined,
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: isTargetGlow ? 'var(--accent)' : 'var(--border-hairline)',
                  boxShadow: isTargetGlow
                    ? '0 0 0 3px var(--accent-soft), var(--shadow-card-hover)'
                    : isDragging
                      ? 'var(--shadow-drag)'
                      : 'var(--shadow-card)',
                }}
                onMouseDown={(e) => {
                  if (isArchived || e.button !== 0) return;
                  e.stopPropagation();
                  setDraggingCap({
                    cap,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    curX: cap.pos_x,
                    curY: cap.pos_y,
                    velX: 0,
                    moved: false,
                  });
                }}
                onDoubleClick={(e) => {
                  if (isArchived) return;
                  e.stopPropagation();
                  setEditingCapId(cap.capsule_id);
                }}
                onContextMenu={(e) => {
                  if (isArchived) return;
                  e.preventDefault();
                  e.stopPropagation();
                  setCardCtx({ x: e.clientX, y: e.clientY, cap });
                }}
                className={`group pointer-events-auto absolute rounded-[16px] border p-3.5 transition-[opacity,box-shadow,border-color] ${
                  isArchived ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
                } ${isSynthesizing && isParticipating ? 'anim-synth-pulse' : ''}`}
              >
                {/* Reading order corner badge (only shown on participating cards per PSD-008) */}
                {orderNo !== undefined && (
                  <span
                    className="pointer-events-none absolute top-2 right-2.5 text-[10.5px] font-semibold"
                    style={{ color: 'var(--text-muted)', opacity: 0.7 }}
                  >
                    {orderNo}
                  </span>
                )}

                <p
                  className="selectable-text pr-4 whitespace-pre-wrap break-words text-[13px] leading-relaxed"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {cap.raw_content}
                </p>

                {(cap.tag_ids.length > 0 || canSplit) && (
                  <div className="mt-2.5 flex items-end justify-between gap-2">
                    <div className="flex flex-wrap gap-1">
                      {cap.tag_ids.map((tid) => {
                        const name = tagMap.get(tid);
                        if (!name) return null;
                        return (
                          <span
                            key={tid}
                            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px]"
                            style={{ backgroundColor: 'var(--bg-tag)', color: 'var(--text-secondary)' }}
                          >
                            <TagIcon size={10} className="shrink-0 opacity-65" />
                            <span>{name}</span>
                          </span>
                        );
                      })}
                    </div>

                    {canSplit && (
                      <button
                        type="button"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={() => void store.previewCapsuleSplit(cap.capsule_id, topic.topic_id)}
                        className="flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-medium opacity-75 transition-opacity hover:opacity-100"
                        style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                      >
                        <Scissors size={10.5} />
                        拆解
                      </button>
                    )}
                  </div>
                )}

                {/* Dual Magnetic Link Anchors (Right-Middle + Bottom-Middle) */}
                {!isArchived && (
                  <>
                    <button
                      type="button"
                      aria-label="向右连线"
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        const h = heightMap[cap.capsule_id] ?? 116;
                        setLinkDraft({
                          sourceId: cap.capsule_id,
                          port: 'right',
                          toX: cap.pos_x + CANVAS_CARD_W,
                          toY: cap.pos_y + h / 2,
                        });
                      }}
                      className="absolute top-1/2 -right-2 h-3.5 w-3.5 -translate-y-1/2 cursor-crosshair rounded-full border-2 opacity-0 transition-opacity group-hover:opacity-100"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--accent)',
                      }}
                    />
                    <button
                      type="button"
                      aria-label="向下连线"
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        const h = heightMap[cap.capsule_id] ?? 116;
                        setLinkDraft({
                          sourceId: cap.capsule_id,
                          port: 'bottom',
                          toX: cap.pos_x + CANVAS_CARD_W / 2,
                          toY: cap.pos_y + h,
                        });
                      }}
                      className="absolute -bottom-2 left-1/2 h-3.5 w-3.5 -translate-x-1/2 cursor-crosshair rounded-full border-2 opacity-0 transition-opacity group-hover:opacity-100"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--accent)',
                      }}
                    />
                  </>
                )}
              </div>
            );
          })}

          {/* Inline Create Editor */}
          {creatingAt && (
            <div
              style={{ left: creatingAt.x, top: creatingAt.y }}
              className="pointer-events-auto absolute z-30"
            >
              <CapsuleEditorCard
                ref={creatorRef}
                allTags={store.state.tags}
                allCapsules={store.state.capsules}
                soundEnabled={store.state.appPref.sound_enabled}
                onSave={async (raw, tagNames) => {
                  await store.createCapsule({
                    topic_id: topic.topic_id,
                    raw_content: raw,
                    tag_names: tagNames,
                    source_type: 'CANVAS',
                    pos_x: creatingAt.x,
                    pos_y: creatingAt.y,
                  });
                  setCreatingAt(null);
                }}
                onCancel={() => setCreatingAt(null)}
              />
            </div>
          )}

          {/* Relation Word Popover */}
          {editingLink && (
            <RelationWordPopover
              link={editingLink.link}
              x={editingLink.x}
              y={editingLink.y}
              relWords={store.state.relWords}
              soundEnabled={store.state.appPref.sound_enabled}
              onSelect={async (label, isCustom) => {
                await store.updateLinkLabel(editingLink.link, label, isCustom);
              }}
              onClose={() => setEditingLink(null)}
            />
          )}

          {/* Local Multi-turn Interview Bubble (F007) */}
          {activeInterview && (
            <InterviewBubble
              session={activeInterview}
              anchorCapsule={topicCapsules.find((c) => c.capsule_id === activeInterview.target_capsule_id)}
              busy={isBusyThisTopic && store.state.aiBusyKind === 'interview'}
              soundEnabled={store.state.appPref.sound_enabled}
              onSubmitAnswer={async (ans) => {
                await store.answerInterview(activeInterview.interview_id, ans);
              }}
              onSkipQuestion={async () => {
                await store.skipInterviewQuestion(activeInterview.interview_id);
              }}
              onClose={() => void store.closeInterview(activeInterview.interview_id)}
            />
          )}
        </div>

        {/* Bottom Unconfirmed AI Suggestions Bar (appears ONLY when unconfirmedCount > 0, auto-hides at 0) */}
        {!isArchived && unconfirmedCount > 0 && (
          <div
            className="glass-surface anim-pop-in absolute bottom-5 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full border px-3.5 py-2"
            style={{ borderColor: 'var(--ai-pill-border)', boxShadow: 'var(--shadow-float)' }}
          >
            <span className="whitespace-nowrap text-[12px]" style={{ color: 'var(--ai-color)' }}>
              {unconfirmedCount} 条待确认
            </span>
            <button
              type="button"
              onClick={() => void store.confirmAllLinks(topic.topic_id)}
              className="flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-full px-3 py-1 text-[12px] font-medium"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
            >
              <CheckCheck size={13} />
              全部确认
            </button>
            <button
              type="button"
              onClick={() => void store.revertAiLayout(topic.topic_id)}
              className="flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-full border px-3 py-1 text-[12px] hover:bg-[var(--bg-surface-hover)]"
              style={{ borderColor: 'var(--border-strong)', color: 'var(--text-secondary)' }}
            >
              <Undo2 size={12} />
              撤销本次关联
            </button>
          </div>
        )}

        {/* Bottom-left zoom & true bounding-box fit controls */}
        <div
          className="glass-surface absolute bottom-4 left-4 z-20 flex items-center gap-0.5 rounded-full border px-1.5 py-1"
          style={{ borderColor: 'var(--border-hairline)', boxShadow: 'var(--shadow-card)' }}
        >
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.25, Number((z - 0.1).toFixed(2))))}
            aria-label="缩小"
            className="cursor-pointer rounded-full p-1 hover:bg-[var(--bg-surface-hover)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Minus size={12} />
          </button>
          <span className="min-w-[38px] text-center text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.5, Number((z + 0.1).toFixed(2))))}
            aria-label="放大"
            className="cursor-pointer rounded-full p-1 hover:bg-[var(--bg-surface-hover)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Plus size={12} />
          </button>
          <button
            type="button"
            onClick={fitView}
            title="适配视图"
            aria-label="适配视图"
            className="cursor-pointer rounded-full p-1 hover:bg-[var(--bg-surface-hover)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Maximize2 size={12} />
          </button>
        </div>

        {/* Bottom-right Floating Inbox Drawer */}
        <InboxDrawer
          store={store}
          topic={topic}
          topicCapsules={topicCapsules}
          isDropHovering={inboxDropHover}
          onDropCapsuleToCanvas={handleDropFromInboxDrawer}
        />
      </div>

      {/* Blank canvas right-click menu */}
      {blankCtx && (
        <div
          className="glass-surface anim-pop-in fixed z-50 min-w-[144px] rounded-xl border p-1"
          style={{
            left: blankCtx.x,
            top: blankCtx.y,
            borderColor: 'var(--border-strong)',
            boxShadow: 'var(--shadow-float)',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {!isArchived && (
            <button
              type="button"
              onClick={() => {
                const { worldX, worldY } = blankCtx;
                setBlankCtx(null);
                setCreatingAt({ x: worldX, y: worldY });
              }}
              className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] hover:bg-[var(--bg-surface-hover)]"
              style={{ color: 'var(--text-primary)' }}
            >
              <Plus size={12.5} />
              输入灵感
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setBlankCtx(null);
              fitView();
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] hover:bg-[var(--bg-surface-hover)]"
            style={{ color: 'var(--text-primary)' }}
          >
            <Maximize2 size={12.5} />
            适配画布视图
          </button>
          {canRunAiCanvas && (
            <>
              <button
                type="button"
                onClick={() => {
                  setBlankCtx(null);
                  void store.runAiLink(topic.topic_id);
                }}
                className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] hover:bg-[var(--bg-surface-hover)]"
                style={{ color: 'var(--accent)' }}
              >
                <Sparkles size={12.5} />
                AI 关联
              </button>
              <button
                type="button"
                onClick={() => {
                  setBlankCtx(null);
                  void store.findCanvasGaps(topic.topic_id);
                }}
                className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] hover:bg-[var(--bg-surface-hover)]"
                style={{ color: 'var(--ai-color)' }}
              >
                <SearchCheck size={12.5} />
                帮我查漏
              </button>
            </>
          )}
        </div>
      )}

      {/* Card right-click menu */}
      {cardCtx && !isArchived && (
        <div
          className="glass-surface anim-pop-in fixed z-50 min-w-[144px] rounded-xl border p-1"
          style={{
            left: cardCtx.x,
            top: cardCtx.y,
            borderColor: 'var(--border-strong)',
            boxShadow: 'var(--shadow-float)',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => {
              const cid = cardCtx.cap.capsule_id;
              setCardCtx(null);
              setEditingCapId(cid);
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] hover:bg-[var(--bg-surface-hover)]"
            style={{ color: 'var(--text-primary)' }}
          >
            <Edit3 size={12.5} />
            编辑
          </button>
          <button
            type="button"
            onClick={() => {
              const cid = cardCtx.cap.capsule_id;
              setCardCtx(null);
              void store.copyCapsule(cid, topic.topic_id);
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] hover:bg-[var(--bg-surface-hover)]"
            style={{ color: 'var(--text-primary)' }}
          >
            <Copy size={12.5} />
            复制副本
          </button>
          <button
            type="button"
            onClick={() => {
              const cid = cardCtx.cap.capsule_id;
              setCardCtx(null);
              void store.startInterview(topic.topic_id, cid, null);
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] hover:bg-[var(--bg-surface-hover)]"
            style={{ color: 'var(--ai-color)' }}
          >
            <MessageCircleQuestion size={12.5} />
            发起追问
          </button>
          {cardCtx.cap.char_count > 80 && (
            <button
              type="button"
              onClick={() => {
                const cid = cardCtx.cap.capsule_id;
                setCardCtx(null);
                void store.previewCapsuleSplit(cid, topic.topic_id);
              }}
              className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] hover:bg-[var(--bg-surface-hover)]"
              style={{ color: 'var(--accent)' }}
            >
              <Scissors size={12.5} />
              拆解
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              const cid = cardCtx.cap.capsule_id;
              setCardCtx(null);
              void store.softDeleteCapsule(cid);
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] hover:bg-[var(--danger-soft)]"
            style={{ color: 'var(--danger)' }}
          >
            <Trash2 size={12.5} />
            删除
          </button>
        </div>
      )}

      {/* Link right-click menu */}
      {linkCtx && !isArchived && (
        <div
          className="glass-surface anim-pop-in fixed z-50 min-w-[140px] rounded-xl border p-1"
          style={{
            left: linkCtx.x,
            top: linkCtx.y,
            borderColor: 'var(--border-strong)',
            boxShadow: 'var(--shadow-float)',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {linkCtx.link.confirm_status === 'AI_SUGGESTED' && (
            <button
              type="button"
              onClick={() => {
                const l = linkCtx.link;
                setLinkCtx(null);
                void store.confirmLink(l);
              }}
              className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] hover:bg-[var(--bg-surface-hover)]"
              style={{ color: 'var(--accent)' }}
            >
              <Check size={12.5} />
              确认关系
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              const { link, midX, midY } = linkCtx;
              setLinkCtx(null);
              setEditingLink({ link, x: midX, y: midY });
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] hover:bg-[var(--bg-surface-hover)]"
            style={{ color: 'var(--text-primary)' }}
          >
            <Edit3 size={12.5} />
            修改关系词
          </button>
          <button
            type="button"
            onClick={() => {
              const l = linkCtx.link;
              setLinkCtx(null);
              void store.reverseLinkDirection(l);
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] hover:bg-[var(--bg-surface-hover)]"
            style={{ color: 'var(--text-primary)' }}
          >
            <ArrowLeftRight size={12.5} />
            调换方向
          </button>
          <button
            type="button"
            onClick={() => {
              const l = linkCtx.link;
              setLinkCtx(null);
              void store.disconnectLink(l);
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] hover:bg-[var(--danger-soft)]"
            style={{ color: 'var(--danger)' }}
          >
            <Unlink size={12.5} />
            断开
          </button>
        </div>
      )}

      {/* Split Preview Modal (F007) */}
      <SplitPreviewModal
        preview={store.state.splitPreview}
        onConfirm={async (parentId, drafts) => {
          await store.confirmCapsuleSplit(parentId, drafts);
        }}
        onCancel={store.cancelSplitPreview}
      />
    </section>
  );
};
