import React from 'react';
import { X } from 'lucide-react';
import type { ToastMessage } from '../types/domain';

interface ToastViewportProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export const ToastViewport: React.FC<ToastViewportProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div className="pointer-events-none fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 flex-col items-center gap-2">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="glass-surface anim-pop-in pointer-events-auto flex items-center gap-2.5 rounded-full border px-3.5 py-2 text-[12.5px]"
          style={{
            borderColor:
              t.tone === 'danger'
                ? 'var(--danger)'
                : t.tone === 'success'
                  ? 'var(--accent)'
                  : 'var(--border-strong)',
            boxShadow: 'var(--shadow-float)',
            color: 'var(--text-primary)',
          }}
        >
          <span
            className="h-1.5 w-1.5 shrink-0 rounded-full"
            style={{
              backgroundColor:
                t.tone === 'danger'
                  ? 'var(--danger)'
                  : t.tone === 'success'
                    ? 'var(--success)'
                    : 'var(--accent)',
            }}
          />
          <span className="whitespace-nowrap">{t.text}</span>
          {t.actionLabel && t.onAction && (
            <button
              type="button"
              onClick={() => {
                t.onAction?.();
                onDismiss(t.id);
              }}
              className="cursor-pointer whitespace-nowrap shrink-0 rounded-full px-2 py-0.5 text-[11.5px] font-medium"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              {t.actionLabel}
            </button>
          )}
          <button
            type="button"
            onClick={() => onDismiss(t.id)}
            aria-label="关闭提示"
            className="cursor-pointer rounded-full p-0.5 opacity-60 hover:opacity-100"
          >
            <X size={12} />
          </button>
        </div>
      ))}
    </div>
  );
};
