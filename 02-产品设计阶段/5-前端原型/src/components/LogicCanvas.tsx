import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Maximize2,
  MessageCircleQuestion,
  Minus,
  Plus,
  RotateCcw,
  Scissors,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react';
import type { AppStore } from '../store/useAppStore';
import type { Capsule, GapMark, Link } from '../types/domain';
import { computeReadingOrder } from '../utils/graph';
import { playSound } from '../utils/sound';
import { CopilotSprite } from './CopilotSprite';
import { InboxDrawer } from './InboxDrawer';

interface LogicCanvasProps {
  store: AppStore;
}

const CARD_W = 264;
const CARD_EST_H = 128;

function bezierPath(x1: number, y1: number, x2: number, y2: number): { d: string; mx: number; my: number } {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const bend = Math.min(110, Math.max(44, Math.hypot(dx, dy) * 0.28));
  const c1x = x1 + (Math.abs(dx) >= Math.abs(dy) ? Math.sign(dx || 1) * bend : 0);
  const c1y = y1 + (Math.abs(dx) < Math.abs(dy) ? Math.sign(dy || 1) * bend : 0);
  const c2x = x2 - (Math.abs(dx) >= Math.abs(dy) ? Math.sign(dx || 1) * bend : 0);
  const c2y = y2 - (Math.abs(dx) < Math.abs(dy) ? Math.sign(dy || 1) * bend : 0);
  const mx = 0.125 * x1 + 0.375 * c1x + 0.375 * c2x + 0.125 * x2;
  const my = 0.125 * y1 + 0.375 * c1y + 0.375 * c2y + 0.125 * y2;
  return {
    d: `M ${x1} ${y1} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${x2} ${y2}`,
    mx,
    my,
  };
}

function anchorEndpoints(src: Capsule, tgt: Capsule) {
  const sx = src.pos_x + CARD_W / 2;
  const sy = src.pos_y + CARD_EST_H / 2;
  const tx = tgt.pos_x + CARD_W / 2;
  const ty = tgt.pos_y + CARD_EST_H / 2;
  const dx = tx - sx;
  const dy = ty - sy;

  if (Math.abs(dx) > Math.abs(dy)) {
    return dx >= 0
      ? { x1: src.pos_x + CARD_W, y1: sy, x2: tgt.pos_x, y2: ty }
      : { x1: src.pos_x, y1: sy, x2: tgt.pos_x + CARD_W, y2: ty };
  }
  return dy >= 0
    ? { x1: sx, y1: src.pos_y + CARD_EST_H, x2: tx, y2: tgt.pos_y }
    : { x1: sx, y1: src.pos_y, x2: tx, y2: tgt.pos_y + CARD_EST_H };
}

