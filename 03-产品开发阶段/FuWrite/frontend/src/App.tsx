import React, { useCallback, useEffect, useRef, useState } from 'react';
import { INBOX_TOPIC_ID, useFuWriteStore } from './store/useFuWriteStore';
import { ArticleWorkbench } from './components/ArticleWorkbench';
import { ConfirmDialog, type ConfirmOptions } from './components/ConfirmDialog';
import { InboxCanvas } from './components/InboxCanvas';
import { InPlaceByokOverlay } from './components/InPlaceByokOverlay';
import { LogicCanvas } from './components/LogicCanvas';
import {
  ONBOARDING_CARD_1,
  ONBOARDING_TOPIC_TITLE,
  OnboardingGuide,
} from './components/OnboardingGuide';
import { SettingsModal } from './components/SettingsModal';
import { ToastViewport } from './components/ToastViewport';
import { WorkspaceSidebar } from './components/WorkspaceSidebar';

export const App: React.FC = () => {
  const store = useFuWriteStore();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirmOptions, setConfirmOptions] = useState<ConfirmOptions | null>(null);
  const [hoveredDropTopicId, setHoveredDropTopicId] = useState<string | null>(null);
  const [onboardingActive, setOnboardingActive] = useState(false);
  const [onboardingTopicId, setOnboardingTopicId] = useState<string | null>(null);
  const [branchPromptState, setBranchPromptState] = useState<{ open: boolean; forceRegen: boolean }>({
    open: false,
    forceRegen: false,
  });

  const onboardingAutoCheckedRef = useRef(false);
  const storeRef = useRef(store);
  storeRef.current = store;

  // Prepare the onboarding canvas「现代 Agent 与 Harness 工程」with 1 pre-seeded card and launch guide
  const startOnboardingSession = useCallback(async (forceFreshTopic: boolean) => {
    const s = storeRef.current;
    let targetTopic = !forceFreshTopic
      ? s.state.topics.find(
          (t) => !t.is_inbox && t.status === 'ACTIVE' && t.title === ONBOARDING_TOPIC_TITLE
        )
      : undefined;

    if (!targetTopic) {
      const created = await s.createTopic(ONBOARDING_TOPIC_TITLE);
      if (!created) return;
      targetTopic = created;
    }

    const existingCaps = s.state.capsules.filter(
      (c) => c.topic_id === targetTopic!.topic_id && c.status === 'ACTIVE' && !c.is_folded_origin
    );
    if (existingCaps.length === 0) {
      await s.createCapsule({
        topic_id: targetTopic.topic_id,
        raw_content: ONBOARDING_CARD_1.raw_content,
        tag_names: ONBOARDING_CARD_1.tag_names,
        source_type: 'CANVAS',
        pos_x: ONBOARDING_CARD_1.pos_x,
        pos_y: ONBOARDING_CARD_1.pos_y,
      });
    }

    s.selectTopic(targetTopic.topic_id);
    setOnboardingTopicId(targetTopic.topic_id);
    setOnboardingActive(true);
  }, []);

  // Auto-launch onboarding once on fresh Mac install when onboarding_completed is false
  useEffect(() => {
    if (!store.state.loaded || onboardingAutoCheckedRef.current) return;
    onboardingAutoCheckedRef.current = true;
    if (!store.state.appPref.onboarding_completed) {
      void startOnboardingSession(false);
    }
  }, [store.state.loaded, store.state.appPref.onboarding_completed, startOnboardingSession]);

  const handleDismissOnboarding = useCallback(() => {
    setOnboardingActive(false);
    if (!storeRef.current.state.appPref.onboarding_completed) {
      void storeRef.current.updatePref({ onboarding_completed: true });
    }
  }, []);

  // Global ⌘Z undo listener (defers to native text undo when focused inside INPUT/TEXTAREA)
  // + DEV-only hidden shortcut ⌘⇧⌥K to preview InPlaceByokOverlay (F001 plan)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') {
        const tag = (document.activeElement?.tagName ?? '').toUpperCase();
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        e.preventDefault();
        void store.undoLast();
      }
      if (
        import.meta.env.DEV &&
        (e.metaKey || e.ctrlKey) &&
        e.shiftKey &&
        e.altKey &&
        e.key.toLowerCase() === 'k'
      ) {
        e.preventDefault();
        store.openByokOverlay();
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

    // During Step 7 onboarding, auto-confirm AI links so clicking「生成文章」directly displays the article
    if (unconfirmed.length > 0 && !onboardingActive) {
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
      className="flex h-full w-full overflow-hidden"
      style={{ backgroundColor: 'var(--bg-window)', color: 'var(--text-primary)' }}
    >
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
        onReplayOnboarding={() => void startOnboardingSession(true)}
      />
      <InPlaceByokOverlay store={store} />
      <ConfirmDialog options={confirmOptions} onClose={() => setConfirmOptions(null)} />
      <ToastViewport toasts={store.state.toasts} onDismiss={store.dismissToast} />
      <OnboardingGuide
        store={store}
        topicId={onboardingTopicId}
        active={onboardingActive}
        onDismiss={handleDismissOnboarding}
      />
    </div>
  );
};
