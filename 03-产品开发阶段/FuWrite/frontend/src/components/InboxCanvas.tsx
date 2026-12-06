import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Copy, Edit3, FolderInput, FolderPlus, Maximize2, Minus, Plus, Tag as TagIcon, Trash2 } from 'lucide-react';
import { INBOX_TOPIC_ID, type FuWriteStore } from '../store/useFuWriteStore';
import type { Capsule } from '../types/domain';
import { CapsuleEditorCard, type CapsuleEditorCardHandle } from './CapsuleEditorCard';
import { CopilotSprite } from './CopilotSprite';

interface InboxCanvasProps {
  store: FuWriteStore;
  onHoverDropTopic: (topicId: string | null) => void;
}

const CARD_W = 264;

/**
 * F002 Free Staging Area (TP-INBOX) Infinite Canvas:
 * - Clean dot-grid freeform canvas, zero link/AI/article controls (ERR-CV-012)
 * - Double-click blank to create capsule
 * - Mouse drag-box multi-select -> bottom floating pill bar ("以此新建主题" / "移动到 →" / "删除")
 * - Card right-click strictly 3 items: 编辑 / 复制副本 / 删除
 */
export const InboxCanvas: React.FC<InboxCanvasProps> = ({ store, onHoverDropTopic }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectBox, setSelectBox] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const [moveMenuOpen, setMoveMenuOpen] = useState(false);

  const [creatingAt, setCreatingAt] = useState<{ x: number; y: number } | null>(null);
  const creatorRef = useRef<CapsuleEditorCardHandle>(null);
  const [editingCapId, setEditingCapId] = useState<string | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; cap: Capsule } | null>(null);

  const [draggingCap, setDraggingCap] = useState<{
    cap: Capsule;
    startClientX: number;
    startClientY: number;
    curX: number;
    curY: number;
    velX: number;
    moved: boolean;
  } | null>(null);

  const inboxCaps = useMemo(
    () =>
      store.state.capsules.filter(
        (c) => c.topic_id === INBOX_TOPIC_ID && c.status === 'ACTIVE' && !c.is_folded_origin
      ),
    [store.state.capsules]
  );

  const activeTopics = useMemo(
    () =>
      store.state.topics
        .filter((t) => !t.is_inbox && t.status === 'ACTIVE')
        .sort((a, b) => a.sort_order - b.sort_order),
    [store.state.topics]
  );

  const tagMap = useMemo(
    () => new Map(store.state.tags.map((t) => [t.tag_id, t.name])),
    [store.state.tags]
  );

  useEffect(() => {
    const close = () => {
      setCtxMenu(null);
      setMoveMenuOpen(false);
    };
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, []);

  // Mac trackpad two-finger pan & pinch zoom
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
          const next = Math.min(1.5, Math.max(0.65, z * (1 - e.deltaY * 0.008)));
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

  // Card dragging + sidebar drop detection
  useEffect(() => {
    if (!draggingCap) return;
    const onMove = (e: MouseEvent) => {
      const dx = (e.clientX - draggingCap.startClientX) / zoom;
      const dy = (e.clientY - draggingCap.startClientY) / zoom;
      const moved = draggingCap.moved || Math.hypot(dx, dy) > 3;
      const nextX = draggingCap.cap.pos_x + dx;
      const nextY = draggingCap.cap.pos_y + dy;
      const velX = nextX - draggingCap.curX;

      // Detect sidebar drop target
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const dropZone = el?.closest('[data-drop-topic-id]') as HTMLElement | null;
      const tid = dropZone?.getAttribute('data-drop-topic-id') ?? null;
      onHoverDropTopic(tid && tid !== INBOX_TOPIC_ID ? tid : null);

      setDraggingCap((prev) => (prev ? { ...prev, curX: nextX, curY: nextY, velX, moved } : null));
    };

    const onUp = (e: MouseEvent) => {
      const snap = draggingCap;
      setDraggingCap(null);
      onHoverDropTopic(null);
      if (!snap.moved) return;

      const el = document.elementFromPoint(e.clientX, e.clientY);
      const dropZone = el?.closest('[data-drop-topic-id]') as HTMLElement | null;
      const targetTopicId = dropZone?.getAttribute('data-drop-topic-id');
      if (targetTopicId && targetTopicId !== INBOX_TOPIC_ID) {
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
  }, [draggingCap, onHoverDropTopic, store, zoom]);

  // Drag-box marquee selection on blank canvas
  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0 || e.target !== e.currentTarget) return;
    // Blank click while creating: empty -> discard; has content/tags -> save (same as「保存」)
    if (creatingAt) creatorRef.current?.handleBlankClick();
    if (editingCapId) setEditingCapId(null);

    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const startX = e.clientX - rect.left;
    const startY = e.clientY - rect.top;
    setSelectBox({ x1: startX, y1: startY, x2: startX, y2: startY });
    setSelectedIds([]);

    const onMove = (me: MouseEvent) => {
      const cx = me.clientX - rect.left;
      const cy = me.clientY - rect.top;
      setSelectBox({ x1: startX, y1: startY, x2: cx, y2: cy });

      const minX = (Math.min(startX, cx) - pan.x) / zoom;
      const maxX = (Math.max(startX, cx) - pan.x) / zoom;
      const minY = (Math.min(startY, cy) - pan.y) / zoom;
      const maxY = (Math.max(startY, cy) - pan.y) / zoom;

      const hit = inboxCaps
        .filter((c) => {
          const cx2 = c.pos_x + CARD_W;
          const cy2 = c.pos_y + 120;
          return c.pos_x < maxX && cx2 > minX && c.pos_y < maxY && cy2 > minY;
        })
        .map((c) => c.capsule_id);
      setSelectedIds(hit);
    };

    const onUp = () => {
      setSelectBox(null);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleCanvasDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = (e.clientX - rect.left - pan.x) / zoom;
    const y = (e.clientY - rect.top - pan.y) / zoom;
    setEditingCapId(null);
    setCreatingAt({ x: Math.round(x), y: Math.round(y) });
  };

  const fitView = () => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || inboxCaps.length === 0) {
      setPan({ x: 0, y: 0 });
      setZoom(1);
      return;
    }
    const minX = Math.min(...inboxCaps.map((c) => c.pos_x));
    const maxX = Math.max(...inboxCaps.map((c) => c.pos_x + CARD_W));
    const minY = Math.min(...inboxCaps.map((c) => c.pos_y));
    const maxY = Math.max(...inboxCaps.map((c) => c.pos_y + 130));
    const w = maxX - minX + 128;
    const h = maxY - minY + 128;
    const nextZ = Math.min(1.05, Math.max(0.65, Math.min(rect.width / w, rect.height / h)));
    setZoom(nextZ);
    setPan({
      x: rect.width / 2 - ((minX + maxX) / 2) * nextZ,
      y: rect.height / 2 - ((minY + maxY) / 2) * nextZ,
    });
  };

  const handleBatchNewTopic = async () => {
    const first = inboxCaps.find((c) => selectedIds.includes(c.capsule_id));
    const title = first ? first.raw_content.slice(0, 14).trim() : '新主题';
    await store.createTopicFromCapsules(title, selectedIds);
    setSelectedIds([]);
  };

  const handleBatchMove = async (toTopicId: string) => {
    setMoveMenuOpen(false);
    for (const cid of selectedIds) {
      await store.moveCapsule(cid, toTopicId);
    }
    setSelectedIds([]);
  };

  const handleBatchDelete = async () => {
    for (const cid of selectedIds) {
      await store.softDeleteCapsule(cid);
    }
    setSelectedIds([]);
  };

  return (
    <section className="relative flex h-full flex-1 flex-col overflow-hidden">
      {/* Minimal clean header */}
      <div
        className="flex h-[48px] shrink-0 items-center justify-between border-b px-5"
        style={{ backgroundColor: 'var(--bg-window)', borderColor: 'var(--border-hairline)' }}
      >
        <div className="flex items-center gap-2">
          <h1 className="text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>
            自由暂存区
          </h1>
          <span className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
            {inboxCaps.length}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setCreatingAt({ x: 80 - pan.x / zoom, y: 80 - pan.y / zoom })}
          className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 text-[12px] font-medium"
          style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
        >
          <Plus size={13} />
          输入灵感
        </button>
      </div>

      {/* Infinite dot-grid canvas */}
      <div
        ref={containerRef}
        onMouseDown={handleCanvasMouseDown}
        onDoubleClick={handleCanvasDoubleClick}
        className="canvas-dot-grid relative flex-1 overflow-hidden"
        style={{
          backgroundPosition: `${pan.x}px ${pan.y}px`,
          backgroundSize: `${22 * zoom}px ${22 * zoom}px`,
        }}
      >
        {/* Empty clean calm center */}
        {inboxCaps.length === 0 && !creatingAt && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2.5 opacity-80">
            <CopilotSprite mood="idle" size={32} />
            <span className="text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
              双击画布记录灵感
            </span>
          </div>
        )}

        {/* World layer */}
        <div
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: '0 0',
          }}
          className="pointer-events-none absolute inset-0"
        >
          {inboxCaps.map((cap) => {
            const isDragging = draggingCap?.cap.capsule_id === cap.capsule_id;
            const isSelected = selectedIds.includes(cap.capsule_id);
            const x = isDragging ? draggingCap.curX : cap.pos_x;
            const y = isDragging ? draggingCap.curY : cap.pos_y;
            const tilt = isDragging ? Math.max(-3.5, Math.min(3.5, draggingCap.velX * 0.2)) : 0;

            if (editingCapId === cap.capsule_id) {
              return (
                <div
                  key={cap.capsule_id}
                  style={{ left: x, top: y }}
                  className="pointer-events-auto absolute z-30"
                >
                  <CapsuleEditorCard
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
                style={{
                  left: x,
                  top: y,
                  width: CARD_W,
                  transform: `rotate(${tilt}deg)`,
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: isSelected ? 'var(--accent)' : 'var(--border-hairline)',
                  boxShadow: isDragging
                    ? 'var(--shadow-drag)'
                    : isSelected
                      ? '0 0 0 2px var(--accent-soft), var(--shadow-card-hover)'
                      : 'var(--shadow-card)',
                }}
                onMouseDown={(e) => {
                  if (e.button !== 0) return;
                  e.stopPropagation();
                  if (e.metaKey || e.shiftKey) {
                    setSelectedIds((prev) =>
                      prev.includes(cap.capsule_id)
                        ? prev.filter((id) => id !== cap.capsule_id)
                        : [...prev, cap.capsule_id]
                    );
                    return;
                  }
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
                  e.stopPropagation();
                  setEditingCapId(cap.capsule_id);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setCtxMenu({ x: e.clientX, y: e.clientY, cap });
                }}
                className="pointer-events-auto absolute cursor-grab rounded-[16px] border p-3.5 transition-shadow active:cursor-grabbing"
              >
                <p
                  className="selectable-text whitespace-pre-wrap break-words text-[13px] leading-relaxed"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {cap.raw_content}
                </p>
                {cap.tag_ids.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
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
                )}
              </div>
            );
          })}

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
                    topic_id: INBOX_TOPIC_ID,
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
        </div>

        {/* Marquee selection rectangle */}
        {selectBox && (
          <div
            className="pointer-events-none absolute rounded border"
            style={{
              left: Math.min(selectBox.x1, selectBox.x2),
              top: Math.min(selectBox.y1, selectBox.y2),
              width: Math.abs(selectBox.x2 - selectBox.x1),
              height: Math.abs(selectBox.y2 - selectBox.y1),
              borderColor: 'var(--accent)',
              backgroundColor: 'var(--accent-soft)',
            }}
          />
        )}

        {/* Multi-select floating pill bar */}
        {selectedIds.length > 0 && (
          <div
            className="glass-surface anim-pop-in absolute bottom-5 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full border px-3.5 py-2"
            style={{ borderColor: 'var(--border-strong)', boxShadow: 'var(--shadow-float)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <span className="whitespace-nowrap text-[12px] font-medium" style={{ color: 'var(--text-secondary)' }}>
              已选 {selectedIds.length}
            </span>
            <button
              type="button"
              onClick={() => void handleBatchNewTopic()}
              className="flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-full px-3 py-1 text-[12px] font-medium"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
            >
              <FolderPlus size={12.5} />
              以此新建主题
            </button>
            <div className="relative">
              <button
                type="button"
                onClick={() => setMoveMenuOpen((v) => !v)}
                className="flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-full border px-3 py-1 text-[12px] hover:bg-[var(--bg-surface-hover)]"
                style={{ borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
              >
                <FolderInput size={12.5} />
                移动到
              </button>
              {moveMenuOpen && (
                <div
                  className="glass-surface anim-pop-in absolute bottom-full left-0 mb-2 min-w-[160px] rounded-xl border p-1"
                  style={{ borderColor: 'var(--border-strong)', boxShadow: 'var(--shadow-float)' }}
                >
                  {activeTopics.length === 0 ? (
                    <div className="px-2.5 py-1.5 text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                      暂无活跃主题
                    </div>
                  ) : (
                    activeTopics.map((t) => (
                      <button
                        key={t.topic_id}
                        type="button"
                        onClick={() => void handleBatchMove(t.topic_id)}
                        className="w-full cursor-pointer truncate rounded-lg px-2.5 py-1.5 text-left text-[12px] hover:bg-[var(--bg-surface-hover)]"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {t.title}
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => void handleBatchDelete()}
              className="flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-full px-2.5 py-1 text-[12px] hover:bg-[var(--danger-soft)]"
              style={{ color: 'var(--danger)' }}
            >
              <Trash2 size={12.5} />
              删除
            </button>
          </div>
        )}

        {/* Zoom controls bottom-left */}
        <div
          className="glass-surface absolute bottom-4 left-4 z-20 flex items-center gap-0.5 rounded-full border px-1.5 py-1"
          style={{ borderColor: 'var(--border-hairline)', boxShadow: 'var(--shadow-card)' }}
        >
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.65, Number((z - 0.1).toFixed(2))))}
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
      </div>

      {/* Card right-click menu: strictly 3 items (编辑 / 复制副本 / 删除) */}
      {ctxMenu && (
        <div
          className="glass-surface anim-pop-in fixed z-50 min-w-[132px] rounded-xl border p-1"
          style={{
            left: ctxMenu.x,
            top: ctxMenu.y,
            borderColor: 'var(--border-strong)',
            boxShadow: 'var(--shadow-float)',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => {
              const cid = ctxMenu.cap.capsule_id;
              setCtxMenu(null);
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
              const cid = ctxMenu.cap.capsule_id;
              setCtxMenu(null);
              void store.copyCapsule(cid, INBOX_TOPIC_ID);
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
              const cid = ctxMenu.cap.capsule_id;
              setCtxMenu(null);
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
    </section>
  );
};
