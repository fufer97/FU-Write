import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Copy, Download, Monitor, RotateCcw } from 'lucide-react';
import { setIpcInvokerForTest } from '@fuwrite/lib/ipc';
import { INBOX_TOPIC_ID, useFuWriteStore } from '@fuwrite/store/useFuWriteStore';
import { ArticleWorkbench } from '@fuwrite/components/ArticleWorkbench';
import { ConfirmDialog, type ConfirmOptions } from '@fuwrite/components/ConfirmDialog';
import { InboxCanvas } from '@fuwrite/components/InboxCanvas';
import { InPlaceByokOverlay } from '@fuwrite/components/InPlaceByokOverlay';
import { LogicCanvas } from '@fuwrite/components/LogicCanvas';
import { OnboardingGuide } from '@fuwrite/components/OnboardingGuide';
import { SettingsModal } from '@fuwrite/components/SettingsModal';
import { ToastViewport } from '@fuwrite/components/ToastViewport';
import { WorkspaceSidebar } from '@fuwrite/components/WorkspaceSidebar';
import { GITHUB_RELEASES_URL } from '../constants';
import { DEMO_MAIN_TOPIC_ID } from './bookSeed';
import { demoMockIpc } from './mockIpcEngine';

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
  const initialTopicSelectedRef = useRef(false);

  // Step 1: Land directly on the first canvas「现代 Agent 与 Harness 工程」once loaded
  useEffect(() => {
    if (store.state.loaded && !initialTopicSelectedRef.current) {
      initialTopicSelectedRef.current = true;
      store.selectTopic(DEMO_MAIN_TOPIC_ID);
    }
  }, [store.state.loaded, store]);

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
    const existingDoc = store.state.articleDocs.find((d) => d.topic_id === activeTopic.topic_id);
    const tier = existingDoc?.active_style ?? 'LIGHT_SMOOTH';

    // During Step 7 onboarding, clicking 「生成文章」 smoothly confirms & displays the article directly
    if (unconfirmed.length > 0 && !directorActive) {
      setBranchPromptState({ open: true, forceRegen });
      return;
    }
    void store.generateArticle(activeTopic.topic_id, tier, unconfirmed.length > 0, forceRegen);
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
      className="demo-motion-stage flex h-screen w-screen flex-col overflow-hidden"
      style={{ backgroundColor: 'var(--bg-window)', color: 'var(--text-primary)' }}
    >
      {/* Ultra-clean top bar */}
      <header
        className="flex h-10 shrink-0 items-center justify-between border-b px-3.5 text-xs"
        style={{
          backgroundColor: 'var(--bg-sidebar)',
          borderColor: 'var(--border-hairline)',
          color: 'var(--text-secondary)',
        }}
      >
        <button
          type="button"
          onClick={onBackToLanding}
          className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 font-medium transition-opacity hover:opacity-75"
          style={{ color: 'var(--text-primary)' }}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          返回
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onHardReset}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 font-medium transition-opacity hover:opacity-75"
            style={{ color: 'var(--text-secondary)' }}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            重播指引
          </button>
          <a
            href={GITHUB_RELEASES_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 font-medium transition-opacity hover:opacity-90"
            style={{ backgroundColor: 'var(--human-pill-bg)', color: 'var(--human-pill-text)' }}
          >
            <Download className="h-3.5 w-3.5" />
            下载 Mac 版
          </a>
        </div>
      </header>

      {/* Authentic FuWrite Desktop Shell */}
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
          onReplayOnboarding={onHardReset}
        />
        <InPlaceByokOverlay store={store} />
        <ConfirmDialog options={confirmOptions} onClose={() => setConfirmOptions(null)} />
        <ToastViewport toasts={store.state.toasts} onDismiss={store.dismissToast} />
      </div>

      {/* Shared 7-step semi-transparent spotlight onboarding overlay (Web Demo motion choreography enabled) */}
      <OnboardingGuide
        store={store}
        topicId={DEMO_MAIN_TOPIC_ID}
        active={directorActive}
        demoMotion
        onDismiss={() => setDirectorActive(false)}
      />
    </div>
  );
};

const MOBILE_BREAKPOINT_PX = 768;

const MobileDesktopNotice: React.FC<{ onBackToLanding: () => void }> = ({ onBackToLanding }) => {
  const [copied, setCopied] = useState(false);

  const handleCopyUrl = async () => {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const input = document.createElement('input');
      input.value = url;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2200);
  };

  return (
    <div
      className="flex min-h-screen w-full flex-col"
      style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
    >
      <header
        className="flex h-12 shrink-0 items-center justify-between border-b px-4 text-xs"
        style={{
          backgroundColor: 'var(--bg-sidebar)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        <button
          type="button"
          onClick={onBackToLanding}
          className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 font-medium transition-opacity hover:opacity-75"
          style={{ color: 'var(--text-primary)' }}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          返回
        </button>
      </header>

      <main className="flex flex-1 items-center justify-center px-6 py-10">
        <div
          className="w-full max-w-sm rounded-2xl border p-6 text-center"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
            boxShadow: 'var(--shadow-card)',
          }}
        >
          <div
            className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
          >
            <Monitor className="h-5 w-5" strokeWidth={1.6} />
          </div>

          <h1
            className="mt-4 text-base font-medium tracking-tight"
            style={{ color: 'var(--text-primary)' }}
          >
            请在电脑浏览器打开预览
          </h1>

          <p
            className="mt-2 text-xs leading-relaxed"
            style={{ color: 'var(--text-secondary)' }}
          >
            FuWrite 为 macOS 桌面应用，画布拖拽与连线交互需要在电脑端体验。
          </p>

          <div className="mt-5 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => void handleCopyUrl()}
              className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl text-sm font-medium transition-opacity hover:opacity-90"
              style={{
                backgroundColor: 'var(--human-pill-bg)',
                color: 'var(--human-pill-text)',
              }}
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? '已复制链接' : '复制链接去电脑打开'}
            </button>

            <button
              type="button"
              onClick={onBackToLanding}
              className="inline-flex h-10 w-full cursor-pointer items-center justify-center rounded-xl border text-sm font-medium transition-opacity hover:opacity-80"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              返回介绍页
            </button>
          </div>
        </div>
      </main>
    </div>
  );
};

export const DemoApp: React.FC<DemoAppProps> = ({ onBackToLanding }) => {
  const [isMobileViewport, setIsMobileViewport] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < MOBILE_BREAKPOINT_PX
  );

  // 【演示场景初始化】Every time entering Web Preview, synchronously reset mock DB
  // to the fixed initial onboarding state (topic「现代 Agent 与 Harness 工程」with 1 card).
  const [sessionKey, setSessionKey] = useState(() => {
    demoMockIpc.reset();
    return 1;
  });

  useEffect(() => {
    const onResize = () => {
      setIsMobileViewport(window.innerWidth < MOBILE_BREAKPOINT_PX);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  if (isMobileViewport) {
    return <MobileDesktopNotice onBackToLanding={onBackToLanding} />;
  }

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
