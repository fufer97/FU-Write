import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpLeft, Copy, Inbox, Search, Sparkles, Tag as TagIcon, Trash2, X } from 'lucide-react';
import { INBOX_TOPIC_ID, type FuWriteStore } from '../store/useFuWriteStore';
import type { Capsule, Topic } from '../types/domain';
import { scoreLocalRelevance } from '../utils/localMatch';

interface InboxDrawerProps {
  store: FuWriteStore;
  topic: Topic;
  topicCapsules: Capsule[];
  isDropHovering: boolean;
  onDropCapsuleToCanvas: (capsule: Capsule, clientX: number, clientY: number) => void;
}

/**
 * F002 Floating Inbox Drawer (280×440) at bottom-right of active regular topics:
 * - Multi-tag INTERSECTION filter pills (PSD-004)
 * - Pure local 0-API relevance scoring (`localMatch.ts`), starred-first sorting
 * - Drag card onto canvas (move) or right-click 3 items: 移动到当前主题 / 复制副本 / 删除
 * - Acts as magnetic drop target for dragging canvas cards back to TP-INBOX
 */
export const InboxDrawer: React.FC<InboxDrawerProps> = ({
  store,
  topic,
  topicCapsules,
  isDropHovering,
  onDropCapsuleToCanvas,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; cap: Capsule } | null>(null);
  const [draggingCard, setDraggingCard] = useState<{
    cap: Capsule;
    x: number;
    y: number;
    velX: number;
  } | null>(null);

  useEffect(() => {
    const close = () => setCtxMenu(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, []);

  useEffect(() => {
    if (!draggingCard) return;
    const onMove = (e: MouseEvent) => {
      setDraggingCard((prev) =>
        prev ? { ...prev, x: e.clientX, y: e.clientY, velX: e.clientX - prev.x } : null
      );
    };
    const onUp = (e: MouseEvent) => {
      const snap = draggingCard;
      setDraggingCard(null);
      onDropCapsuleToCanvas(snap.cap, e.clientX, e.clientY);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [draggingCard, onDropCapsuleToCanvas]);

  const inboxCaps = useMemo(
    () =>
      store.state.capsules.filter(
        (c) => c.topic_id === INBOX_TOPIC_ID && c.status === 'ACTIVE' && !c.is_folded_origin
      ),
    [store.state.capsules]
  );

  const tagMap = useMemo(
    () => new Map(store.state.tags.map((t) => [t.tag_id, t.name])),
    [store.state.tags]
  );

  const availableTags = useMemo(() => {
    const used = new Set(inboxCaps.flatMap((c) => c.tag_ids));
    return store.state.tags.filter((t) => used.has(t.tag_id));
  }, [inboxCaps, store.state.tags]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return inboxCaps
      .filter((c) => {
        // Multi-tag intersection filter (every selected tag must be present)
        if (selectedTagIds.length > 0 && !selectedTagIds.every((tid) => c.tag_ids.includes(tid))) {
          return false;
        }
        if (q) {
          const text = [c.raw_content, ...c.tag_ids.map((id) => tagMap.get(id) ?? '')]
            .join(' ')
            .toLowerCase();
          return text.includes(q);
        }
        return true;
      })
      .map((cap) => ({
        cap,
        score: scoreLocalRelevance(cap, topic.title, topicCapsules, store.state.tags),
      }))
      .sort((a, b) => b.score - a.score);
  }, [inboxCaps, query, selectedTagIds, store.state.tags, tagMap, topic.title, topicCapsules]);

  const toggleTag = (tid: string) => {
    setSelectedTagIds((prev) =>
      prev.includes(tid) ? prev.filter((id) => id !== tid) : [...prev, tid]
    );
  };

  if (topic.status === 'ARCHIVED') return null;

  return (
    <>
      <div className="absolute right-4 bottom-4 z-30 flex flex-col items-end">
        {open && (
          <div
            data-drop-topic-id={INBOX_TOPIC_ID}
            className="glass-surface anim-pop-in mb-2.5 flex h-[440px] w-[280px] flex-col overflow-hidden rounded-[18px] border"
            style={{
              borderColor: isDropHovering ? 'var(--accent)' : 'var(--border-strong)',
              boxShadow: isDropHovering
                ? '0 0 0 3px var(--accent-soft), var(--shadow-float)'
                : 'var(--shadow-float)',
            }}
          >
            {/* Header */}
            <div
              className="flex items-center justify-between border-b px-3.5 py-2.5"
              style={{ borderColor: 'var(--border-hairline)' }}
            >
              <div className="flex items-center gap-1.5">
                <Inbox size={14} style={{ color: 'var(--accent)' }} />
                <span className="text-[12.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                  自由暂存区
                </span>
                <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {filteredItems.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="收起暂存小窗"
                className="cursor-pointer rounded-md p-1 hover:bg-[var(--bg-surface-hover)]"
                style={{ color: 'var(--text-muted)' }}
              >
                <X size={13} />
              </button>
            </div>

            {/* Search + multi-tag intersection pills */}
            <div className="space-y-2 border-b px-3 py-2" style={{ borderColor: 'var(--border-hairline)' }}>
              <div
                className="flex items-center gap-1.5 rounded-[10px] px-2.5 py-1.5"
                style={{ backgroundColor: 'var(--bg-input)' }}
              >
                <Search size={12} style={{ color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="搜索暂存灵感"
                  className="no-focus-ring selectable-text flex-1 bg-transparent text-[11.5px] outline-none"
                  style={{ color: 'var(--text-primary)' }}
                />
              </div>

              {availableTags.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {availableTags.map((t) => {
                    const active = selectedTagIds.includes(t.tag_id);
                    return (
                      <button
                        key={t.tag_id}
                        type="button"
                        onClick={() => toggleTag(t.tag_id)}
                        className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-full px-2 py-0.5 text-[10.5px] transition-colors"
                        style={{
                          backgroundColor: active ? 'var(--accent)' : 'var(--bg-tag)',
                          color: active ? 'var(--text-on-accent)' : 'var(--text-secondary)',
                        }}
                      >
                        <TagIcon size={9.5} className="shrink-0 opacity-70" />
                        <span>{t.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Cards list */}
            <div className="flex-1 space-y-2 overflow-y-auto p-2.5">
              {filteredItems.length === 0 ? (
                <div className="py-10 text-center text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                  暂无匹配灵感
                </div>
              ) : (
                filteredItems.map(({ cap, score }) => {
                  const isRelevant = score >= 0.3;
                  return (
                    <div
                      key={cap.capsule_id}
                      onMouseDown={(e) => {
                        if (e.button !== 0) return;
                        setDraggingCard({ cap, x: e.clientX, y: e.clientY, velX: 0 });
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setCtxMenu({ x: e.clientX, y: e.clientY, cap });
                      }}
                      className="cursor-grab rounded-[12px] border p-2.5 transition-colors hover:bg-[var(--bg-surface-hover)] active:cursor-grabbing"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: isRelevant ? 'var(--human-hl-border)' : 'var(--border-hairline)',
                      }}
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <p
                          className="line-clamp-3 flex-1 text-[12px] leading-relaxed"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {cap.raw_content}
                        </p>
                        {isRelevant && (
                          <span
                            title="本地相关"
                            className="mt-0.5 shrink-0"
                            style={{ color: 'var(--accent)' }}
                          >
                            <Sparkles size={12} />
                          </span>
                        )}
                      </div>
                      {cap.tag_ids.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {cap.tag_ids.map((tid) => {
                            const name = tagMap.get(tid);
                            if (!name) return null;
                            return (
                              <span
                                key={tid}
                                className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px]"
                                style={{ backgroundColor: 'var(--bg-tag)', color: 'var(--text-muted)' }}
                              >
                                <TagIcon size={9} className="shrink-0 opacity-65" />
                                <span>{name}</span>
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Bottom-right trigger & reverse-drag magnetic drop target */}
        <button
          type="button"
          data-drop-topic-id={INBOX_TOPIC_ID}
          onClick={() => setOpen((v) => !v)}
          className="glass-surface flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-full border px-3.5 py-2 text-[12px] font-medium transition-all"
          style={{
            borderColor: isDropHovering ? 'var(--accent)' : 'var(--border-strong)',
            backgroundColor: isDropHovering ? 'var(--accent-soft)' : 'var(--bg-elevated)',
            color: isDropHovering ? 'var(--accent)' : 'var(--text-primary)',
            boxShadow: isDropHovering
              ? '0 0 0 3px var(--accent-soft), var(--shadow-float)'
              : 'var(--shadow-float)',
          }}
        >
          <Inbox size={14} style={{ color: 'var(--accent)' }} />
          <span>自由暂存区</span>
          <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {inboxCaps.length}
          </span>
        </button>
      </div>

      {/* Floating drag ghost */}
      {draggingCard && (
        <div
          className="pointer-events-none fixed z-50 w-[240px] rounded-[14px] border p-3"
          style={{
            left: draggingCard.x - 120,
            top: draggingCard.y - 30,
            transform: `rotate(${Math.max(-5, Math.min(5, draggingCard.velX * 0.25))}deg)`,
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--accent)',
            boxShadow: 'var(--shadow-drag)',
          }}
        >
          <p className="line-clamp-3 text-[12px]" style={{ color: 'var(--text-primary)' }}>
            {draggingCard.cap.raw_content}
          </p>
        </div>
      )}

      {/* Drawer card right-click menu: strictly 3 items */}
      {ctxMenu && (
        <div
          className="glass-surface anim-pop-in fixed z-50 min-w-[144px] rounded-xl border p-1"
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
              const c = ctxMenu.cap;
              setCtxMenu(null);
              void store.moveCapsule(c.capsule_id, topic.topic_id, undefined, c.version);
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] hover:bg-[var(--bg-surface-hover)]"
            style={{ color: 'var(--text-primary)' }}
          >
            <ArrowUpLeft size={12.5} />
            移动到当前主题
          </button>
          <button
            type="button"
            onClick={() => {
              const c = ctxMenu.cap;
              setCtxMenu(null);
              void store.copyCapsule(c.capsule_id, topic.topic_id);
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
              const c = ctxMenu.cap;
              setCtxMenu(null);
              void store.softDeleteCapsule(c.capsule_id);
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] hover:bg-[var(--danger-soft)]"
            style={{ color: 'var(--danger)' }}
          >
            <Trash2 size={12.5} />
            删除
          </button>
        </div>
      )}
    </>
  );
};
