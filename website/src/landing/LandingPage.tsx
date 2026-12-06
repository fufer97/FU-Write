import React from 'react';
import { Download, Feather, Play } from 'lucide-react';
import authorAvatar from '../assets/author-fufu.jpg';
import cloudForeground from '../assets/cloud-foreground.png';
import coverImage from '../assets/fuwrite-cover.png';
import skyCloudsBg from '../assets/sky-clouds-bg.jpg';
import { GITHUB_RELEASES_URL } from '../constants';

interface LandingPageProps {
  onOpenDemo: () => void;
}

/**
 * Hand-torn organic vertical paper edge (desktop split) inspired by Aperture:
 * graceful sweeping C-bow from upper-right → mid-left → lower-right with fine
 * irregular cotton-fiber deckle jags and a soft cast shadow falling onto the sky.
 */
const TORN_VERTICAL_PATH =
  'M 0 0 L 118.3 0 L 116.6 6 L 109.0 15 L 109.6 22 L 106.3 29 L 99.9 35 L 98.6 44 ' +
  'L 99.4 50 L 93.9 62 L 96.3 72 L 94.7 78 L 92.6 86 L 86.8 97 L 89.3 106 L 78.8 117 ' +
  'L 73.5 129 L 71.9 140 L 69.7 146 L 67.8 153 L 54.9 165 L 56.1 175 L 50.3 186 L 44.5 193 ' +
  'L 48.6 202 L 48.7 209 L 45.2 216 L 48.2 229 L 46.2 240 L 48.2 251 L 53.2 261 L 53.1 268 ' +
  'L 52.7 276 L 49.6 285 L 49.3 297 L 51.0 306 L 46.5 312 L 49.8 318 L 43.7 330 L 47.3 339 ' +
  'L 41.0 350 L 41.9 363 L 40.2 376 L 41.2 384 L 45.3 394 L 46.3 406 L 41.3 418 L 41.3 426 ' +
  'L 41.9 433 L 35.7 440 L 38.6 448 L 34.0 460 L 29.6 472 L 28.8 485 L 29.7 491 L 29.8 498 ' +
  'L 31.6 508 L 29.2 519 L 33.6 531 L 42.0 537 L 46.4 547 L 46.2 555 L 51.7 562 L 55.0 572 ' +
  'L 52.4 581 L 57.1 589 L 58.6 595 L 55.6 608 L 62.9 619 L 58.5 629 L 63.9 638 L 58.6 645 ' +
  'L 65.9 658 L 62.2 666 L 71.5 679 L 68.5 687 L 77.0 699 L 77.3 708 L 81.8 720 L 79.0 731 ' +
  'L 77.4 744 L 77.2 753 L 81.2 759 L 81.4 768 L 77.7 774 L 79.4 780 L 84.9 786 L 83.6 793 ' +
  'L 87.5 803 L 90.0 812 L 94.3 825 L 106.6 838 L 107.2 847 L 117.4 859 L 126.0 871 ' +
  'L 131.1 877 L 130.3 884 L 138.6 894 L 141.0 900 L 0 900 Z';

const TORN_VERTICAL_FIBER =
  'M 0 0 L 122.5 0 L 120.8 6 L 113.2 15 L 113.8 22 L 110.5 29 L 104.1 35 L 102.8 44 ' +
  'L 103.6 50 L 98.1 62 L 100.5 72 L 98.9 78 L 96.8 86 L 91.0 97 L 93.5 106 L 83.0 117 ' +
  'L 77.7 129 L 76.1 140 L 73.9 146 L 72.0 153 L 59.1 165 L 60.3 175 L 54.5 186 L 48.7 193 ' +
  'L 52.8 202 L 52.9 209 L 49.4 216 L 52.4 229 L 50.4 240 L 52.4 251 L 57.4 261 L 57.3 268 ' +
  'L 56.9 276 L 53.8 285 L 53.5 297 L 55.2 306 L 50.7 312 L 54.0 318 L 47.9 330 L 51.5 339 ' +
  'L 45.2 350 L 46.1 363 L 44.4 376 L 45.4 384 L 49.5 394 L 50.5 406 L 45.5 418 L 45.5 426 ' +
  'L 46.1 433 L 39.9 440 L 42.8 448 L 38.2 460 L 33.8 472 L 33.0 485 L 33.9 491 L 34.0 498 ' +
  'L 35.8 508 L 33.4 519 L 37.8 531 L 46.2 537 L 50.6 547 L 50.4 555 L 55.9 562 L 59.2 572 ' +
  'L 56.6 581 L 61.3 589 L 62.8 595 L 59.8 608 L 67.1 619 L 62.7 629 L 68.1 638 L 62.8 645 ' +
  'L 70.1 658 L 66.4 666 L 75.7 679 L 72.7 687 L 81.2 699 L 81.5 708 L 86.0 720 L 83.2 731 ' +
  'L 81.6 744 L 81.4 753 L 85.4 759 L 85.6 768 L 81.9 774 L 83.6 780 L 89.1 786 L 87.8 793 ' +
  'L 91.7 803 L 94.2 812 L 98.5 825 L 110.8 838 L 111.4 847 L 121.6 859 L 130.2 871 ' +
  'L 135.3 877 L 134.5 884 L 142.8 894 L 145.2 900 L 0 900 Z';

