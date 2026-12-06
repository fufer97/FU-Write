import React, { useEffect, useRef, useState } from 'react';
import { Info, X } from 'lucide-react';
import { PREVIEW_ENTRY_TOAST } from './constants';
import { LandingPage } from './landing/LandingPage';
import { DemoApp } from './demo/DemoApp';

type RouteView = 'landing' | 'demo';

function readRouteFromHash(): RouteView {
  if (typeof window === 'undefined') return 'landing';
  return window.location.hash.toLowerCase().startsWith('#/demo') ? 'demo' : 'landing';
}

export const App: React.FC = () => {
  const [route, setRoute] = useState<RouteView>(readRouteFromHash);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [previewToast, setPreviewToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const onHashChange = () => {
      setRoute(readRouteFromHash());
      window.scrollTo({ top: 0, behavior: 'auto' });
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const showPreviewToast = () => {
    setPreviewToast(PREVIEW_ENTRY_TOAST);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setPreviewToast(null);
    }, 4500);
  };

  const navigate = (next: RouteView) => {
    const targetHash = next === 'demo' ? '#/demo' : '#/';
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    } else {
      setRoute(next);
    }
  };

  const handleOpenDemo = () => {
    if (typeof window === 'undefined' || window.innerWidth >= 768) {
      showPreviewToast();
    }
    navigate('demo');
  };

  return (
    <>
      {route === 'demo' ? (
        <DemoApp onBackToLanding={() => navigate('landing')} />
      ) : (
        <LandingPage
          theme={theme}
          onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
          onOpenDemo={handleOpenDemo}
        />
      )}

      {previewToast && (
        <div className="pointer-events-none fixed top-12 left-1/2 z-[60] w-full max-w-[calc(100vw-24px)] -translate-x-1/2 px-2 sm:w-auto">
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-auto anim-pop-in mx-auto flex w-fit max-w-full items-center gap-2 rounded-2xl border px-3.5 py-2 text-xs font-medium shadow-lg sm:rounded-full"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          >
            <Info className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
            <span className="leading-snug sm:whitespace-nowrap">{previewToast}</span>
            <button
              type="button"
              onClick={() => setPreviewToast(null)}
              aria-label="关闭提示"
              className="ml-1 shrink-0 cursor-pointer rounded-full p-0.5 transition-opacity hover:opacity-70"
              style={{ color: 'var(--text-muted)' }}
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        </div>
      )}
    </>
  );
};
