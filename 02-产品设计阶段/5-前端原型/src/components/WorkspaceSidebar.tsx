import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ChevronRight,
  FileText,
  Inbox,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RotateCcw,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import type { AppStore } from '../store/useAppStore';
import type { Topic } from '../types/domain';

interface WorkspaceSidebarProps {
  store: AppStore;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onOpenSettings: () => void;
  onRequestConfirm: (opts: { title: string; content: string; confirmLabel: string; danger?: boolean; onConfirm: () => void }) => void;
}

export const WorkspaceSidebar: React.FC<WorkspaceSidebarProps> = ({
  store,
  collapsed,
  onToggleCollapse,
  onOpenSettings,
  onRequestConfirm,
}) => {
  const [archivedOpen, setArchivedOpen] = useState(false);
  const [trashModalOpen, setTrashModalOpen] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; topic: Topic } | null>(null);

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
    store.state.capsules
      .filter((c) => c.status === 'ACTIVE')
      .forEach((c) => map.set(c.topic_id, (map.get(c.topic_id) ?? 0) + 1));
    return map;
  }, [store.state.capsules]);

  const inboxTopic = store.state.topics.find((t) => t.is_inbox);
  const activeTopics = store.state.topics.filter((t) => t.status === 'ACTIVE' && !t.is_inbox);
  const archivedTopics = store.state.topics.filter((t) => t.status === 'ARCHIVED');

  const handleCreateTopic = () => {
    const id = store.createTopic('未命名主题');
    setRenamingId(id);
    setRenameDraft('未命名主题');
  };

  const commitRename = () => {
    if (renamingId) {
      store.renameTopic(renamingId, renameDraft);
      setRenamingId(null);
    }
  };

  if (collapsed) {
    return (
      <aside
        className="flex h-full w-11 shrink-0 flex-col items-center justify-between border-r py-3"
        style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border-hairline)' }}
      >
        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={onToggleCollapse}
            className="cursor-pointer rounded-md p-1.5 transition-colors hover:bg-[var(--bg-surface-hover)]"
            style={{ color: 'var(--text-secondary)' }}
            aria-label="展开侧栏"
          >
            <PanelLeftOpen size={16} strokeWidth={1.6} />
          </button>
          <button
            type="button"
            onClick={handleCreateTopic}
            className="cursor-pointer rounded-md p-1.5 transition-colors hover:bg-[var(--bg-surface-hover)]"
            style={{ color: 'var(--accent)' }}
            aria-label="新建"
            title="新建主题"
          >
            <Plus size={16} strokeWidth={1.8} />
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenSettings}
          className="cursor-pointer rounded-md p-1.5 transition-colors hover:bg-[var(--bg-surface-hover)]"
          style={{ color: 'var(--text-secondary)' }}
          aria-label="设置"
          title="设置 (⌘,)"
        >
          <Settings size={16} strokeWidth={1.6} />
        </button>
      </aside>
    );
  }

  return (
    <>
      <aside
        className="flex h-full w-[220px] shrink-0 flex-col border-r"
        style={{
          backgroundColor: 'var(--bg-sidebar)',
          borderColor: 'var(--border-hairline)',
          backdropFilter: 'blur(16px)',
        }}
      >
        {/* Top Row: + 新建 + Collapse */}
        <div className="flex items-center gap-1.5 px-3 pt-3 pb-2">
          <button
            type="button"
            onClick={handleCreateTopic}
            className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border py-1.5 text-[12.5px] font-medium transition-all hover:border-[var(--border-strong)] active:scale-[0.98]"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
              boxShadow: 'var(--shadow-card)',
            }}
          >
            <Plus size={14} strokeWidth={1.8} style={{ color: 'var(--accent)' }} />
            <span>新建</span>
          </button>
          <button
            type="button"
            onClick={onToggleCollapse}
            className="cursor-pointer rounded-lg p-1.5 transition-colors hover:bg-[var(--bg-surface-hover)]"
            style={{ color: 'var(--text-muted)' }}
            aria-label="收起侧栏"
          >
            <PanelLeftClose size={15} strokeWidth={1.6} />
          </button>
        </div>

        {/* Pinned Inbox */}
        {inboxTopic && (
          <div className="px-2 pb-2">
            <button
              type="button"
              data-inbox-drop="true"
              onClick={() => store.setActiveTopic(inboxTopic.topic_id)}
              className="flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 text-[13px] transition-all"
              style={{
                backgroundColor:
                  store.state.activeTopicId === inboxTopic.topic_id ? 'var(--accent-soft)' : 'transparent',
                color:
                  store.state.activeTopicId === inboxTopic.topic_id ? 'var(--accent)' : 'var(--text-primary)',
                fontWeight: store.state.activeTopicId === inboxTopic.topic_id ? 500 : 400,
              }}
            >
              <span className="flex items-center gap-2 truncate">
                <Inbox size={15} strokeWidth={1.65} />
                <span className="truncate">自由暂存区</span>
              </span>
              <span
                className="rounded-full px-1.5 py-0.2 text-[11px] tabular-nums"
                style={{ color: 'var(--text-muted)' }}
              >
                {capsuleCounts.get(inboxTopic.topic_id) ?? 0}
              </span>
            </button>
          </div>
        )}

        <div className="mx-3 border-t" style={{ borderColor: 'var(--border-hairline)' }} />

        {/* Active Topics */}
        <div className="flex-1 overflow-y-auto px-2 py-2">
          <div className="flex flex-col gap-0.5">
            {activeTopics.map((topic) => {
              const isSelected = store.state.activeTopicId === topic.topic_id;
              const isEditing = renamingId === topic.topic_id;
              return (
                <div
                  key={topic.topic_id}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setCtxMenu({ x: e.clientX, y: e.clientY, topic });
                  }}
                  onDoubleClick={() => {
                    setRenamingId(topic.topic_id);
                    setRenameDraft(topic.title);
                  }}
                >
                  {isEditing ? (
                    <input
                      ref={renameInputRef}
                      type="text"
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      onBlur={commitRename}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitRename();
                        if (e.key === 'Escape') setRenamingId(null);
                      }}
                      className="w-full rounded-lg border px-2.5 py-1.5 text-[13px] outline-none"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--accent)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => store.setActiveTopic(topic.topic_id)}
                      className="group flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors hover:bg-[var(--bg-surface-hover)]"
                      style={{
                        backgroundColor: isSelected ? 'var(--bg-surface)' : undefined,
                        boxShadow: isSelected ? 'var(--shadow-card)' : undefined,
                        color: 'var(--text-primary)',
                        fontWeight: isSelected ? 500 : 400,
                      }}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <FileText
                          size={14}
                          strokeWidth={1.6}
                          style={{ color: isSelected ? 'var(--accent)' : 'var(--text-muted)' }}
                          className="shrink-0"
                        />
                        <span className="truncate">{topic.title}</span>
                      </span>
                      <span className="shrink-0 text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                        {capsuleCounts.get(topic.topic_id) ?? 0}
                      </span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom Collapsible Area: 已归档 + 废纸篓 + Settings */}
        <div className="border-t px-2 py-2" style={{ borderColor: 'var(--border-hairline)' }}>
          <button
            type="button"
            onClick={() => setArchivedOpen((v) => !v)}
            className="flex w-full cursor-pointer items-center justify-between rounded-lg px-2 py-1.5 text-[12px] transition-colors hover:bg-[var(--bg-surface-hover)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            <span className="flex items-center gap-1.5">
              <ChevronRight
                size={13}
                className={`transition-transform duration-150 ${archivedOpen ? 'rotate-90' : ''}`}
              />
              <Archive size={13} strokeWidth={1.6} />
              <span>已归档</span>
            </span>
            <span className="text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
              {archivedTopics.length}
            </span>
          </button>

          {archivedOpen && archivedTopics.length > 0 && (
            <div className="mt-0.5 mb-1 flex flex-col gap-0.5 pl-4">
              {archivedTopics.map((topic) => {
                const isSelected = store.state.activeTopicId === topic.topic_id;
                return (
                  <button
                    key={topic.topic_id}
                    type="button"
                    onClick={() => store.setActiveTopic(topic.topic_id)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setCtxMenu({ x: e.clientX, y: e.clientY, topic });
                    }}
                    className="flex w-full cursor-pointer items-center justify-between rounded-md px-2 py-1.5 text-left text-[12px] transition-colors hover:bg-[var(--bg-surface-hover)]"
                    style={{
                      backgroundColor: isSelected ? 'var(--bg-surface)' : undefined,
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <span className="truncate">{topic.title}</span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="mt-0.5 flex items-center justify-between gap-1">
            <button
              type="button"
              onClick={() => setTrashModalOpen(true)}
              className="flex flex-1 cursor-pointer items-center justify-between rounded-lg px-2 py-1.5 text-[12px] transition-colors hover:bg-[var(--bg-surface-hover)]"
              style={{ color: 'var(--text-secondary)' }}
            >
              <span className="flex items-center gap-1.5 pl-4">
                <Trash2 size={13} strokeWidth={1.6} />
                <span>废纸篓</span>
              </span>
              <span className="text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                {store.state.trash.length}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenSettings}
              className="cursor-pointer rounded-lg p-1.5 transition-colors hover:bg-[var(--bg-surface-hover)]"
              style={{ color: 'var(--text-secondary)' }}
              aria-label="设置"
              title="设置 (⌘,)"
            >
              <Settings size={14} strokeWidth={1.6} />
            </button>
          </div>
        </div>
      </aside>

      {/* Topic Right-Click Context Menu */}
      {ctxMenu && (
        <div
          className="glass-surface anim-pop-in fixed z-50 w-32 rounded-lg border p-1 text-[12px]"
          style={{
            left: ctxMenu.x,
            top: ctxMenu.y,
            borderColor: 'var(--border-strong)',
            boxShadow: 'var(--shadow-float)',
          }}
        >
          {ctxMenu.topic.status === 'ACTIVE' ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setRenamingId(ctxMenu.topic.topic_id);
                  setRenameDraft(ctxMenu.topic.title);
                  setCtxMenu(null);
                }}
                className="flex w-full cursor-pointer rounded-md px-2.5 py-1.5 text-left hover:bg-[var(--bg-surface-hover)]"
              >
                重命名
              </button>
              <button
                type="button"
                onClick={() => {
                  store.archiveTopic(ctxMenu.topic.topic_id);
                  setCtxMenu(null);
                }}
                className="flex w-full cursor-pointer rounded-md px-2.5 py-1.5 text-left hover:bg-[var(--bg-surface-hover)]"
              >
                归档
              </button>
              <button
                type="button"
                onClick={() => {
                  store.trashTopic(ctxMenu.topic.topic_id);
                  setCtxMenu(null);
                }}
                className="flex w-full cursor-pointer rounded-md px-2.5 py-1.5 text-left hover:bg-[var(--danger-soft)]"
                style={{ color: 'var(--danger)' }}
              >
                删除
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  store.restoreTopic(ctxMenu.topic.topic_id);
                  setCtxMenu(null);
                }}
                className="flex w-full cursor-pointer rounded-md px-2.5 py-1.5 text-left hover:bg-[var(--bg-surface-hover)]"
              >
                恢复
              </button>
              <button
                type="button"
                onClick={() => {
                  store.trashTopic(ctxMenu.topic.topic_id);
                  setCtxMenu(null);
                }}
                className="flex w-full cursor-pointer rounded-md px-2.5 py-1.5 text-left hover:bg-[var(--danger-soft)]"
                style={{ color: 'var(--danger)' }}
              >
                删除
              </button>
            </>
          )}
        </div>
      )}

      {/* Lightweight Trash List Modal */}
      {trashModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 backdrop-blur-[2px]"
          onClick={() => setTrashModalOpen(false)}
        >
          <div
            className="glass-surface anim-pop-in flex max-h-[420px] w-[420px] flex-col rounded-2xl border p-4"
            style={{ borderColor: 'var(--border-strong)', boxShadow: 'var(--shadow-float)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <span className="text-[14px] font-medium">废纸篓</span>
              <div className="flex items-center gap-2">
                {store.state.trash.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onRequestConfirm({
                        title: '清空废纸篓',
                        content: '删除后不可恢复',
                        confirmLabel: '彻底删除',
                        danger: true,
                        onConfirm: () => store.emptyTrash(),
                      })
                    }
                    className="cursor-pointer rounded-md px-2 py-1 text-[12px] transition-colors hover:bg-[var(--danger-soft)]"
                    style={{ color: 'var(--danger)' }}
                  >
                    清空
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setTrashModalOpen(false)}
                  className="cursor-pointer rounded-md p-1 hover:bg-[var(--bg-surface-hover)]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            {store.state.trash.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center py-10 text-[13px]" style={{ color: 'var(--text-muted)' }}>
                空空如也
              </div>
            ) : (
              <div className="flex flex-1 flex-col gap-2 overflow-y-auto">
                {store.state.trash.map((item) => (
                  <div
                    key={item.trash_id}
                    className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5"
                    style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px]" style={{ color: 'var(--text-primary)' }}>
                        {item.summary}
                      </p>
                      <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        {item.entity_type === 'TOPIC' ? '主题' : '胶囊'} · 剩余 {item.days_remaining} 天
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => store.restoreTrashItem(item.trash_id)}
                        className="flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[12px] hover:bg-[var(--bg-surface-hover)]"
                        style={{ color: 'var(--accent)' }}
                      >
                        <RotateCcw size={12} />
                        <span>恢复</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onRequestConfirm({
                            title: '彻底删除',
                            content: '删除后不可恢复',
                            confirmLabel: '彻底删除',
                            danger: true,
                            onConfirm: () => store.purgeTrashItem(item.trash_id),
                          })
                        }
                        className="cursor-pointer rounded-md px-2 py-1 text-[12px] hover:bg-[var(--danger-soft)]"
                        style={{ color: 'var(--danger)' }}
                      >
                        彻底删除
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