/**
 * Hand-torn organic horizontal paper edge (mobile split) with deckled cotton fiber rim.
 */
const TORN_HORIZONTAL_PATH =
  'M 0 0 L 800 0 L 800 11.2 L 787 8.0 L 776 13.2 L 767 10.5 L 751 17.2 L 740 12.7 ' +
  'L 724 13.7 L 712 15.3 L 697 17.9 L 686 21.1 L 672 19.9 L 659 20.0 L 643 24.8 L 627 22.6 ' +
  'L 616 20.5 L 607 24.7 L 591 24.4 L 575 18.2 L 564 22.4 L 555 17.7 L 540 22.6 L 524 23.8 ' +
  'L 512 20.7 L 496 25.3 L 483 26.1 L 475 26.2 L 461 27.1 L 445 25.6 L 430 28.3 L 420 31.8 ' +
  'L 406 28.0 L 398 28.9 L 390 34.1 L 376 30.5 L 360 36.0 L 345 30.0 L 330 34.6 L 321 29.5 ' +
  'L 305 28.0 L 290 32.3 L 276 28.9 L 268 29.8 L 258 28.8 L 250 28.0 L 239 23.3 L 224 23.0 ' +
  'L 210 28.8 L 201 28.3 L 191 24.2 L 180 28.3 L 171 24.6 L 161 24.2 L 150 29.3 L 136 32.1 ' +
  'L 122 29.5 L 110 30.7 L 101 30.0 L 87 28.8 L 75 28.5 L 64 26.2 L 49 25.5 L 41 29.3 ' +
  'L 33 24.1 L 24 26.0 L 15 26.7 L 5 20.9 L 0 22.0 Z';

const TORN_HORIZONTAL_FIBER =
  'M 0 0 L 800 0 L 800 14.8 L 787 11.6 L 776 16.8 L 767 14.1 L 751 20.8 L 740 16.3 ' +
  'L 724 17.3 L 712 18.9 L 697 21.5 L 686 24.7 L 672 23.5 L 659 23.6 L 643 28.4 L 627 26.2 ' +
  'L 616 24.1 L 607 28.3 L 591 28.0 L 575 21.8 L 564 26.0 L 555 21.3 L 540 26.2 L 524 27.4 ' +
  'L 512 24.3 L 496 28.9 L 483 29.7 L 475 29.8 L 461 30.7 L 445 29.2 L 430 31.9 L 420 35.4 ' +
  'L 406 31.6 L 398 32.5 L 390 37.7 L 376 34.1 L 360 39.6 L 345 33.6 L 330 38.2 L 321 33.1 ' +
  'L 305 31.6 L 290 35.9 L 276 32.5 L 268 33.4 L 258 32.4 L 250 31.6 L 239 26.9 L 224 26.6 ' +
  'L 210 32.4 L 201 31.9 L 191 27.8 L 180 31.9 L 171 28.2 L 161 27.8 L 150 32.9 L 136 35.7 ' +
  'L 122 33.1 L 110 34.3 L 101 33.6 L 87 32.4 L 75 32.1 L 64 29.8 L 49 29.1 L 41 32.9 ' +
  'L 33 27.7 L 24 29.6 L 15 30.3 L 5 24.5 L 0 25.6 Z';

/**
 * Editorial daytime split hero inspired by Aperture:
 * - Left: fine matte cool-white art paper with organic torn deckled edge & cast shadow
 * - Right: sunlit cobalt-azure sky & volumetric cumulus clouds with slow gentle drift
 * - Center-right: crisp uncropped FuWrite app window straddling the torn-paper edge,
 *   gently kissed along its lower/bottom-right rim by drifting foreground white clouds
 * - Fixed bright daytime palette (theme switching lives inside the app preview only)
 */
