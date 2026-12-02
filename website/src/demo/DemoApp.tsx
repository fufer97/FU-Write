import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Download,
  Film,
  RotateCcw,
} from 'lucide-react';
import { setIpcInvokerForTest } from '@fuwrite/lib/ipc';
import { INBOX_TOPIC_ID, useFuWriteStore } from '@fuwrite/store/useFuWriteStore';
import { ArticleWorkbench } from '@fuwrite/components/ArticleWorkbench';
import { ConfirmDialog, type ConfirmOptions } from '@fuwrite/components/ConfirmDialog';
import { InboxCanvas } from '@fuwrite/components/InboxCanvas';
import { InPlaceByokOverlay } from '@fuwrite/components/InPlaceByokOverlay';
import { LogicCanvas } from '@fuwrite/components/LogicCanvas';
import { SettingsModal } from '@fuwrite/components/SettingsModal';
import { ToastViewport } from '@fuwrite/components/ToastViewport';
import { WorkspaceSidebar } from '@fuwrite/components/WorkspaceSidebar';
import { demoMockIpc } from './mockIpcEngine';
import {
  GITHUB_RELEASES_URL,
  GuidedDirectorOverlay,
} from './GuidedDirectorOverlay';

// Register browser memory mock IPC synchronously before store mounts
setIpcInvokerForTest(demoMockIpc.invoke);

interface DemoAppProps {
  onBackToLanding: () => void;
}

