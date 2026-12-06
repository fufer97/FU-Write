import React from 'react';
import { Download, Feather, Moon, Play, Sun } from 'lucide-react';
import authorAvatar from '../assets/author-fufu.jpg';
import coverImage from '../assets/fuwrite-cover.png';
import { GITHUB_RELEASES_URL } from '../constants';
import { LandingBackdrop } from './LandingBackdrop';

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
      className="relative isolate flex min-h-screen flex-col overflow-x-hidden transition-colors"
      style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
    >
      <LandingBackdrop />

      {/* Quiet top bar: brand mark left, author credit + theme toggle right */}
      <header className="relative z-10 mx-auto flex h-14 w-full max-w-[1200px] shrink-0 items-center justify-between px-6 sm:px-10">
        <a
          href="#/"
          className="inline-flex items-center gap-2 text-[15px] font-medium tracking-tight"
          style={{ color: 'var(--text-primary)' }}
        >
          <Feather className="h-4 w-4" strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
          <span>FuWrite</span>
        </a>

        <div className="flex items-center gap-3">
          <div
            className="inline-flex items-center gap-2 rounded-full border py-1 pl-1 pr-2.5 text-xs font-medium"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-secondary)',
            }}
          >
            <img
              src={authorAvatar}
              alt="fufu 头像"
              className="h-5 w-5 rounded-full object-cover select-none"
              draggable={false}
            />
            <span>@fufu</span>
          </div>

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
        </div>
      </header>

      {/* Single-Screen Gallery Composition: fits 100% inside one MacBook viewport with zero clipping */}
      <main className="relative z-10 mx-auto flex w-full max-w-[1200px] flex-1 flex-col items-center justify-center px-6 pb-6 pt-3 sm:px-10 sm:pb-8 sm:pt-4">
        <div className="gallery-reveal mx-auto max-w-2xl shrink-0 text-center">
          <h1
            className="text-3xl font-medium tracking-[-0.025em] sm:text-[44px] sm:leading-[1.15]"
            style={{ color: 'var(--text-primary)' }}
          >
            灵感碎光，落笔成章
          </h1>

          <p
            className="mt-2.5 text-sm font-normal sm:text-[15px]"
            style={{ color: 'var(--text-secondary)' }}
          >
            将零散的灵感碎片，梳理构筑成完整文章
          </p>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <a
              href={GITHUB_RELEASES_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl px-5 text-sm font-medium transition-opacity hover:opacity-90 active:scale-[0.99]"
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
              className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl border px-5 text-sm font-medium transition-colors hover:opacity-85 active:scale-[0.99]"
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

        {/* Full-frame Retina FuWrite Screenshot — strictly bounded to viewport height so entire app is visible at once */}
        <div className="mt-6 flex w-full items-center justify-center sm:mt-7">
          <div
            className="gallery-reveal inline-flex max-h-[min(60vh,580px)] max-w-full overflow-hidden rounded-2xl border"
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
              className="block max-h-[min(60vh,580px)] w-auto max-w-full object-contain select-none"
              draggable={false}
            />
          </div>
        </div>
      </main>
    </div>
  );
};
