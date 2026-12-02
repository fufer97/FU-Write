import React, { useEffect } from 'react';

export interface ConfirmOptions {
  title: string;
  content: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
}

interface ConfirmDialogProps {
  options: ConfirmOptions | null;
  onClose: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({ options, onClose }) => {
  useEffect(() => {
    if (!options) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [options, onClose]);

  if (!options) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[2px]"
      onMouseDown={onClose}
    >
      <div
        className="anim-pop-in w-[360px] rounded-[18px] border p-5"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
          boxShadow: 'var(--shadow-float)',
        }}
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <h3 className="text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>
          {options.title}
        </h3>
        <p className="mt-2 text-[12.5px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          {options.content}
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer whitespace-nowrap shrink-0 rounded-lg border px-3 py-1.5 text-[12px] transition-colors hover:bg-[var(--bg-surface-hover)]"
            style={{ borderColor: 'var(--border-strong)', color: 'var(--text-secondary)' }}
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => {
              options.onConfirm();
              onClose();
            }}
            className="cursor-pointer whitespace-nowrap shrink-0 rounded-lg px-3.5 py-1.5 text-[12px] font-medium"
            style={{
              backgroundColor: options.danger ? 'var(--danger)' : 'var(--accent)',
              color: '#ffffff',
            }}
          >
            {options.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