const DemoWorkspaceInner: React.FC<{
  onBackToLanding: () => void;
  onHardReset: () => void;
}> = ({ onBackToLanding, onHardReset }) => {
  const store = useFuWriteStore();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirmOptions, setConfirmOptions] = useState<ConfirmOptions | null>(null);
  const [hoveredDropTopicId, setHoveredDropTopicId] = useState<string | null>(null);
  const [directorActive, setDirectorActive] = useState(true);
  const [branchPromptState, setBranchPromptState] = useState<{ open: boolean; forceRegen: boolean }>({
    open: false,
    forceRegen: false,
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') {
        const tag = (document.activeElement?.tagName ?? '').toUpperCase();
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        e.preventDefault();
        void store.undoLast();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [store]);

  const activeTopic = store.activeTopic;
  const isInbox = !activeTopic || activeTopic.topic_id === INBOX_TOPIC_ID || activeTopic.is_inbox;

  const handleRequestGenerateArticle = (forceRegen: boolean) => {
    if (!activeTopic || isInbox) return;
    const unconfirmed = store.state.links.filter(
      (l) => l.topic_id === activeTopic.topic_id && l.confirm_status === 'AI_SUGGESTED'
    );
    if (unconfirmed.length > 0) {
      setBranchPromptState({ open: true, forceRegen });
      return;
    }
    const existingDoc = store.state.articleDocs.find((d) => d.topic_id === activeTopic.topic_id);
    const tier = existingDoc?.active_style ?? 'LIGHT_SMOOTH';
    void store.generateArticle(activeTopic.topic_id, tier, false, forceRegen);
  };

  const handleConfirmBranchGenerate = (confirmAllFirst: boolean) => {
    if (!activeTopic) return;
    const { forceRegen } = branchPromptState;
    setBranchPromptState({ open: false, forceRegen: false });
    const existingDoc = store.state.articleDocs.find((d) => d.topic_id === activeTopic.topic_id);
    const tier = existingDoc?.active_style ?? 'LIGHT_SMOOTH';
    void store.generateArticle(activeTopic.topic_id, tier, confirmAllFirst, forceRegen);
  };

  return (
    <div
      className="flex h-screen w-screen flex-col overflow-hidden"
      style={{ backgroundColor: 'var(--bg-window)', color: 'var(--text-primary)' }}
    >
      {/* Slim Demo Chrome Header — quiet, functional, zero visual clutter */}
      <header
        className="flex h-11 shrink-0 items-center justify-between gap-3 border-b px-3.5 text-xs"
        style={{
          backgroundColor: 'var(--bg-sidebar)',
          borderColor: 'var(--border-hairline)',
          color: 'var(--text-secondary)',
        }}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onBackToLanding}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 font-medium transition hover:opacity-80"
            style={{ color: 'var(--text-primary)' }}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            返回宣传页
          </button>
          <span className="h-3.5 w-px" style={{ backgroundColor: 'var(--border-strong)' }} />
          <span className="hidden items-center gap-1.5 truncate sm:inline-flex">
            <BookOpen className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
            <span>
              网页交互预览 · 离线模拟版（素材摘自{' '}
              <a
                href="https://bojieli.github.io/ai-agent-book/"
                target="_blank"
                rel="noreferrer"
                className="underline decoration-dotted underline-offset-2 hover:opacity-80"
                style={{ color: 'var(--text-primary)' }}
              >
                《深入理解 AI Agent》
              </a>
              ）
            </span>
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {!directorActive && (
            <button
              type="button"
              onClick={() => setDirectorActive(true)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 font-medium transition hover:opacity-90"
              style={{
                borderColor: 'var(--border-strong)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-primary)',
              }}
            >
              <Film className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
              继续引导
            </button>
          )}
          <button
            type="button"
            onClick={onHardReset}
            title="重置全部演示状态并重新开始新手引导"
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 font-medium transition hover:opacity-90"
            style={{
              borderColor: 'var(--border-hairline)',
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--text-secondary)',
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">重置演示</span>
          </button>
          <a
            href={GITHUB_RELEASES_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 font-medium transition hover:opacity-95"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
          >
            <Download className="h-3.5 w-3.5" />
            下载 Mac 版
          </a>
        </div>
      </header>

      {/* Authentic FuWrite Desktop Shell — 100% real latest Mac components */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <WorkspaceSidebar
          store={store}
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
          onOpenSettings={() => setSettingsOpen(true)}
          onRequestConfirm={setConfirmOptions}
          hoveredDropTopicId={hoveredDropTopicId}
        />

        <main className="flex min-w-0 flex-1 overflow-hidden">
          {isInbox || !activeTopic ? (
            <InboxCanvas store={store} onHoverDropTopic={setHoveredDropTopicId} />
          ) : (
            <>
              <LogicCanvas
                store={store}
                topic={activeTopic}
                onHoverDropTopic={setHoveredDropTopicId}
                onRequestGenerateArticle={handleRequestGenerateArticle}
              />
              <ArticleWorkbench
                store={store}
                topic={activeTopic}
                branchPromptOpen={branchPromptState.open}
                onCloseBranchPrompt={() => setBranchPromptState({ open: false, forceRegen: false })}
                onTriggerGenerate={handleRequestGenerateArticle}
                onConfirmBranchGenerate={handleConfirmBranchGenerate}
              />
            </>
          )}
        </main>

        <SettingsModal
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          store={store}
          onRequestConfirm={setConfirmOptions}
        />
        <InPlaceByokOverlay store={store} />
        <ConfirmDialog options={confirmOptions} onClose={() => setConfirmOptions(null)} />
        <ToastViewport toasts={store.state.toasts} onDismiss={store.dismissToast} />
      </div>

      {/* Dedicated Non-Overlapping Bottom Dock for the Guided Tour Director */}
      <GuidedDirectorOverlay
        store={store}
        active={directorActive}
        onDismiss={() => setDirectorActive(false)}
        onRestart={onHardReset}
        onBackToLanding={onBackToLanding}
      />
    </div>
  );
};

export const DemoApp: React.FC<DemoAppProps> = ({ onBackToLanding }) => {
  const [sessionKey, setSessionKey] = useState(0);

  const handleHardReset = () => {
    demoMockIpc.reset();
    setSessionKey((k) => k + 1);
  };

  return (
    <DemoWorkspaceInner
      key={sessionKey}
      onBackToLanding={onBackToLanding}
      onHardReset={handleHardReset}
    />
  );
};
