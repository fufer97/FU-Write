import React, { useEffect, useState } from 'react';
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

  const navigate = (next: RouteView) => {
    const targetHash = next === 'demo' ? '#/demo' : '#/';
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    } else {
      setRoute(next);
    }
  };

  if (route === 'demo') {
    return <DemoApp onBackToLanding={() => navigate('landing')} />;
  }

  return (
    <LandingPage
      theme={theme}
      onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
      onOpenDemo={() => navigate('demo')}
    />
  );
};
