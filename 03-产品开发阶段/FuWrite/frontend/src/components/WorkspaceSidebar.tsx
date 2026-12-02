import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ChevronRight,
  FileText,
  Inbox,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RotateCcw,
  Settings,
  Sun,
  Trash2,
} from 'lucide-react';
import { INBOX_TOPIC_ID, type FuWriteStore } from '../store/useFuWriteStore';
import type { Topic } from '../types/domain';
import type { ConfirmOptions } from './ConfirmDialog';
import { TrashModal } from './TrashModal';

interface WorkspaceSidebarProps {
  store: FuWriteStore;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onOpenSettings: () => void;
  onRequestConfirm: (opts: ConfirmOptions) => void;
  hoveredDropTopicId: string | null;
}

export const WorkspaceSidebar: React.FC<WorkspaceSidebarProps> = ({
  store,
  collapsed,
  onToggleCollapse,
  onOpenSettings,
  onRequestConfirm,
  hoveredDropTopicId,
}) => {
  const [archivedOpen, setArchivedOpen] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; topic: Topic } | null>(null);
  const [dragTopicId, setDragTopicId] = useState<string | null>(null);
  const [dragOverTopicId, setDragOverTopicId] = useState<string | null>(null);

  const renameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (renamingId) {
      window.setTimeout(() => {
        renameInputRef.current?.focus();
        renameInputRef.current?.select();
      }, 20);
    }
  }, [renamingId]);

  useEffect(() => {
    const close = () => setCtxMenu(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, []);

  const capsuleCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of store.state.capsules) {
      if (c.status === 'ACTIVE' && !c.is_folded_origin) {
        map.set(c.topic_id, (map.get(c.topic_id) ?? 0) + 1);
      }
    }
    return map;
  }, [store.state.capsules]);

  const inboxTopic = store.state.topics.find((t) => t.is_inbox);
  const activeTopics = useMemo(
    () =>
      store.state.topics
        .filter((t) => !t.is_inbox && t.status === 'ACTIVE')
        .sort((a, b) => a.sort_order - b.sort_order),
    [store.state.topics]
  );
  const archivedTopics = useMemo(
    () => store.state.topics.filter((t) => !t.is_inbox && t.status === 'ARCHIVED'),
    [store.state.topics]
  );

  const startRename = (topic: Topic) => {
    if (topic.is_inbox || topic.status === 'ARCHIVED') return;
    setRenamingId(topic.topic_id);
    setRenameDraft(topic.title);
  };

  const commitRename = (topic: Topic) => {
    const trimmed = renameDraft.trim();
    setRenamingId(null);
    if (trimmed && trimmed !== topic.title) {
      void store.renameTopic(topic.topic_id, trimmed, topic.version);
    }
  };

  const handleTopicDrop = (targetId: string) => {
    if (!dragTopicId || dragTopicId === targetId) {
      setDragTopicId(null);
      setDragOverTopicId(null);
      return;
    }
    const list = [...activeTopics];
    const fromIdx = list.findIndex((t) => t.topic_id === dragTopicId);
    const toIdx = list.findIndex((t) => t.topic_id === targetId);
    if (fromIdx < 0 || toIdx < 0) return;
    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);
    setDragTopicId(null);
    setDragOverTopicId(null);
    void store.reorderTopics(list.map((t) => t.topic_id));
  };

  const isDark = store.state.appPref.theme_mode === 'dark';

  if (collapsed) {
    return (
      <>
        <aside
          className="flex h-full w-[44px] shrink-0 flex-col items-center justify-between border-r py-3"
          style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border-hairline)' }}
        >
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={onToggleCollapse}
              title="展开侧栏"
              className="cursor-pointer rounded-lg p-1.5 hover:bg-[var(--bg-surface-hover)]"
              style={{ color: 'var(--text-secondary)' }}
            >
              <PanelLeftOpen size={16} />
            </button>
            <button
              type="button"
              data-drop-topic-id={INBOX_TOPIC_ID}
              onClick={() => store.selectTopic(INBOX_TOPIC_ID)}
              title="自由暂存区"
              className="cursor-pointer rounded-lg p-1.5 transition-colors"
              style={{
                backgroundColor:
                  hoveredDropTopicId === INBOX_TOPIC_ID || store.state.activeTopicId === INBOX_TOPIC_ID
                    ? 'var(--accent-soft)'
                    : 'transparent',
                color:
                  store.state.activeTopicId === INBOX_TOPIC_ID
                    ? 'var(--accent)'
                    : 'var(--text-secondary)',
              }}
            >
              <Inbox size={16} />
            </button>
            <button
              type="button"
              onClick={() => void store.createTopic('未命名主题')}
              title="新建"
              className="cursor-pointer rounded-lg p-1.5 hover:bg-[var(--bg-surface-hover)]"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Plus size={16} />
            </button>
          </div>

          <div className="flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={store.toggleTheme}
              title={isDark ? '切换浅色' : '切换暗色'}
              aria-label="切换浅暗外观"
              className="cursor-pointer rounded-lg p-1.5 hover:bg-[var(--bg-surface-hover)]"
              style={{ color: 'var(--text-secondary)' }}
            >
              {isDark ? <Sun size={15} /> : <Moon size={15} />}
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              title="设置"
              aria-label="设置"
              className="cursor-pointer rounded-lg p-1.5 hover:bg-[var(--bg-surface-hover)]"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Settings size={15} />
            </button>
          </div>
        </aside>
        <TrashModal
          open={trashOpen}
          onClose={() => setTrashOpen(false)}
          store={store}
          onRequestConfirm={onRequestConfirm}
        />
      </>
    );
  }

  return (
    <>
      <aside
        className="flex h-full w-[220px] shrink-0 flex-col border-r"
        style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border-hairline)' }}
      >
        {/* Top brand row */}
        <div className="flex items-center justify-between px-3.5 pt-3.5 pb-2.5">
          <span className="text-[13.5px] font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            FuWrite
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void store.createTopic('未命名主题')}
              title="新建主题"
              aria-label="新建"
              className="cursor-pointer rounded-lg p-1.5 hover:bg-[var(--bg-surface-hover)]"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Plus size={15} />
            </button>
            <button
              type="button"
              onClick={onToggleCollapse}
              title="收起侧栏"
              aria-label="收起侧栏"
              className="cursor-pointer rounded-lg p-1.5 hover:bg-[var(--bg-surface-hover)]"
              style={{ color: 'var(--text-secondary)' }}
            >
              <PanelLeftClose size={15} />
            </button>
          </div>
        </div>

        {/* Scrollable topic list */}
        <div className="flex-1 overflow-y-auto px-2 pb-2">
          {/* Slot #1: Permanently pinned TP-INBOX (no delete/archive/rename) */}
          {inboxTopic && (
            <button
              type="button"
              data-drop-topic-id={INBOX_TOPIC_ID}
              onClick={() => store.selectTopic(INBOX_TOPIC_ID)}
              className="mb-2 flex w-full cursor-pointer items-center justify-between rounded-[10px] px-2.5 py-2 text-left text-[12.5px] font-medium transition-all"
              style={{
                backgroundColor:
                  hoveredDropTopicId === INBOX_TOPIC_ID
                    ? 'var(--accent-soft)'
                    : store.state.activeTopicId === INBOX_TOPIC_ID
                      ? 'var(--bg-surface)'
                      : 'transparent',
                color:
                  store.state.activeTopicId === INBOX_TOPIC_ID
                    ? 'var(--text-primary)'
                    : 'var(--text-secondary)',
                boxShadow:
                  hoveredDropTopicId === INBOX_TOPIC_ID
                    ? '0 0 0 1.5px var(--accent)'
                    : store.state.activeTopicId === INBOX_TOPIC_ID
                      ? 'var(--shadow-card)'
                      : 'none',
              }}
            >
              <span className="flex min-w-0 items-center gap-2">
                <Inbox size={14} className="shrink-0" style={{ color: 'var(--accent)' }} />
                <span className="truncate">自由暂存区</span>
              </span>
              <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {capsuleCounts.get(INBOX_TOPIC_ID) ?? 0}
              </span>
            </button>
          )}

          {/* Active topics (draggable sort_order + capsule drop zone) */}
          <div className="space-y-0.5">
            {activeTopics.map((topic) => {
              const isSelected = store.state.activeTopicId === topic.topic_id;
              const isDropHighlight = hoveredDropTopicId === topic.topic_id;
              const isReorderOver = dragOverTopicId === topic.topic_id && dragTopicId !== topic.topic_id;

              return (
                <div
                  key={topic.topic_id}
                  data-drop-topic-id={topic.topic_id}
                  draggable={renamingId !== topic.topic_id}
                  onDragStart={() => setDragTopicId(topic.topic_id)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragTopicId) setDragOverTopicId(topic.topic_id);
                  }}
                  onDragLeave={() => setDragOverTopicId(null)}
                  onDrop={() => handleTopicDrop(topic.topic_id)}
                  onDragEnd={() => {
                    setDragTopicId(null);
                    setDragOverTopicId(null);
                  }}
                  onClick={() => store.selectTopic(topic.topic_id)}
                  onDoubleClick={() => startRename(topic)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setCtxMenu({ x: e.clientX, y: e.clientY, topic });
                  }}
                  className="group flex cursor-pointer items-center justify-between rounded-[10px] px-2.5 py-2 text-[12.5px] transition-all"
                  style={{
                    backgroundColor: isDropHighlight
                      ? 'var(--accent-soft)'
                      : isSelected
                        ? 'var(--bg-surface)'
                        : 'transparent',
                    color: isSelected ? 'var(--text-primary)' : 'var(--text-secondary)',
                    boxShadow: isDropHighlight
                      ? '0 0 0 1.5px var(--accent)'
                      : isSelected
                        ? 'var(--shadow-card)'
                        : 'none',
                    borderTop: isReorderOver ? '2px solid var(--accent)' : '2px solid transparent',
                  }}
                >
                  <span className="flex min-w-0 flex-1 items-center gap-2">
                    <FileText size={13.5} className="shrink-0 opacity-65" />
                    {renamingId === topic.topic_id ? (
                      <input
                        ref={renameInputRef}
                        type="text"
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onBlur={() => commitRename(topic)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitRename(topic);
                          if (e.key === 'Escape') setRenamingId(null);
                        }}
                        onClick={(e) => e.stopPropagation()}
                        className="selectable-text w-full rounded bg-[var(--bg-input)] px-1.5 py-0.5 text-[12.5px]"
                        style={{ color: 'var(--text-primary)' }}
                      />
                    ) : (
                      <span className="truncate">{topic.title}</span>
                    )}
                  </span>
                  <span className="ml-1.5 shrink-0 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {capsuleCounts.get(topic.topic_id) ?? 0}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Collapsible Archived section */}
          {archivedTopics.length > 0 && (
            <div className="mt-4">
              <button
                type="button"
                onClick={() => setArchivedOpen((v) => !v)}
                className="flex w-full cursor-pointer items-center gap-1.5 px-2 py-1 text-[11.5px]"
                style={{ color: 'var(--text-muted)' }}
              >
                <ChevronRight
                  size={12}
                  className={`transition-transform ${archivedOpen ? 'rotate-90' : ''}`}
                />
                <span>已归档</span>
                <span>{archivedTopics.length}</span>
              </button>
              {archivedOpen && (
                <div className="mt-1 space-y-0.5">
                  {archivedTopics.map((topic) => {
                    const isSelected = store.state.activeTopicId === topic.topic_id;
                    return (
                      <div
                        key={topic.topic_id}
                        data-drop-topic-id={topic.topic_id}
                        data-drop-readonly="true"
                        onClick={() => store.selectTopic(topic.topic_id)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setCtxMenu({ x: e.clientX, y: e.clientY, topic });
                        }}
                        className="flex cursor-pointer items-center justify-between rounded-[10px] px-2.5 py-1.5 text-[12px] opacity-80"
                        style={{
                          backgroundColor: isSelected ? 'var(--bg-surface)' : 'transparent',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <Archive size={12.5} className="shrink-0 opacity-60" />
                          <span className="truncate">{topic.title}</span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Bottom bar: Trash + Light/Dark one-click toggle right next to Settings (PSD-007) */}
        <div
          className="flex items-center justify-between border-t px-2.5 py-2"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <button
            type="button"
            onClick={() => setTrashOpen(true)}
            className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg px-2 py-1.5 text-[12px] hover:bg-[var(--bg-surface-hover)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Trash2 size={14} />
            <span>废纸篓</span>
            {store.state.trashItems.length > 0 && (
              <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {store.state.trashItems.length}
              </span>
            )}
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={store.toggleTheme}
              title={isDark ? '切换浅色' : '切换暗色'}
              aria-label="切换浅暗外观"
              className="cursor-pointer rounded-lg p-1.5 hover:bg-[var(--bg-surface-hover)]"
              style={{ color: 'var(--text-secondary)' }}
            >
              {isDark ? <Sun size={14} /> : <Moon size={14} />}
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              title="设置"
              aria-label="设置"
              className="flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-lg px-2 py-1.5 text-[12px] hover:bg-[var(--bg-surface-hover)]"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Settings size={14} />
              <span>设置</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Topic right-click context menu */}
      {ctxMenu && !ctxMenu.topic.is_inbox && (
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
          {ctxMenu.topic.status === 'ACTIVE' ? (
            <>
              <button
                type="button"
                onClick={() => {
                  const t = ctxMenu.topic;
                  setCtxMenu(null);
                  startRename(t);
                }}
                className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] hover:bg-[var(--bg-surface-hover)]"
                style={{ color: 'var(--text-primary)' }}
              >
                重命名
              </button>
              <button
                type="button"
                onClick={() => {
                  const tid = ctxMenu.topic.topic_id;
                  setCtxMenu(null);
                  void store.archiveTopic(tid);
                }}
                className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] hover:bg-[var(--bg-surface-hover)]"
                style={{ color: 'var(--text-primary)' }}
              >
                <Archive size={12.5} />
                归档
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                const tid = ctxMenu.topic.topic_id;
                setCtxMenu(null);
                void store.restoreArchivedTopic(tid);
              }}
              className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] hover:bg-[var(--bg-surface-hover)]"
              style={{ color: 'var(--accent)' }}
            >
              <RotateCcw size={12.5} />
              恢复
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              const tid = ctxMenu.topic.topic_id;
              setCtxMenu(null);
              void store.softDeleteTopic(tid);
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] hover:bg-[var(--danger-soft)]"
            style={{ color: 'var(--danger)' }}
          >
            <Trash2 size={12.5} />
            删除
          </button>
        </div>
      )}

      <TrashModal
        open={trashOpen}
        onClose={() => setTrashOpen(false)}
        store={store}
        onRequestConfirm={onRequestConfirm}
      />
    </>
  );
};
