import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Layers, Search, Sparkles, X } from 'lucide-react';
import type { AppStore } from '../store/useAppStore';
import type { Capsule } from '../types/domain';
import { isLocallyRelevant } from '../utils/graph';
import { CopilotSprite } from './CopilotSprite';

interface InboxDrawerProps {
  store: AppStore;
  topicId: string;
  topicTitle: string;
  readOnly: boolean;
  isReceiveHover?: boolean;
  onDropCapsuleToCanvas: (capsuleId: string, clientX: number, clientY: number) => boolean;
}

/**
 * Corner floating button -> vertical "Hand Drawer" (280x440) inside any active topic canvas.
 * Pure local zero-cost tag filter + keyword relevance star (NUM-03).
 * Velocity-coupled tilted drag out of drawer -> slap onto canvas (move) or bounce back.
 */
export const InboxDrawer: React.FC<InboxDrawerProps> = ({
  store,
  topicId,
  topicTitle,
  readOnly,
  isReceiveHover = false,
  onDropCapsuleToCanvas,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeTagId, setActiveTagId] = useState<string | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; capsule: Capsule } | null>(null);

  // Tactile drag state (velocity-coupled tilt per motion-web handfeel.md §2)
  const [dragging, setDragging] = useState<{
    capsule: Capsule;
    x: number;
    y: number;
    tilt: number;
  } | null>(null);
  const lastXRef = useRef(0);

  useEffect(() => {
    const close = () => setCtxMenu(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, []);

  const inboxCaps = useMemo(
    () => store.state.capsules.filter((c) => c.topic_id === 'TP-INBOX' && c.status === 'ACTIVE'),
    [store.state.capsules]
  );

  const topicCaps = useMemo(
    () => store.state.capsules.filter((c) => c.topic_id === topicId && c.status === 'ACTIVE'),
    [store.state.capsules, topicId]
  );

  const tagMap = useMemo(() => new Map(store.state.tags.map((t) => [t.tag_id, t.name])), [store.state.tags]);

  const relevantIds = useMemo(() => {
    const set = new Set<string>();
    inboxCaps.forEach((c) => {
      if (isLocallyRelevant(c, topicTitle, topicCaps, store.state.tags)) set.add(c.capsule_id);
    });
    return set;
  }, [inboxCaps, store.state.tags, topicCaps, topicTitle]);

  const inboxTags = useMemo(() => {
    const usedIds = new Set(inboxCaps.flatMap((c) => c.tag_ids));
    return store.state.tags.filter((t) => usedIds.has(t.tag_id));
  }, [inboxCaps, store.state.tags]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return inboxCaps
      .filter((c) => {
        if (activeTagId && !c.tag_ids.includes(activeTagId)) return false;
        if (!q) return true;
        const tagText = c.tag_ids.map((id) => tagMap.get(id) ?? '').join(' ');
        return c.raw_content.toLowerCase().includes(q) || tagText.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        const ra = relevantIds.has(a.capsule_id) ? 1 : 0;
        const rb = relevantIds.has(b.capsule_id) ? 1 : 0;
        return rb - ra;
      });
  }, [activeTagId, inboxCaps, query, relevantIds, tagMap]);

  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: MouseEvent) => {
      const vx = e.clientX - lastXRef.current;
      lastXRef.current = e.clientX;
      const tilt = Math.max(-5, Math.min(5, vx * 0.35 + 2.2));
      setDragging((prev) => (prev ? { ...prev, x: e.clientX, y: e.clientY, tilt } : null));
    };
    const onUp = (e: MouseEvent) => {
      const cap = dragging.capsule;
      setDragging(null);
      onDropCapsuleToCanvas(cap.capsule_id, e.clientX, e.clientY);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [dragging, onDropCapsuleToCanvas]);

  if (readOnly) return null;

  const hasRelevant = relevantIds.size > 0;

  return (
    <>
      <div
        data-inbox-drop="true"
        className="pointer-events-auto absolute bottom-5 right-5 z-20 flex flex-col items-end gap-2.5"
      >
        {/* Expanded 280x440 Hand Drawer */}
        {open && (
          <div
            className="glass-surface anim-pop-in flex h-[440px] w-[280px] flex-col rounded-2xl border p-3"
            style={{ borderColor: 'var(--border-strong)', boxShadow: 'var(--shadow-float)' }}
          >
            {/* Top Search + Close */}
            <div className="mb-2 flex items-center gap-1.5">
              <div
                className="flex flex-1 items-center gap-1.5 rounded-lg border px-2 py-1"
                style={{ backgroundColor: 'var(--bg-input)', borderColor: 'var(--border-hairline)' }}
              >
                <Search size={13} style={{ color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="筛选"
                  className="w-full bg-transparent text-[12px] outline-none"
                  style={{ color: 'var(--text-primary)' }}
                />
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="cursor-pointer rounded-md p-1 hover:bg-[var(--bg-surface-hover)]"
                style={{ color: 'var(--text-muted)' }}
                aria-label="收起暂存区小窗"
              >
                <X size={14} />
              </button>
            </div>

            {/* Horizontal Tag Filter Chips */}
            {inboxTags.length > 0 && (
              <div className="mb-2 flex gap-1 overflow-x-auto pb-1">
                {inboxTags.map((tag) => {
                  const active = activeTagId === tag.tag_id;
                  return (
                    <button
                      key={tag.tag_id}
                      type="button"
                      onClick={() => setActiveTagId(active ? null : tag.tag_id)}
                      className="shrink-0 cursor-pointer rounded-full px-2 py-0.5 text-[11px] transition-colors"
                      style={{
                        backgroundColor: active ? 'var(--accent)' : 'var(--bg-tag)',
                        color: active ? 'var(--text-on-accent)' : 'var(--text-secondary)',
                      }}
                    >
                      {tag.name}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Vertical Card List */}
            {filtered.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 text-[12px]" style={{ color: 'var(--text-muted)' }}>
                <CopilotSprite mood="idle" size={26} />
                <span>空空如也</span>
              </div>
            ) : (
              <div className="flex flex-1 flex-col gap-2 overflow-y-auto pr-0.5">
                {filtered.map((cap) => {
                  const isRel = relevantIds.has(cap.capsule_id);
                  const isBeingDragged = dragging?.capsule.capsule_id === cap.capsule_id;
                  return (
                    <div
                      key={cap.capsule_id}
                      onMouseDown={(e) => {
                        if (e.button !== 0) return;
                        lastXRef.current = e.clientX;
                        setDragging({ capsule: cap, x: e.clientX, y: e.clientY, tilt: 2 });
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setCtxMenu({ x: e.clientX, y: e.clientY, capsule: cap });
                      }}
                      className="group cursor-grab rounded-xl border p-2.5 transition-all hover:-translate-y-0.5 active:cursor-grabbing"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: isRel ? 'var(--accent-soft)' : 'var(--border-hairline)',
                        boxShadow: 'var(--shadow-card)',
                        opacity: isBeingDragged ? 0.35 : 1,
                      }}
                    >
                      <div className="mb-1 flex items-center justify-between gap-1">
                        <div className="flex flex-wrap gap-1">
                          {cap.tag_ids.map((id) => (
                            <span
                              key={id}
                              className="rounded-full px-1.5 py-0.2 text-[10px]"
                              style={{ backgroundColor: 'var(--bg-tag)', color: 'var(--text-secondary)' }}
                            >
                              {tagMap.get(id)}
                            </span>
                          ))}
                        </div>
                        {isRel && (
                          <Sparkles
                            size={11}
                            style={{ color: 'var(--accent)' }}
                            className="shrink-0"
                            aria-label="本地相关"
                          />
                        )}
                      </div>
                      <p
                        className="line-clamp-3 text-[12.5px] leading-relaxed"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {cap.raw_content}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Collapsed Floating Hand-Drawer Pill */}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className={`glass-surface flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-full border px-3.5 py-2 text-[12.5px] font-medium transition-all hover:-translate-y-0.5 active:scale-95 ${
            hasRelevant && !open && !isReceiveHover ? 'anim-breathe' : ''
          }`}
          style={{
            borderColor: isReceiveHover || hasRelevant ? 'var(--accent)' : 'var(--border-strong)',
            backgroundColor: isReceiveHover ? 'var(--accent)' : undefined,
            boxShadow: isReceiveHover
              ? '0 0 0 6px var(--accent-soft), var(--shadow-float)'
              : hasRelevant
                ? '0 0 0 3px var(--accent-soft), var(--shadow-float)'
                : 'var(--shadow-float)',
            color: isReceiveHover ? 'var(--text-on-accent)' : 'var(--text-primary)',
            transform: isReceiveHover ? 'scale(1.06)' : undefined,
          }}
        >
          <Layers
            size={15}
            strokeWidth={1.7}
            style={{ color: isReceiveHover ? 'var(--text-on-accent)' : 'var(--accent)' }}
          />
          <span>{isReceiveHover ? '松手移回暂存区' : '自由暂存区'}</span>
          <span
            className="rounded-full px-1.5 py-0.2 text-[11px] tabular-nums"
            style={{
              backgroundColor: isReceiveHover ? 'rgba(255,255,255,0.22)' : 'var(--accent-soft)',
              color: isReceiveHover ? 'var(--text-on-accent)' : 'var(--accent)',
            }}
          >
            {inboxCaps.length}
          </span>
        </button>
      </div>

      {/* Floating Velocity-Tilted Drag Ghost Card */}
      {dragging && (
        <div
          className="pointer-events-none fixed z-50 w-[240px] rounded-xl border p-3"
          style={{
            left: dragging.x - 120,
            top: dragging.y - 36,
            transform: `rotate(${dragging.tilt}deg) scale(1.03)`,
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--accent)',
            boxShadow: 'var(--shadow-drag)',
          }}
        >
          <p className="line-clamp-3 text-[12.5px] leading-relaxed" style={{ color: 'var(--text-primary)' }}>
            {dragging.capsule.raw_content}
          </p>
        </div>
      )}

      {/* Drawer Item Right-Click Menu */}
      {ctxMenu && (
        <div
          className="glass-surface anim-pop-in fixed z-50 w-36 rounded-lg border p-1 text-[12px]"
          style={{
            left: ctxMenu.x,
            top: ctxMenu.y,
            borderColor: 'var(--border-strong)',
            boxShadow: 'var(--shadow-float)',
          }}
        >
          <button
            type="button"
            onClick={() => {
              store.moveCapsuleToTopic(ctxMenu.capsule.capsule_id, topicId);
              setCtxMenu(null);
            }}
            className="flex w-full cursor-pointer rounded-md px-2.5 py-1.5 text-left hover:bg-[var(--bg-surface-hover)]"
          >
            移动到当前主题
          </button>
          <button
            type="button"
            onClick={() => {
              store.copyCapsuleToTopic(ctxMenu.capsule.capsule_id, topicId);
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
        </div>
      )}
    </>
  );
};
