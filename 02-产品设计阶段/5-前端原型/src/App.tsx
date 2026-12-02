import React, { useEffect, useState } from 'react';
import { useAppStore } from './store/useAppStore';
import { MacMenuBar } from './components/MacMenuBar';
import { WorkspaceSidebar } from './components/WorkspaceSidebar';
import { LogicCanvas } from './components/LogicCanvas';
import { ArticleWorkbench } from './components/ArticleWorkbench';
import { InPlaceByokOverlay, SettingsModal } from './components/SettingsModal';

interface ConfirmDialogState {
  title: string;
  content: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
}

export const App: React.FC = () => {
  const store = useAppStore();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  // Global macOS keyboard shortcuts: ⌘, (Settings), ⌘Z (Undo), Esc (Close modals)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key === ',') {
        e.preventDefault();
        setSettingsOpen((v) => !v);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !e.shiftKey && !isEditable) {
        e.preventDefault();
        store.undo();
      } else if (e.key === 'Escape') {
        if (confirmDialog) setConfirmDialog(null);
        else if (settingsOpen) setSettingsOpen(false);
        else if (store.byokOverlayOpen) store.cancelByokPending();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmDialog, settingsOpen, store]);

  return (
    <div className="flex h-full w-full flex-col overflow-hidden" style={{ backgroundColor: 'var(--bg-window)' }}>
      {/* Simulated 28px macOS Top Menu Bar (keeps prototype controls completely outside the main window) */}
      <MacMenuBar store={store} onFocusMain={() => setSettingsOpen(false)} />

      {/* Main 3-Pane Application Window */}
      <main className="relative flex min-h-0 flex-1 overflow-hidden">
        <WorkspaceSidebar
          store={store}
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
          onOpenSettings={() => setSettingsOpen(true)}
          onRequestConfirm={(opts) => setConfirmDialog(opts)}
        />

        <LogicCanvas store={store} />

        <ArticleWorkbench store={store} />
      </main>

      {/* Modals & Overlays */}
      <InPlaceByokOverlay store={store} />
      <SettingsModal
        store={store}
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onRequestConfirm={(opts) => setConfirmDialog(opts)}
      />

      {/* Minimal Secondary Confirmation Modal */}
      {confirmDialog && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/25 backdrop-blur-[2px]"
          onClick={() => setConfirmDialog(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-surface anim-pop-in w-[320px] rounded-2xl border p-4"
            style={{ borderColor: 'var(--border-strong)', boxShadow: 'var(--shadow-float)' }}
          >
            <h2 className="text-[14px] font-medium" style={{ color: 'var(--text-primary)' }}>
              {confirmDialog.title}
            </h2>
            <p className="mt-1.5 text-[12.5px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {confirmDialog.content}
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDialog(null)}
                className="cursor-pointer rounded-lg px-3 py-1.5 text-[12.5px] hover:bg-[var(--bg-surface-hover)]"
                style={{ color: 'var(--text-secondary)' }}
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  confirmDialog.onConfirm();
                  setConfirmDialog(null);
                }}
                className="cursor-pointer rounded-lg px-3.5 py-1.5 text-[12.5px] font-medium"
                style={{
                  backgroundColor: confirmDialog.danger ? 'var(--danger)' : 'var(--accent)',
                  color: '#ffffff',
                }}
              >
                {confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Subtle Bottom Toast Stack */}
      <div className="pointer-events-none fixed bottom-5 left-1/2 z-[70] flex -translate-x-1/2 flex-col items-center gap-2">
        {store.toasts.map((t) => (
          <div
            key={t.id}
            className="glass-surface anim-pop-in pointer-events-auto flex items-center gap-3 rounded-full border px-4 py-2 text-[12.5px]"
            style={{
              borderColor: 'var(--border-strong)',
              boxShadow: 'var(--shadow-float)',
              color: 'var(--text-primary)',
            }}
          >
            <span>{t.text}</span>
            {t.actionLabel && t.onAction && (
              <button
                type="button"
                onClick={t.onAction}
                className="cursor-pointer font-medium hover:underline"
                style={{ color: 'var(--accent)' }}
              >
                {t.actionLabel}
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

export default App;
