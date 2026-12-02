import React, { useEffect } from 'react';
import { RotateCcw, Trash2, X } from 'lucide-react';
import type { FuWriteStore } from '../store/useFuWriteStore';
import type { ConfirmOptions } from './ConfirmDialog';

interface TrashModalProps {
  open: boolean;
  onClose: () => void;
  store: FuWriteStore;
  onRequestConfirm: (opts: ConfirmOptions) => void;
}

export const TrashModal: React.FC<TrashModalProps> = ({
  open,
  onClose,
  store,
  onRequestConfirm,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const items = store.state.trashItems;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/30 backdrop-blur-[3px]"
      onMouseDown={onClose}
    >
      <div
        className="anim-pop-in flex max-h-[76vh] w-[460px] flex-col overflow-hidden rounded-[20px] border"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
          boxShadow: 'var(--shadow-float)',
        }}
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="废纸篓"
      >
        <div
          className="flex items-center justify-between border-b px-5 py-3.5"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <div className="flex items-center gap-2">
            <Trash2 size={15} style={{ color: 'var(--text-secondary)' }} />
            <span className="text-[13.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>
              废纸篓
            </span>
            <span className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
              {items.length}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {items.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  onRequestConfirm({
                    title: '清空废纸篓',
                    content: `将永久清除全部 ${items.length} 条记录，且不可撤销。`,
                    confirmLabel: '清空',
                    danger: true,
                    onConfirm: () => void store.emptyTrash(),
                  })
                }
                className="cursor-pointer whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1 text-[11.5px] hover:bg-[var(--danger-soft)]"
                style={{ color: 'var(--danger)' }}
              >
                清空
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭废纸篓"
              className="cursor-pointer rounded-lg p-1 hover:bg-[var(--bg-surface-hover)]"
              style={{ color: 'var(--text-muted)' }}
            >
              <X size={15} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {items.length === 0 ? (
            <div className="py-12 text-center text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
              废纸篓为空
            </div>
          ) : (
            <div className="space-y-2">
              {items.map((item) => (
                <div
                  key={item.trash_id}
                  className="flex items-center justify-between gap-3 rounded-[12px] border px-3.5 py-2.5"
                  style={{
                    borderColor: 'var(--border-hairline)',
                    backgroundColor: 'var(--bg-canvas)',
                  }}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12.5px]" style={{ color: 'var(--text-primary)' }}>
                      {item.summary}
                    </p>
                    <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {item.entity_type === 'TOPIC' ? '主题' : '胶囊'} · 剩余 {item.days_remaining} 天
                    </span>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void store.restoreTrashItem(item.trash_id)}
                      className="flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1 text-[11.5px] hover:bg-[var(--bg-surface-hover)]"
                      style={{ color: 'var(--accent)' }}
                    >
                      <RotateCcw size={12} />
                      恢复
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onRequestConfirm({
                          title: '彻底删除',
                          content: `确定永久删除「${item.summary}」？此操作不可撤销。`,
                          confirmLabel: '彻底删除',
                          danger: true,
                          onConfirm: () => void store.purgeTrashItem(item.trash_id),
                        })
                      }
                      className="cursor-pointer whitespace-nowrap shrink-0 rounded-lg px-2 py-1 text-[11.5px] hover:bg-[var(--danger-soft)]"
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
    </div>
  );
};