export const LogicCanvas: React.FC<LogicCanvasProps> = ({ store }) => {
  const canvasRef = useRef<HTMLDivElement>(null);

  // Pan & zoom viewport
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);

  // Double-click inline capsule creator OR edit existing capsule
  const [editorCard, setEditorCard] = useState<{
    mode: 'create' | 'edit';
    capsuleId?: string;
    x: number;
    y: number;
    content: string;
    tags: string[];
    tagInput: string;
  } | null>(null);

  // Dragging capsule on canvas (with velocity-coupled micro-tilt & drop-to-inbox magnet)
  const [dragCap, setDragCap] = useState<{
    id: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    tilt: number;
    overInbox: boolean;
  } | null>(null);
  const lastDragXRef = useRef(0);

  // Panning background or marquee selection in Inbox
  const [panDrag, setPanDrag] = useState<{ startX: number; startY: number; origPanX: number; origPanY: number } | null>(null);
  const [marquee, setMarquee] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const [selectedInboxIds, setSelectedInboxIds] = useState<string[]>([]);
  const [moveDropdownOpen, setMoveDropdownOpen] = useState(false);

  // Manual link drawing
  const [linking, setLinking] = useState<{ sourceId: string; x: number; y: number } | null>(null);

  // Relation word dropdown popover
  const [editingLink, setEditingLink] = useState<{ linkId: string; x: number; y: number; customWord: string } | null>(null);

  // Unconfirmed dashed links popover on top Generate button
  const [genPromptOpen, setGenPromptOpen] = useState(false);

  // Interview input draft
  const [interviewAnswer, setInterviewAnswer] = useState('');

  // Editable split preview drafts
  const [splitDrafts, setSplitDrafts] = useState<Array<{ id: string; suggested_text: string; suggested_tags: string[] }>>([]);

  // Context menu (blank canvas / capsule / link)
  const [ctxMenu, setCtxMenu] = useState<
    | { kind: 'canvas'; x: number; y: number; worldX: number; worldY: number }
    | { kind: 'capsule'; x: number; y: number; capsule: Capsule }
    | { kind: 'link'; x: number; y: number; link: Link }
    | null
  >(null);

  const activeTopic = store.state.topics.find((t) => t.topic_id === store.state.activeTopicId);
  const isInbox = activeTopic?.is_inbox ?? false;
  const isArchived = activeTopic?.status === 'ARCHIVED';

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

  const topicGaps = useMemo(
    () =>
      store.state.gaps.filter(
        (g) => g.topic_id === store.state.activeTopicId && g.status === 'OPEN'
      ),
    [store.state.activeTopicId, store.state.gaps]
  );

  const tagMap = useMemo(() => new Map(store.state.tags.map((t) => [t.tag_id, t.name])), [store.state.tags]);
  const capMap = useMemo(() => new Map(topicCaps.map((c) => [c.capsule_id, c])), [topicCaps]);
  const readingOrder = useMemo(() => computeReadingOrder(topicCaps, topicLinks), [topicCaps, topicLinks]);

  const unconfirmedCount = useMemo(
    () => topicLinks.filter((l) => l.confirm_status === 'AI_SUGGESTED').length,
    [topicLinks]
  );

  const activeOtherTopics = useMemo(
    () => store.state.topics.filter((t) => t.status === 'ACTIVE' && !t.is_inbox),
    [store.state.topics]
  );

  // Sync editable split preview drafts when opened
  useEffect(() => {
    if (store.splitPreview) {
      setSplitDrafts(store.splitPreview.draft_items.map((d) => ({ ...d })));
    }
  }, [store.splitPreview]);

  // Reset viewport selection on topic switch
  useEffect(() => {
    setPan({ x: 0, y: 0 });
    setZoom(1);
    setEditorCard(null);
    setEditingLink(null);
    setSelectedInboxIds([]);
    setGenPromptOpen(false);
    setCtxMenu(null);
  }, [store.state.activeTopicId]);

  useEffect(() => {
    const closeMenus = () => {
      setCtxMenu(null);
      setGenPromptOpen(false);
    };
    window.addEventListener('click', closeMenus);
    return () => window.removeEventListener('click', closeMenus);
  }, []);

  const clientToWorld = useCallback(
    (clientX: number, clientY: number) => {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return { x: 100, y: 100 };
      return {
        x: (clientX - rect.left - pan.x) / zoom,
        y: (clientY - rect.top - pan.y) / zoom,
      };
    },
    [pan.x, pan.y, zoom]
  );

  // Dragging capsule / panning / marquee / manual linking mouse handlers
  useEffect(() => {
    const isPointOverInboxDrop = (clientX: number, clientY: number) => {
      if (isInbox) return false;
      const targets = document.querySelectorAll<HTMLElement>('[data-inbox-drop="true"]');
      for (const el of targets) {
        const rect = el.getBoundingClientRect();
        if (
          clientX >= rect.left - 12 &&
          clientX <= rect.right + 12 &&
          clientY >= rect.top - 12 &&
          clientY <= rect.bottom + 12
        ) {
          return true;
        }
      }
      return false;
    };

    const onMove = (e: MouseEvent) => {
      if (dragCap) {
        const dx = (e.clientX - dragCap.startClientX) / zoom;
        const dy = (e.clientY - dragCap.startClientY) / zoom;
        const vx = e.clientX - lastDragXRef.current;
        lastDragXRef.current = e.clientX;
        const tilt = Math.max(-3.5, Math.min(3.5, vx * 0.25));
        const overInbox = isPointOverInboxDrop(e.clientX, e.clientY);
        setDragCap((prev) => (prev ? { ...prev, tilt, overInbox } : null));
        store.moveCapsulePosition(dragCap.id, dragCap.origX + dx, dragCap.origY + dy);
      } else if (panDrag) {
        setPan({
          x: panDrag.origPanX + (e.clientX - panDrag.startX),
          y: panDrag.origPanY + (e.clientY - panDrag.startY),
        });
      } else if (marquee) {
        const pt = clientToWorld(e.clientX, e.clientY);
        setMarquee((prev) => (prev ? { ...prev, x2: pt.x, y2: pt.y } : null));
      } else if (linking) {
        const pt = clientToWorld(e.clientX, e.clientY);
        setLinking((prev) => (prev ? { ...prev, x: pt.x, y: pt.y } : null));
      }
    };

    const onUp = (e: MouseEvent) => {
      if (dragCap) {
        const droppedOnInbox = isPointOverInboxDrop(e.clientX, e.clientY);
        const capId = dragCap.id;
        const origPos = { x: dragCap.origX, y: dragCap.origY };
        setDragCap(null);
        if (droppedOnInbox) {
          // Disconnect all links/gaps & move capsule cleanly back to TP-INBOX
          store.moveCapsuleToTopic(capId, 'TP-INBOX', undefined, undefined, origPos);
        }
      }
      if (panDrag) {
        setPanDrag(null);
      }
      if (marquee) {
        const minX = Math.min(marquee.x1, marquee.x2);
        const maxX = Math.max(marquee.x1, marquee.x2);
        const minY = Math.min(marquee.y1, marquee.y2);
        const maxY = Math.max(marquee.y1, marquee.y2);
        if (maxX - minX > 12 || maxY - minY > 12) {
          const hits = topicCaps
            .filter(
              (c) =>
                c.pos_x + CARD_W > minX &&
                c.pos_x < maxX &&
                c.pos_y + CARD_EST_H > minY &&
                c.pos_y < maxY
            )
            .map((c) => c.capsule_id);
          setSelectedInboxIds(hits);
        }
        setMarquee(null);
      }
      if (linking) {
        const pt = clientToWorld(e.clientX, e.clientY);
        const hit = topicCaps.find(
          (c) =>
            c.capsule_id !== linking.sourceId &&
            pt.x >= c.pos_x - 16 &&
            pt.x <= c.pos_x + CARD_W + 16 &&
            pt.y >= c.pos_y - 16 &&
            pt.y <= c.pos_y + CARD_EST_H + 16
        );
        if (hit && activeTopic) {
          store.createManualLink(activeTopic.topic_id, linking.sourceId, hit.capsule_id);
        }
        setLinking(null);
      }
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [activeTopic, clientToWorld, dragCap, isInbox, linking, marquee, panDrag, store, topicCaps, zoom]);

  const handleDropFromInboxDrawer = useCallback(
    (capsuleId: string, clientX: number, clientY: number) => {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect || !activeTopic) return false;
      const inside =
        clientX >= rect.left &&
        clientX <= rect.right - 295 &&
        clientY >= rect.top &&
        clientY <= rect.bottom;
      if (!inside) return false;
      const world = clientToWorld(clientX, clientY);
      store.moveCapsuleToTopic(capsuleId, activeTopic.topic_id, world.x - CARD_W / 2, world.y - 44);
      return true;
    },
    [activeTopic, clientToWorld, store]
  );

  const commitEditorCard = () => {
    if (!editorCard || !activeTopic) return;
    const trimmed = editorCard.content.trim();
    const tags = editorCard.tagInput.trim()
      ? [...editorCard.tags, editorCard.tagInput.trim()]
      : editorCard.tags;
    if (trimmed) {
      if (editorCard.mode === 'create') {
        store.createCapsule({
          topicId: activeTopic.topic_id,
          content: trimmed,
          tagNames: tags,
          sourceType: 'CANVAS',
          posX: editorCard.x,
          posY: editorCard.y,
        });
      } else if (editorCard.capsuleId) {
        store.updateCapsule(editorCard.capsuleId, trimmed, tags);
      }
    }
    setEditorCard(null);
  };

  const fitView = () => {
    setPan({ x: 0, y: 0 });
    setZoom(1);
    playSound('tick', store.state.pref.sound_enabled);
  };

  const handleTriggerGenerate = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!activeTopic) return;
    if (unconfirmedCount > 0) {
      setGenPromptOpen((v) => !v);
      return;
    }
    store.generateArticle(activeTopic.topic_id);
  };

  const gapPosition = (gap: GapMark) => {
    const c1 = capMap.get(gap.anchor_capsule_ids[0]);
    const c2 = gap.anchor_capsule_ids[1] ? capMap.get(gap.anchor_capsule_ids[1]) : undefined;
    if (c1 && c2) {
      return {
        x: (c1.pos_x + c2.pos_x + CARD_W) / 2,
        y: (c1.pos_y + c2.pos_y + CARD_EST_H) / 2 - 44,
      };
    }
    if (c1) {
      return { x: c1.pos_x + CARD_W / 2, y: c1.pos_y - 20 };
    }
    return { x: 240, y: 120 };
  };

  const showBottomConfirmBar =
    !isInbox &&
    !isArchived &&
    (unconfirmedCount > 0 || (store.layoutSnap && store.layoutSnap.topic_id === activeTopic?.topic_id && !store.layoutSnap.is_reverted));

  if (!activeTopic) return null;

  return (
    <section
      ref={canvasRef}
      tabIndex={0}
      aria-label="极简逻辑画布"
      onKeyDown={(e) => {
        if (e.target !== canvasRef.current) return;
        const step = 36;
        if (e.key === 'ArrowLeft') setPan((p) => ({ ...p, x: p.x + step }));
        if (e.key === 'ArrowRight') setPan((p) => ({ ...p, x: p.x - step }));
        if (e.key === 'ArrowUp') setPan((p) => ({ ...p, y: p.y + step }));
        if (e.key === 'ArrowDown') setPan((p) => ({ ...p, y: p.y - step }));
        if (e.key === '=' || e.key === '+') setZoom((z) => Math.min(1.5, Number((z + 0.1).toFixed(2))));
        if (e.key === '-') setZoom((z) => Math.max(0.65, Number((z - 0.1).toFixed(2))));
      }}
      onWheel={(e) => {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          setZoom((z) => Math.max(0.65, Math.min(1.5, Number((z - e.deltaY * 0.002).toFixed(2)))));
        }
      }}
      onMouseDown={(e) => {
        if (e.button !== 0) return;
        if (editorCard) commitEditorCard();
        setEditingLink(null);
        setSelectedInboxIds([]);
        if (isInbox) {
          const pt = clientToWorld(e.clientX, e.clientY);
          setMarquee({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
        } else {
          setPanDrag({ startX: e.clientX, startY: e.clientY, origPanX: pan.x, origPanY: pan.y });
        }
      }}
      onDoubleClick={(e) => {
        if (isArchived) return;
        const pt = clientToWorld(e.clientX, e.clientY);
        setEditorCard({
          mode: 'create',
          x: Math.max(24, pt.x - CARD_W / 2),
          y: Math.max(68, pt.y - 52),
          content: '',
          tags: [],
          tagInput: '',
        });
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        if (isArchived) return;
        const pt = clientToWorld(e.clientX, e.clientY);
        setCtxMenu({ kind: 'canvas', x: e.clientX, y: e.clientY, worldX: pt.x, worldY: pt.y });
      }}
      className="canvas-dot-grid relative flex-1 overflow-hidden outline-none"
      style={{
        backgroundSize: `${22 * zoom}px ${22 * zoom}px`,
        backgroundPosition: `${pan.x}px ${pan.y}px`,
      }}
    >
      {/* Top Floating Bar: Topic title on left + Minimal Action Pill in center */}
      <div
        className="pointer-events-none absolute inset-x-4 top-3.5 z-20 flex items-center justify-between gap-3"
        onMouseDown={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        {/* Left: Topic title or Archived indicator */}
        <div className="pointer-events-auto flex min-w-0 items-center gap-2">
          <h1
            className="glass-surface max-w-[240px] truncate rounded-full border px-3.5 py-1.5 text-[13px] font-medium"
            style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-primary)' }}
          >
            {activeTopic.title}
          </h1>
          {isArchived && (
            <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
              <span
                className="rounded-full px-2.5 py-1 text-[11px] font-medium"
                style={{ backgroundColor: 'var(--bg-tag)', color: 'var(--text-secondary)' }}
              >
                已归档
              </span>
              <button
                type="button"
                onClick={() => store.restoreTopic(activeTopic.topic_id)}
                className="cursor-pointer rounded-full px-3 py-1 text-[12px] font-medium transition-transform active:scale-95"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
              >
                恢复
              </button>
            </div>
          )}
        </div>

        {/* Center/Right: Minimal Frosted Action Pill (only for active non-inbox topics) */}
        {!isInbox && !isArchived && (
          <div className="pointer-events-auto relative shrink-0">
            <div
              className="glass-surface flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border p-1"
              style={{ borderColor: 'var(--border-strong)', boxShadow: 'var(--shadow-float)' }}
            >
              <button
                type="button"
                disabled={store.isAiBusy}
                onClick={() => store.runAiLink(activeTopic.topic_id)}
                className="flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-[12.5px] font-medium transition-colors hover:bg-[var(--bg-surface-hover)] active:scale-95 disabled:opacity-60"
                style={{ color: 'var(--text-primary)' }}
              >
                <CopilotSprite mood={store.isAiBusy ? 'thinking' : 'idle'} size={16} />
                <span>AI 关联</span>
              </button>

              <button
                type="button"
                disabled={store.isAiBusy}
                onClick={() => store.runCheckGaps(activeTopic.topic_id)}
                className="flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-[12.5px] font-medium transition-colors hover:bg-[var(--bg-surface-hover)] active:scale-95 disabled:opacity-60"
                style={{ color: 'var(--text-secondary)' }}
              >
                <MessageCircleQuestion size={14} strokeWidth={1.7} />
                <span>帮我查漏</span>
              </button>

              <button
                type="button"
                onClick={handleTriggerGenerate}
                className="flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-all hover:opacity-95 active:scale-95"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
              >
                <Sparkles size={13} strokeWidth={1.8} />
                <span>生成文章</span>
              </button>
            </div>

            {/* 2-option lightweight popover when unconfirmed dashed links exist */}
            {genPromptOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="glass-surface anim-pop-in absolute right-0 top-12 z-30 flex w-48 flex-col gap-1 rounded-xl border p-1.5"
                style={{ borderColor: 'var(--border-strong)', boxShadow: 'var(--shadow-float)' }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setGenPromptOpen(false);
                    store.generateArticle(activeTopic.topic_id, { confirmUnconfirmedFirst: true });
                  }}
                  className="cursor-pointer rounded-lg px-2.5 py-1.5 text-left text-[12px] font-medium transition-transform active:scale-95"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
                >
                  全部确认并生成
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGenPromptOpen(false);
                    store.generateArticle(activeTopic.topic_id, { confirmUnconfirmedFirst: false });
                  }}
                  className="cursor-pointer rounded-lg px-2.5 py-1.5 text-left text-[12px] transition-colors hover:bg-[var(--bg-surface-hover)]"
                  style={{ color: 'var(--text-primary)' }}
                >
                  仅按已确认关系生成
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Transformed Infinite World Layer */}
      <div
        className="absolute inset-0 origin-top-left"
        style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
      >
        {/* SVG Dual-State Link Layer */}
        <svg className="pointer-events-none absolute inset-0 h-[2400px] w-[2400px] overflow-visible">
          <defs>
            <marker
              id="arrow-confirmed"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" fill="var(--human-solid)" />
            </marker>
            <marker
              id="arrow-ai"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" fill="var(--ai-color)" />
            </marker>
          </defs>

          {topicLinks.map((link) => {
            const src = capMap.get(link.source_capsule_id);
            const tgt = capMap.get(link.target_capsule_id);
            if (!src || !tgt) return null;
            const pts = anchorEndpoints(src, tgt);
            const { d } = bezierPath(pts.x1, pts.y1, pts.x2, pts.y2);
            const isConfirmed = link.confirm_status === 'CONFIRMED';
            const isGrowing = store.recentlyGrownIds.includes(link.link_id);
            const isSolidifying = store.recentlySolidifiedId === link.link_id;

            return (
              <g key={link.link_id}>
                <path
                  d={d}
                  fill="none"
                  stroke={isConfirmed ? 'var(--human-solid)' : 'var(--ai-color)'}
                  strokeWidth={isConfirmed ? 2 : 1.85}
                  strokeDasharray={isConfirmed ? undefined : '6 5'}
                  markerEnd={isConfirmed ? 'url(#arrow-confirmed)' : 'url(#arrow-ai)'}
                  className={
                    isGrowing
                      ? 'anim-link-grow'
                      : isSolidifying
                        ? 'anim-link-solidify'
                        : !isConfirmed
                          ? 'anim-dash-flow'
                          : undefined
                  }
                  opacity={isConfirmed ? 0.92 : 0.88}
                />
              </g>
            );
          })}

          {/* Live Manual Linking Preview Wire */}
          {linking && capMap.get(linking.sourceId) && (() => {
            const src = capMap.get(linking.sourceId)!;
            const { d } = bezierPath(
              src.pos_x + CARD_W,
              src.pos_y + CARD_EST_H / 2,
              linking.x,
              linking.y
            );
            return (
              <path
                d={d}
                fill="none"
                stroke="var(--accent)"
                strokeWidth={2}
                strokeDasharray="4 4"
                markerEnd="url(#arrow-confirmed)"
              />
            );
          })()}
        </svg>

        {/* Link Relation Word Pills + Inline ✓ / ✕ Controls */}
        {topicLinks.map((link) => {
          const src = capMap.get(link.source_capsule_id);
          const tgt = capMap.get(link.target_capsule_id);
          if (!src || !tgt) return null;
          const pts = anchorEndpoints(src, tgt);
          const { mx, my } = bezierPath(pts.x1, pts.y1, pts.x2, pts.y2);
          const isConfirmed = link.confirm_status === 'CONFIRMED';

          return (
            <div
              key={`pill-${link.link_id}`}
              onMouseDown={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (isArchived) return;
                setCtxMenu({ kind: 'link', x: e.clientX, y: e.clientY, link });
              }}
              className="group absolute z-10 -translate-x-1/2 -translate-y-1/2"
              style={{ left: mx, top: my }}
            >
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={isArchived}
                  onClick={(e) => {
                    e.stopPropagation();
                    setEditingLink({ linkId: link.link_id, x: mx, y: my + 20, customWord: '' });
                  }}
                  className="shrink-0 cursor-pointer whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11.5px] font-medium transition-transform hover:scale-105 active:scale-95 disabled:cursor-default"
                  style={
                    isConfirmed
                      ? {
                          backgroundColor: 'var(--human-pill-bg)',
                          color: 'var(--human-pill-text)',
                          boxShadow: 'var(--shadow-card)',
                        }
                      : {
                          backgroundColor: 'var(--ai-pill-bg)',
                          color: 'var(--ai-color)',
                          border: '1px dashed var(--ai-pill-border)',
                        }
                  }
                >
                  {link.relation_label}
                </button>

                {/* Inline ✓ / ✕ for AI_SUGGESTED dashed links */}
                {!isConfirmed && !isArchived && (
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        store.confirmLink(link.link_id);
                      }}
                      className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-full transition-transform hover:scale-110 active:scale-90"
                      style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
                      aria-label="确认关系"
                      title="确认关系"
                    >
                      <Check size={11} strokeWidth={2.4} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        store.disconnectLink(link.link_id);
                      }}
                      className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-full border transition-transform hover:scale-110 active:scale-90"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-strong)',
                        color: 'var(--text-secondary)',
                      }}
                      aria-label="断开"
                      title="断开"
                    >
                      <X size={11} strokeWidth={2.2} />
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {/* Relation Word Dropdown + Fixed Last Inline Custom Input */}
        {editingLink && (
          <div
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="glass-surface anim-pop-in absolute z-30 w-40 -translate-x-1/2 rounded-xl border p-1.5"
            style={{
              left: editingLink.x,
              top: editingLink.y,
              borderColor: 'var(--border-strong)',
              boxShadow: 'var(--shadow-float)',
            }}
          >
            <div className="flex max-h-44 flex-col gap-0.5 overflow-y-auto">
              {store.state.relWords.map((w) => (
                <button
                  key={w.word_id}
                  type="button"
                  onClick={() => {
                    store.updateLinkLabel(editingLink.linkId, w.label, false);
                    setEditingLink(null);
                  }}
                  className="cursor-pointer rounded-md px-2.5 py-1 text-left text-[12px] transition-colors hover:bg-[var(--bg-surface-hover)]"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {w.label}
                </button>
              ))}
            </div>
            <div className="mt-1 border-t pt-1" style={{ borderColor: 'var(--border-hairline)' }}>
              <input
                type="text"
                autoFocus
                maxLength={12}
                value={editingLink.customWord}
                onChange={(e) =>
                  setEditingLink((prev) => (prev ? { ...prev, customWord: e.target.value } : null))
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && editingLink.customWord.trim()) {
                    store.updateLinkLabel(editingLink.linkId, editingLink.customWord, true);
                    setEditingLink(null);
                  } else if (e.key === 'Escape') {
                    setEditingLink(null);
                  }
                }}
                placeholder="自定义…"
                className="w-full rounded-md px-2 py-1 text-[12px] outline-none"
                style={{ backgroundColor: 'var(--bg-input)', color: 'var(--text-primary)' }}
              />
            </div>
          </div>
        )}

        {/* GapMark Badges (Living Curious Sprite — subtle, non-interrupting) */}
        {!isInbox &&
          !isArchived &&
          topicGaps.map((gap) => {
            const pos = gapPosition(gap);
            return (
              <div
                key={gap.gap_id}
                onMouseDown={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
                className="group absolute z-20 w-max -translate-x-1/2 -translate-y-1/2 whitespace-nowrap"
                style={{ left: pos.x, top: pos.y }}
              >
                <div className="flex w-max items-center gap-1 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() =>
                      store.startInterview(
                        activeTopic.topic_id,
                        gap.anchor_capsule_ids[0],
                        gap.gap_id
                      )
                    }
                    className="glass-surface anim-breathe flex w-max shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-transform hover:scale-105"
                    style={{
                      borderColor: 'var(--ai-pill-border)',
                      color: 'var(--ai-color)',
                      boxShadow: 'var(--shadow-card)',
                    }}
                  >
                    <CopilotSprite mood="curious" size={15} />
                    <span>{gap.gap_summary}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => store.dismissGap(gap.gap_id)}
                    className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-full opacity-0 transition-opacity hover:bg-[var(--bg-surface-hover)] group-hover:opacity-100"
                    style={{ color: 'var(--text-muted)' }}
                    aria-label="忽略缺口"
                  >
                    <X size={11} />
                  </button>
                </div>
              </div>
            );
          })}

        {/* Capsule Cards */}
        {topicCaps.map((cap) => {
          const isSlapped = store.recentlySlappedId === cap.capsule_id;
          const isDraggingThis = dragCap?.id === cap.capsule_id;
          const isSelectedInbox = selectedInboxIds.includes(cap.capsule_id);
          const synthIdx = store.synthesizingCapsuleIds.indexOf(cap.capsule_id);
          const isLongCapsule = cap.char_count > 80;
          const isLinkTargetHover =
            linking !== null &&
            linking.sourceId !== cap.capsule_id &&
            linking.x >= cap.pos_x - 16 &&
            linking.x <= cap.pos_x + CARD_W + 16 &&
            linking.y >= cap.pos_y - 16 &&
            linking.y <= cap.pos_y + CARD_EST_H + 16;

          return (
            <div
              key={cap.capsule_id}
              onMouseDown={(e) => {
                if (e.button !== 0 || isArchived) return;
                e.stopPropagation();
                lastDragXRef.current = e.clientX;
                setDragCap({
                  id: cap.capsule_id,
                  startClientX: e.clientX,
                  startClientY: e.clientY,
                  origX: cap.pos_x,
                  origY: cap.pos_y,
                  tilt: 0,
                  overInbox: false,
                });
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                if (isArchived) return;
                setEditorCard({
                  mode: 'edit',
                  capsuleId: cap.capsule_id,
                  x: cap.pos_x,
                  y: cap.pos_y,
                  content: cap.raw_content,
                  tags: cap.tag_ids.map((id) => tagMap.get(id)).filter(Boolean) as string[],
                  tagInput: '',
                });
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (isArchived) return;
                setCtxMenu({ kind: 'capsule', x: e.clientX, y: e.clientY, capsule: cap });
              }}
              className={`group absolute rounded-2xl border p-3.5 transition-shadow ${
                isSlapped ? 'anim-card-slap' : ''
              } ${synthIdx !== -1 ? 'anim-synth-pulse' : ''}`}
              style={{
                left: cap.pos_x,
                top: cap.pos_y,
                width: CARD_W,
                backgroundColor: 'var(--bg-surface)',
                borderColor:
                  isSelectedInbox || isDraggingThis || isLinkTargetHover
                    ? 'var(--accent)'
                    : 'var(--border-hairline)',
                boxShadow: isLinkTargetHover
                  ? '0 0 0 4px var(--accent-soft), var(--shadow-card-hover)'
                  : isDraggingThis
                    ? 'var(--shadow-drag)'
                    : 'var(--shadow-card)',
                transform: isDraggingThis
                  ? dragCap.overInbox
                    ? `rotate(${dragCap.tilt}deg) scale(0.84)`
                    : `rotate(${dragCap.tilt}deg) scale(1.025)`
                  : undefined,
                opacity: isDraggingThis && dragCap.overInbox ? 0.82 : 1,
                transition: isDraggingThis
                  ? 'box-shadow 140ms ease'
                  : 'left 320ms var(--ease-spring-drawer), top 320ms var(--ease-spring-drawer), box-shadow 180ms ease, transform 180ms ease',
                cursor: isArchived ? 'default' : isDraggingThis ? 'grabbing' : 'grab',
                animationDelay: synthIdx !== -1 ? `${synthIdx * 110}ms` : undefined,
                zIndex: isDraggingThis ? 25 : 5,
              }}
            >
              {/* Top row: Tags + subtle reading_order number */}
              <div className="mb-1.5 flex items-start justify-between gap-2">
                <div className="flex flex-wrap gap-1">
                  {cap.tag_ids.map((id) => (
                    <span
                      key={id}
                      className="rounded-full px-2 py-0.5 text-[10.5px] font-medium"
                      style={{ backgroundColor: 'var(--bg-tag)', color: 'var(--text-secondary)' }}
                    >
                      {tagMap.get(id)}
                    </span>
                  ))}
                </div>
                {!isInbox && (
                  <span
                    className="shrink-0 text-[11px] font-medium tabular-nums"
                    style={{ color: 'var(--text-muted)', opacity: 0.65 }}
                  >
                    {readingOrder[cap.capsule_id] ?? ''}
                  </span>
                )}
              </div>

              {/* Capsule raw content */}
              <p
                className="text-[13px] leading-[1.6] break-words"
                style={{ color: 'var(--text-primary)' }}
              >
                {cap.raw_content}
              </p>

              {/* Conditional Split button ONLY for >80 char capsules */}
              {!isInbox && !isArchived && isLongCapsule && (
                <div className="mt-2 flex justify-end">
                  <button
                    type="button"
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      store.openSplitPreview(cap.capsule_id);
                    }}
                    className="flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] opacity-75 transition-all hover:bg-[var(--accent-soft)] hover:opacity-100"
                    style={{ color: 'var(--accent)' }}
                  >
                    <Scissors size={11} strokeWidth={1.7} />
                    <span>拆解</span>
                  </button>
                </div>
              )}

              {/* Hover Manual Link Drag Handles (Right & Bottom Ports) */}
              {!isInbox && !isArchived && (
                <>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      const pt = clientToWorld(e.clientX, e.clientY);
                      setLinking({ sourceId: cap.capsule_id, x: pt.x, y: pt.y });
                    }}
                    aria-label="拖拽连线"
                    title="拖到另一张胶囊建立实线关系"
                    className="absolute -right-2.5 top-1/2 flex h-5 w-5 -translate-y-1/2 cursor-crosshair items-center justify-center rounded-full border opacity-0 transition-all hover:scale-125 group-hover:opacity-100"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--accent)',
                      color: 'var(--accent)',
                      boxShadow: 'var(--shadow-card)',
                    }}
                  >
                    <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: 'var(--accent)' }} />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      const pt = clientToWorld(e.clientX, e.clientY);
                      setLinking({ sourceId: cap.capsule_id, x: pt.x, y: pt.y });
                    }}
                    aria-label="向下拖拽连线"
                    title="拖到另一张胶囊建立实线关系"
                    className="absolute -bottom-2.5 left-1/2 flex h-5 w-5 -translate-x-1/2 cursor-crosshair items-center justify-center rounded-full border opacity-0 transition-all hover:scale-125 group-hover:opacity-100"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--accent)',
                      color: 'var(--accent)',
                      boxShadow: 'var(--shadow-card)',
                    }}
                  >
                    <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: 'var(--accent)' }} />
                  </button>
                </>
              )}
            </div>
          );
        })}

        {/* Double-Click Inline Capsule Input / Edit Card (Concentric rounded corners, zero square inner outlines) */}
        {editorCard && (
          <div
            onMouseDown={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            className="glass-surface capsule-focus-shell anim-pop-in absolute z-30 flex w-[296px] flex-col gap-2 rounded-[20px] border p-3 transition-shadow"
            style={{
              left: editorCard.x,
              top: editorCard.y,
              borderColor: 'var(--border-strong)',
              boxShadow: 'var(--shadow-float)',
            }}
          >
            {/* Inner rounded tag row */}
            <div
              className="flex flex-wrap items-center gap-1.5 rounded-xl px-2.5 py-1.5"
              style={{ backgroundColor: 'var(--bg-input)' }}
            >
              {editorCard.tags.map((t) => (
                <span
                  key={t}
                  className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px]"
                  style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-secondary)' }}
                >
                  {t}
                  <button
                    type="button"
                    onClick={() =>
                      setEditorCard((prev) =>
                        prev ? { ...prev, tags: prev.tags.filter((x) => x !== t) } : null
                      )
                    }
                    className="cursor-pointer"
                  >
                    <X size={10} />
                  </button>
                </span>
              ))}
              <input
                type="text"
                value={editorCard.tagInput}
                onChange={(e) =>
                  setEditorCard((prev) => (prev ? { ...prev, tagInput: e.target.value } : null))
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && editorCard.tagInput.trim()) {
                    e.preventDefault();
                    const clean = editorCard.tagInput.trim().slice(0, 20);
                    setEditorCard((prev) =>
                      prev && !prev.tags.includes(clean)
                        ? { ...prev, tags: [...prev.tags, clean], tagInput: '' }
                        : prev
                    );
                  }
                }}
                placeholder="加标签"
                className="no-focus-ring min-w-[60px] flex-1 bg-transparent text-[11.5px] outline-none"
                style={{ color: 'var(--text-primary)' }}
              />
            </div>

            {/* Inner concentric rounded textarea container */}
            <div
              className="rounded-xl px-2.5 py-2"
              style={{ backgroundColor: 'var(--bg-input)' }}
            >
              <textarea
                autoFocus
                rows={3}
                value={editorCard.content}
                onChange={(e) =>
                  setEditorCard((prev) => (prev ? { ...prev, content: e.target.value } : null))
                }
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    e.preventDefault();
                    commitEditorCard();
                  } else if (e.key === 'Escape') {
                    setEditorCard(null);
                  }
                }}
                placeholder="写下想法…"
                className="no-focus-ring selectable-text block w-full resize-none bg-transparent text-[13px] leading-relaxed outline-none"
                style={{ color: 'var(--text-primary)' }}
              />
            </div>

            <div className="flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setEditorCard(null)}
                className="cursor-pointer rounded-full px-3 py-1 text-[11.5px] hover:bg-[var(--bg-surface-hover)]"
                style={{ color: 'var(--text-secondary)' }}
              >
                取消
              </button>
              <button
                type="button"
                onClick={commitEditorCard}
                className="cursor-pointer rounded-full px-3.5 py-1 text-[11.5px] font-medium transition-transform active:scale-95"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
              >
                保存 ⌘↩
              </button>
            </div>
          </div>
        )}

        {/* Local Interview Popover Bubble (300px, anchored near target capsule) */}
        {store.activeInterview && store.activeInterview.topic_id === activeTopic.topic_id && (() => {
          const iv = store.activeInterview;
          const anchorCap = capMap.get(iv.target_capsule_id);
          const currentTurn = iv.turns[iv.turns.length - 1];
          const left = (anchorCap?.pos_x ?? 180) + 20;
          const top = (anchorCap?.pos_y ?? 140) + CARD_EST_H + 14;
          return (
            <div
              onMouseDown={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
              className="glass-surface anim-pop-in absolute z-30 w-[308px] rounded-2xl border p-3.5"
              style={{
                left,
                top,
                borderColor: 'var(--ai-pill-border)',
                boxShadow: 'var(--shadow-float)',
              }}
            >
              <div className="mb-2 flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <CopilotSprite mood="curious" size={18} />
                  <span className="text-[11.5px] font-medium" style={{ color: 'var(--ai-color)' }}>
                    第 {iv.round_count + 1} / 5 轮
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => store.setActiveInterview(null)}
                  className="cursor-pointer rounded p-0.5 hover:bg-[var(--bg-surface-hover)]"
                  style={{ color: 'var(--text-muted)' }}
                  aria-label="关闭追问"
                >
                  <X size={14} />
                </button>
              </div>

              <p className="mb-2 text-[13px] leading-relaxed" style={{ color: 'var(--text-primary)' }}>
                {currentTurn?.question_text}
              </p>

              <div className="mb-2 flex justify-end">
                <button
                  type="button"
                  onClick={store.switchInterviewQuestion}
                  className="cursor-pointer rounded px-1.5 py-0.5 text-[11px] hover:bg-[var(--bg-surface-hover)]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  换一题
                </button>
              </div>

              <textarea
                rows={2}
                autoFocus
                value={interviewAnswer}
                onChange={(e) => setInterviewAnswer(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && interviewAnswer.trim()) {
                    e.preventDefault();
                    store.submitInterviewAnswer(interviewAnswer);
                    setInterviewAnswer('');
                  }
                }}
                placeholder="写下你的想法…"
                className="selectable-text w-full resize-none rounded-xl border p-2 text-[12.5px] leading-relaxed outline-none"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              />

              <div className="mt-2 flex justify-end">
                <button
                  type="button"
                  disabled={!interviewAnswer.trim()}
                  onClick={() => {
                    store.submitInterviewAnswer(interviewAnswer);
                    setInterviewAnswer('');
                  }}
                  className="cursor-pointer rounded-lg px-3 py-1 text-[12px] font-medium transition-transform active:scale-95 disabled:opacity-40"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
                >
                  贴入画布 ⌘↩
                </button>
              </div>
            </div>
          );
        })()}

        {/* Marquee Selection Rectangle (Inbox) */}
        {marquee && (
          <div
            className="pointer-events-none absolute rounded border"
            style={{
              left: Math.min(marquee.x1, marquee.x2),
              top: Math.min(marquee.y1, marquee.y2),
              width: Math.abs(marquee.x2 - marquee.x1),
              height: Math.abs(marquee.y2 - marquee.y1),
              borderColor: 'var(--accent)',
              backgroundColor: 'var(--accent-soft)',
            }}
          />
        )}
      </div>

      {/* Inbox Multi-Select Floating Action Bar */}
      {isInbox && selectedInboxIds.length > 0 && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          className="glass-surface anim-pop-in absolute bottom-5 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1.5 rounded-full border p-1.5"
          style={{ borderColor: 'var(--border-strong)', boxShadow: 'var(--shadow-float)' }}
        >
          <span className="px-2 text-[11.5px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>
            已选 {selectedInboxIds.length}
          </span>
          <button
            type="button"
            onClick={() => {
              store.createTopic('新灵感主题', selectedInboxIds);
              setSelectedInboxIds([]);
            }}
            className="cursor-pointer rounded-full px-3 py-1 text-[12px] font-medium"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
          >
            以此新建主题
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setMoveDropdownOpen((v) => !v)}
              className="cursor-pointer rounded-full px-2.5 py-1 text-[12px] hover:bg-[var(--bg-surface-hover)]"
              style={{ color: 'var(--text-primary)' }}
            >
              移动到 →
            </button>
            {moveDropdownOpen && (
              <div
                className="glass-surface anim-pop-in absolute bottom-10 left-0 w-44 rounded-xl border p-1"
                style={{ borderColor: 'var(--border-strong)', boxShadow: 'var(--shadow-float)' }}
              >
                {activeOtherTopics.map((t) => (
                  <button
                    key={t.topic_id}
                    type="button"
                    onClick={() => {
                      selectedInboxIds.forEach((cid) => store.moveCapsuleToTopic(cid, t.topic_id));
                      setSelectedInboxIds([]);
                      setMoveDropdownOpen(false);
                    }}
                    className="flex w-full cursor-pointer rounded-md px-2.5 py-1.5 text-left text-[12px] hover:bg-[var(--bg-surface-hover)]"
                  >
                    <span className="truncate">{t.title}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              selectedInboxIds.forEach((cid) => store.trashCapsule(cid));
              setSelectedInboxIds([]);
            }}
            className="cursor-pointer rounded-full px-2.5 py-1 text-[12px] hover:bg-[var(--danger-soft)]"
            style={{ color: 'var(--danger)' }}
          >
            删除
          </button>
        </div>
      )}

      {/* Conditional Bottom Confirmation Bar for AI_SUGGESTED Links */}
      {showBottomConfirmBar && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          className="glass-surface anim-pop-in absolute bottom-5 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1.5 rounded-full border p-1.5"
          style={{ borderColor: 'var(--border-strong)', boxShadow: 'var(--shadow-float)' }}
        >
          {unconfirmedCount > 0 && (
            <button
              type="button"
              onClick={() => store.confirmAllLinks(activeTopic.topic_id)}
              className="flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-medium transition-transform active:scale-95"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
            >
              <Check size={13} strokeWidth={2.2} />
              <span>全部确认</span>
            </button>
          )}
          {store.layoutSnap && store.layoutSnap.topic_id === activeTopic.topic_id && !store.layoutSnap.is_reverted && (
            <button
              type="button"
              onClick={store.revertLastAiLink}
              className="flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] transition-colors hover:bg-[var(--bg-surface-hover)]"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Undo2 size={13} strokeWidth={1.7} />
              <span>撤销本次关联</span>
            </button>
          )}
        </div>
      )}

      {/* Bottom-Left Subtle Zoom & Keyboard Accessible Controls */}
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="glass-surface absolute bottom-5 left-5 z-20 flex items-center gap-0.5 rounded-full border px-1.5 py-1 text-[11px]"
        style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
      >
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(0.65, Number((z - 0.1).toFixed(2))))}
          className="cursor-pointer rounded-full p-1 hover:bg-[var(--bg-surface-hover)]"
          aria-label="缩小画布"
        >
          <Minus size={12} />
        </button>
        <span className="w-9 text-center tabular-nums">{Math.round(zoom * 100)}%</span>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(1.5, Number((z + 0.1).toFixed(2))))}
          className="cursor-pointer rounded-full p-1 hover:bg-[var(--bg-surface-hover)]"
          aria-label="放大画布"
        >
          <Plus size={12} />
        </button>
        <button
          type="button"
          onClick={fitView}
          className="cursor-pointer rounded-full p-1 hover:bg-[var(--bg-surface-hover)]"
          aria-label="适配画布视图"
          title="适配画布视图"
        >
          <Maximize2 size={11} />
        </button>
      </div>

      {/* Corner Floating Inbox Hand-Drawer (Active Topics Only) */}
      {!isInbox && (
        <InboxDrawer
          store={store}
          topicId={activeTopic.topic_id}
          topicTitle={activeTopic.title}
          readOnly={isArchived}
          isReceiveHover={Boolean(dragCap?.overInbox)}
          onDropCapsuleToCanvas={handleDropFromInboxDrawer}
        />
      )}

      {/* Long Capsule Split Preview Floating Modal */}
      {store.splitPreview && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 backdrop-blur-[2px]"
          onClick={() => store.setSplitPreview(null)}
        >
          <div
            className="glass-surface anim-pop-in flex w-[420px] flex-col rounded-2xl border p-4"
            style={{ borderColor: 'var(--border-strong)', boxShadow: 'var(--shadow-float)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <span className="text-[14px] font-medium">拆解预览</span>
              <button
                type="button"
                onClick={() => store.setSplitPreview(null)}
                className="cursor-pointer rounded p-1 hover:bg-[var(--bg-surface-hover)]"
                style={{ color: 'var(--text-muted)' }}
              >
                <X size={15} />
              </button>
            </div>

            <div className="flex max-h-[280px] flex-col gap-2 overflow-y-auto">
              {splitDrafts.map((item, idx) => (
                <div
                  key={item.id}
                  className="flex items-start gap-2 rounded-xl border p-2.5"
                  style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
                >
                  <textarea
                    rows={2}
                    value={item.suggested_text}
                    onChange={(e) =>
                      setSplitDrafts((prev) =>
                        prev.map((d, i) => (i === idx ? { ...d, suggested_text: e.target.value } : d))
                      )
                    }
                    className="selectable-text flex-1 resize-none bg-transparent text-[12.5px] leading-relaxed outline-none"
                    style={{ color: 'var(--text-primary)' }}
                  />
                  {splitDrafts.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setSplitDrafts((prev) => prev.filter((_, i) => i !== idx))}
                      className="cursor-pointer rounded p-1 hover:bg-[var(--bg-surface-hover)]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => store.setSplitPreview(null)}
                className="cursor-pointer rounded-lg px-3 py-1.5 text-[12.5px] hover:bg-[var(--bg-surface-hover)]"
                style={{ color: 'var(--text-secondary)' }}
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => store.confirmSplitPreview(splitDrafts)}
                className="cursor-pointer rounded-lg px-3.5 py-1.5 text-[12.5px] font-medium"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
              >
                确认拆解
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Context-Sensitive Right-Click Menu */}
      {ctxMenu && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          className="glass-surface anim-pop-in fixed z-50 w-36 rounded-xl border p-1 text-[12px]"
          style={{
            left: ctxMenu.x,
            top: ctxMenu.y,
            borderColor: 'var(--border-strong)',
            boxShadow: 'var(--shadow-float)',
          }}
        >
          {ctxMenu.kind === 'canvas' && (
            <>
              <button
                type="button"
                onClick={() => {
                  setEditorCard({
                    mode: 'create',
                    x: Math.max(24, ctxMenu.worldX - CARD_W / 2),
                    y: Math.max(68, ctxMenu.worldY - 52),
                    content: '',
                    tags: [],
                    tagInput: '',
                  });
                  setCtxMenu(null);
                }}
                className="flex w-full cursor-pointer rounded-md px-2.5 py-1.5 text-left hover:bg-[var(--bg-surface-hover)]"
              >
                输入灵感
              </button>
              {!isInbox && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      store.runAiLink(activeTopic.topic_id);
                      setCtxMenu(null);
                    }}
                    className="flex w-full cursor-pointer rounded-md px-2.5 py-1.5 text-left hover:bg-[var(--bg-surface-hover)]"
                  >
                    AI 关联
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      store.runCheckGaps(activeTopic.topic_id);
                      setCtxMenu(null);
                    }}
                    className="flex w-full cursor-pointer rounded-md px-2.5 py-1.5 text-left hover:bg-[var(--bg-surface-hover)]"
                  >
                    帮我查漏
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  fitView();
                  setCtxMenu(null);
                }}
                className="flex w-full cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1.5 text-left hover:bg-[var(--bg-surface-hover)]"
              >
                <RotateCcw size={12} />
                <span>适配画布视图</span>
              </button>
            </>
          )}

          {ctxMenu.kind === 'capsule' && (
            <>
              <button
                type="button"
                onClick={() => {
                  setEditorCard({
                    mode: 'edit',
                    capsuleId: ctxMenu.capsule.capsule_id,
                    x: ctxMenu.capsule.pos_x,
                    y: ctxMenu.capsule.pos_y,
                    content: ctxMenu.capsule.raw_content,
                    tags: ctxMenu.capsule.tag_ids.map((id) => tagMap.get(id)).filter(Boolean) as string[],
                    tagInput: '',
                  });
                  setCtxMenu(null);
                }}
                className="flex w-full cursor-pointer rounded-md px-2.5 py-1.5 text-left hover:bg-[var(--bg-surface-hover)]"
              >
                编辑
              </button>
              {!isInbox && (
                <button
                  type="button"
                  onClick={() => {
                    store.startInterview(activeTopic.topic_id, ctxMenu.capsule.capsule_id);
                    setCtxMenu(null);
                  }}
                  className="flex w-full cursor-pointer rounded-md px-2.5 py-1.5 text-left hover:bg-[var(--bg-surface-hover)]"
                >
                  发起追问
                </button>
              )}
              {!isInbox && ctxMenu.capsule.char_count > 80 && (
                <button
                  type="button"
                  onClick={() => {
                    store.openSplitPreview(ctxMenu.capsule.capsule_id);
                    setCtxMenu(null);
                  }}
                  className="flex w-full cursor-pointer rounded-md px-2.5 py-1.5 text-left hover:bg-[var(--bg-surface-hover)]"
                >
                  拆解
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  store.copyCapsuleToTopic(ctxMenu.capsule.capsule_id, activeTopic.topic_id);
                  setCtxMenu(null);
                }}
                className="flex w-full cursor-pointer rounded-md px-2.5 py-1.5 text-left hover:bg-[var(--bg-surface-hover)]"
              >
                复制副本
              </button>
              <button
                type="button"
                onClick={() => {
                  store.trashCapsule(ctxMenu.capsule.capsule_id);
                  setCtxMenu(null);
                }}
                className="flex w-full cursor-pointer rounded-md px-2.5 py-1.5 text-left hover:bg-[var(--danger-soft)]"
                style={{ color: 'var(--danger)' }}
              >
                删除
              </button>
            </>
          )}

          {ctxMenu.kind === 'link' && (
            <>
              <button
                type="button"
                onClick={() => {
                  const src = capMap.get(ctxMenu.link.source_capsule_id);
                  const tgt = capMap.get(ctxMenu.link.target_capsule_id);
                  if (src && tgt) {
                    const pts = anchorEndpoints(src, tgt);
                    const { mx, my } = bezierPath(pts.x1, pts.y1, pts.x2, pts.y2);
                    setEditingLink({ linkId: ctxMenu.link.link_id, x: mx, y: my + 20, customWord: '' });
                  }
                  setCtxMenu(null);
                }}
                className="flex w-full cursor-pointer rounded-md px-2.5 py-1.5 text-left hover:bg-[var(--bg-surface-hover)]"
              >
                修改关系词
              </button>
              {ctxMenu.link.confirm_status === 'AI_SUGGESTED' && (
                <button
                  type="button"
                  onClick={() => {
                    store.confirmLink(ctxMenu.link.link_id);
                    setCtxMenu(null);
                  }}
                  className="flex w-full cursor-pointer rounded-md px-2.5 py-1.5 text-left hover:bg-[var(--accent-soft)]"
                  style={{ color: 'var(--accent)' }}
                >
                  确认关系
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  store.disconnectLink(ctxMenu.link.link_id);
                  setCtxMenu(null);
                }}
                className="flex w-full cursor-pointer rounded-md px-2.5 py-1.5 text-left hover:bg-[var(--danger-soft)]"
                style={{ color: 'var(--danger)' }}
              >
                断开
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
};