export const LandingPage: React.FC<LandingPageProps> = ({ onOpenDemo }) => {
  return (
    <div
      className="relative isolate flex min-h-screen w-full flex-col overflow-hidden bg-[#f7f8fa] text-[#111827]"
      style={{
        fontFamily:
          '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "PingFang SC", "Hiragino Sans GB", sans-serif',
      }}
    >
      {/* Desktop full-bleed right sunlit sky & drifting volumetric cumulus layer */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 z-0 hidden w-[76%] overflow-hidden lg:block"
      >
        <img
          src={skyCloudsBg}
          alt=""
          className="landing-sky-drift h-full w-full object-cover object-right select-none"
          draggable={false}
        />
        {/* Subtle luminous atmospheric veil near top-right so header pill stays effortless */}
        <div
          className="absolute inset-x-0 top-0 h-28"
          style={{
            background:
              'linear-gradient(180deg, rgba(12, 74, 178, 0.14) 0%, rgba(12, 74, 178, 0) 100%)',
          }}
        />
      </div>

      {/* Desktop left matte art paper sheet + organic Aperture-curve hand-torn vertical edge
          Layered above the screenshot (z-30 > right section z-20) so the hand-torn deckle edge
          gently overlaps the left slice of the FuWrite window and casts a tactile shadow onto it */}
      <div
        aria-hidden="true"
        className="landing-paper-surface pointer-events-none absolute inset-y-0 left-0 z-30 hidden w-[33%] xl:w-[31%] lg:block"
      >
        <svg
          className="absolute inset-y-0 left-[calc(100%-2px)] h-full w-[136px] overflow-visible"
          viewBox="0 0 152 900"
          preserveAspectRatio="none"
        >
          <defs>
            <filter id="torn-paper-shadow" x="2%" y="-2%" width="135%" height="104%">
              <feDropShadow
                dx="6"
                dy="0"
                stdDeviation="5.5"
                floodColor="#0c2654"
                floodOpacity="0.24"
              />
            </filter>
          </defs>
          {/* Outer fibrous deckle rim */}
          <path d={TORN_VERTICAL_FIBER} fill="#e5e9f0" filter="url(#torn-paper-shadow)" />
          {/* Main matte cool-white paper surface */}
          <path d={TORN_VERTICAL_PATH} fill="#f7f8fa" />
        </svg>
      </div>

      {/* Quiet Top Bar: brand left on matte paper, @fufu frosted pill right over sky */}
      <header className="relative z-40 mx-auto flex h-16 w-full max-w-[1440px] shrink-0 items-center justify-between px-6 sm:px-10 lg:pl-14 lg:pr-12 xl:pl-16 xl:pr-12">
        <a
          href="#/"
          className="inline-flex items-center gap-2 text-[15px] font-semibold tracking-[-0.015em] text-[#111827]"
        >
          <Feather className="h-4 w-4 text-[#0f766e]" strokeWidth={1.75} />
          <span>FuWrite</span>
        </a>

        <div className="inline-flex items-center gap-2 rounded-full border border-white/70 bg-white/84 py-1 pl-1 pr-3 text-xs font-medium text-[#1e293b] shadow-[0_4px_16px_rgba(12,38,86,0.10)] backdrop-blur-md">
          <img
            src={authorAvatar}
            alt="fufu 头像"
            className="h-5 w-5 rounded-full object-cover select-none"
            draggable={false}
          />
          <span>@fufu</span>
        </div>
      </header>

      {/* Main Hero Composition (no z-index on main so left copy z-40 sits above torn paper z-30, while right showcase z-20 tucks behind it) */}
      <main className="relative mx-auto flex w-full max-w-[1440px] flex-1 flex-col justify-center lg:flex-row lg:items-center lg:pb-10 lg:pl-14 lg:pr-12 lg:pt-2 xl:pl-16 xl:pr-12">
        {/* Left Column: Apple SF Pro Display / PingFang SC Typography + 2 Pill Actions */}
        <section className="landing-paper-surface relative z-40 px-6 pb-10 pt-6 sm:px-10 lg:w-[31%] lg:shrink-0 lg:bg-none lg:px-0 lg:pb-8 lg:pr-6 lg:pt-0 xl:w-[29%]">
          <div className="gallery-reveal max-w-[360px]">
            <h1 className="text-[36px] font-semibold leading-[1.15] tracking-[-0.035em] text-[#0f172a] sm:text-[44px] xl:text-[52px]">
              灵感碎光，
              <br />
              落笔成章
            </h1>

            <p className="mt-4 text-[15px] font-normal leading-[1.65] text-[#475569] sm:text-[16px]">
              将零散的灵感碎片，梳理构筑成完整文章
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <a
                href={GITHUB_RELEASES_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-full bg-[#111827] px-6 text-[14px] font-medium text-white shadow-[0_6px_18px_rgba(15,23,42,0.16)] transition-[background-color,transform] duration-150 hover:bg-[#1f2937] active:scale-[0.985]"
              >
                <Download className="h-4 w-4" strokeWidth={1.7} />
                下载 Mac 版
              </a>

              <button
                type="button"
                onClick={onOpenDemo}
                className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-full border border-slate-900/18 bg-white/95 px-6 text-[14px] font-medium text-[#111827] transition-[background-color,border-color,transform] duration-150 hover:border-slate-900/32 hover:bg-white active:scale-[0.985]"
              >
                <Play className="h-3.5 w-3.5 text-[#0f766e]" strokeWidth={1.9} />
                网页预览
              </button>
            </div>
          </div>
        </section>

        {/* Right Showcase Stage: Full Uncropped FuWrite Window tucked slightly behind Torn Edge + Foreground Clouds */}
        <section className="relative z-20 flex-1 lg:pl-2">
          {/* Mobile horizontal organic hand-torn paper + sky backdrop */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden lg:hidden"
          >
            <img
              src={skyCloudsBg}
              alt=""
              className="h-full w-full object-cover object-center select-none"
              draggable={false}
            />
            <svg
              className="absolute inset-x-0 -top-px h-11 w-full overflow-visible"
              viewBox="0 0 800 50"
              preserveAspectRatio="none"
            >
              <defs>
                <filter id="torn-paper-shadow-h" x="-2%" y="4%" width="104%" height="145%">
                  <feDropShadow
                    dx="0"
                    dy="3.5"
                    stdDeviation="3.5"
                    floodColor="#0c2654"
                    floodOpacity="0.22"
                  />
                </filter>
              </defs>
              <path
                d={TORN_HORIZONTAL_FIBER}
                fill="#e5e9f0"
                filter="url(#torn-paper-shadow-h)"
              />
              <path d={TORN_HORIZONTAL_PATH} fill="#f7f8fa" />
            </svg>
          </div>

          <div className="relative z-20 px-5 pb-14 pt-12 sm:px-10 lg:px-0 lg:py-0">
            {/* Stage wrapper so foreground cloud puffs stay anchored to the window's bottom-right rim at every viewport height */}
            <div className="relative mx-auto w-full max-w-[936px] lg:ml-auto lg:mr-0">
              {/* Crisp Full-Frame FuWrite macOS App Window — 100% opaque & uncropped, gently bridging the torn seam */}
              <div
                className="relative z-20 w-full overflow-hidden rounded-2xl border border-white/85 bg-white"
                style={{
                  boxShadow:
                    '0 28px 72px rgba(10, 38, 86, 0.24), 0 8px 22px rgba(10, 38, 86, 0.10)',
                }}
              >
                <img
                  src={coverImage}
                  alt="FuWrite macOS 应用界面预览"
                  className="block h-auto w-full object-contain select-none"
                  draggable={false}
                />
              </div>

              {/* Window-anchored drifting sunlit foreground cloud puff kissing the bottom / bottom-right corner */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-10 -right-7 z-30 w-[68%] select-none sm:-bottom-12 sm:-right-10 lg:-bottom-16 lg:-right-14 lg:w-[64%]"
              >
                <img
                  src={cloudForeground}
                  alt=""
                  className="landing-fg-cloud-drift landing-fg-cloud-mask block h-auto w-full object-contain select-none"
                  style={{ opacity: 0.94 }}
                  draggable={false}
                />
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Subtle ambient bottom-right cloud cushion anchoring taller desktop viewports */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 right-0 z-10 hidden w-[68%] overflow-hidden lg:block"
        style={{ height: '18%' }}
      >
        <img
          src={cloudForeground}
          alt=""
          className="landing-fg-cloud-drift absolute -bottom-6 -right-10 h-[140%] w-[108%] max-w-none object-cover object-bottom select-none"
          style={{
            opacity: 0.65,
            WebkitMaskImage:
              'linear-gradient(90deg, transparent 0%, rgba(0,0,0,0.5) 26%, #000 68%)',
            maskImage:
              'linear-gradient(90deg, transparent 0%, rgba(0,0,0,0.5) 26%, #000 68%)',
          }}
          draggable={false}
        />
      </div>
    </div>
  );
};
