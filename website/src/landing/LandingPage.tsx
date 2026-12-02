import React from 'react';
import { Download, Feather, Moon, Play, Sun } from 'lucide-react';
import coverImage from '../assets/fuwrite-cover.jpg';
import { GITHUB_RELEASES_URL } from '../demo/GuidedDirectorOverlay';

interface LandingPageProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenDemo: () => void;
}

/**
 * Single-screen modern cool-white gallery landing page.
 * Quiet header, centered headline & subtitle, 2 actions, real FuWrite desktop screenshot.
 */
export const LandingPage: React.FC<LandingPageProps> = ({
  theme,
  onToggleTheme,
  onOpenDemo,
}) => {
  return (
    <div
      className="flex min-h-screen flex-col transition-colors"
      style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
    >
      {/* Quiet top bar: brand mark left, theme toggle right */}
      <header className="mx-auto flex h-16 w-full max-w-[1200px] items-center justify-between px-6 sm:px-10">
        <a
          href="#/"
          className="inline-flex items-center gap-2 text-[15px] font-medium tracking-tight"
          style={{ color: 'var(--text-primary)' }}
        >
          <Feather className="h-4 w-4" strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
          <span>FuWrite</span>
        </a>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label="切换浅暗外观"
          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg transition-colors hover:opacity-75"
          style={{ color: 'var(--text-secondary)' }}
        >
          {theme === 'light' ? (
            <Moon className="h-4 w-4" strokeWidth={1.5} />
          ) : (
            <Sun className="h-4 w-4" strokeWidth={1.5} />
          )}
        </button>
      </header>

      {/* Single-Screen Gallery Composition */}
      <main className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col justify-center px-6 pb-10 pt-6 sm:px-10 sm:pb-12 sm:pt-8">
        <div className="gallery-reveal mx-auto max-w-2xl text-center">
          <h1
            className="text-4xl font-medium tracking-[-0.025em] sm:text-[52px] sm:leading-[1.15]"
            style={{ color: 'var(--text-primary)' }}
          >
            灵感碎光，落笔成章
          </h1>

          <p
            className="mt-4 text-[15px] font-normal sm:text-base"
            style={{ color: 'var(--text-secondary)' }}
          >
            将零散的灵感碎片，梳理构筑成完整文章
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <a
              href={GITHUB_RELEASES_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl px-5 text-sm font-medium transition-opacity hover:opacity-90 active:scale-[0.99]"
              style={{
                backgroundColor: 'var(--human-pill-bg)',
                color: 'var(--human-pill-text)',
              }}
            >
              <Download className="h-4 w-4" strokeWidth={1.6} />
              下载 Mac 版
            </a>

            <button
              type="button"
              onClick={onOpenDemo}
              className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border px-5 text-sm font-medium transition-colors hover:opacity-85 active:scale-[0.99]"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              <Play className="h-4 w-4" strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
              网页预览
            </button>
          </div>
        </div>

        {/* Real FuWrite Desktop Screenshot — framed cleanly with no duplicate chrome */}
        <div className="mt-10 sm:mt-12">
          <div
            className="gallery-reveal mx-auto w-full max-w-[1060px] overflow-hidden rounded-2xl border"
            style={{
              animationDelay: '60ms',
              backgroundColor: 'var(--bg-window)',
              borderColor: 'var(--border-hairline)',
              boxShadow: 'var(--shadow-float)',
            }}
          >
            <img
              src={coverImage}
              alt="FuWrite macOS 应用界面预览"
              className="block h-auto w-full select-none"
              draggable={false}
            />
          </div>
        </div>
      </main>
    </div>
  );
};
