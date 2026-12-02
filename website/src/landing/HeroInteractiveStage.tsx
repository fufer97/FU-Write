import React, { useState } from 'react';

interface HeroInteractiveStageProps {
  onOpenDemo: () => void;
}

/**
 * Ultra-clean, sculptural FuWrite window slice.
 * Zero toolbars, zero tags, zero counters, zero footnotes —
 * communicates the entire product visually through 3 quiet cards -> 2 curves -> 1 dual-voice paragraph.
 * Clicking the canvas subtly toggles AI dashed suggestions <-> confirmed solid lines.
 */
export const HeroInteractiveStage: React.FC<HeroInteractiveStageProps> = () => {
  const [confirmed, setConfirmed] = useState(true);

  return (
    <div
      className="gallery-reveal mx-auto w-full max-w-[1040px] overflow-hidden rounded-2xl border"
      style={{
        animationDelay: '60ms',
        backgroundColor: 'var(--bg-window)',
        borderColor: 'var(--border-hairline)',
        boxShadow: 'var(--shadow-float)',
      }}
    >
      {/* Minimal macOS traffic lights bar — completely quiet */}
      <div
        className="flex h-10 items-center justify-between border-b px-4"
        style={{
          backgroundColor: 'var(--bg-sidebar)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        <div className="flex items-center gap-2" aria-hidden="true">
          <span
            className="h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: 'var(--border-strong)' }}
          />
          <span
            className="h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: 'var(--border-strong)' }}
          />
          <span
            className="h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: 'var(--border-strong)' }}
          />
        </div>

        {/* Quiet 2-state toggle: dashed AI suggestions vs confirmed solid voice */}
        <button
          type="button"
          onClick={() => setConfirmed((v) => !v)}
          aria-pressed={confirmed}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-xs transition-colors"
          style={{ color: 'var(--text-muted)' }}
        >
          <span
            className="h-1.5 w-1.5 rounded-full transition-colors"
            style={{ backgroundColor: confirmed ? 'var(--accent)' : 'var(--ai-color)' }}
          />
          <span>{confirmed ? '已确认实线' : 'AI 建议虚线'}</span>
        </button>
      </div>

      {/* Pure 2-pane product slice: Left dot-grid logic cards -> Right dual-voice prose */}
      <div className="grid grid-cols-1 md:grid-cols-12">
        {/* Left Pane: 3 Minimal Capsules + 2 Clean Curved Connectors */}
        <div
          onClick={() => setConfirmed((v) => !v)}
          className="gallery-dot-grid relative cursor-pointer p-6 sm:p-8 md:col-span-7"
          title="点击切换 AI 建议虚线与已确认实线"
        >
          <div className="mx-auto max-w-[540px]">
            {/* Row 1: Card 1 -> Connector 1 -> Card 2 */}
            <div className="grid grid-cols-1 items-center gap-3 sm:grid-cols-[1fr_76px_1fr] sm:gap-0">
              <div
                className="rounded-xl border p-4 text-[13px] leading-6 transition-colors"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: confirmed ? 'var(--human-hl-border)' : 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                落地到真实系统，模型之外的工程护栏才是分水岭。
              </div>

              <div className="relative flex items-center justify-center py-1 sm:py-0">
                <svg
                  aria-hidden="true"
                  className="hidden h-5 w-full sm:block"
                  viewBox="0 0 76 20"
                  fill="none"
                >
                  <path
                    d="M 2 10 L 74 10"
                    stroke={confirmed ? 'var(--human-solid)' : 'var(--ai-color)'}
                    strokeWidth={confirmed ? 1.75 : 1.5}
                    strokeDasharray={confirmed ? undefined : '4 4'}
                  />
                </svg>
                <span
                  className="inline-flex whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors sm:absolute"
                  style={{
                    backgroundColor: confirmed ? 'var(--human-pill-bg)' : 'var(--ai-pill-bg)',
                    color: confirmed ? 'var(--human-pill-text)' : 'var(--ai-color)',
                    borderColor: confirmed ? 'var(--human-pill-bg)' : 'var(--ai-pill-border)',
                  }}
                >
                  举个例子
                </span>
              </div>

              <div
                className="rounded-xl border p-4 text-[13px] leading-6 transition-colors"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: confirmed ? 'var(--human-hl-border)' : 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                客服说“已退款”不算数，调出支付回执才算数。
              </div>
            </div>

            {/* Clean vertical gap with second connector */}
            <div className="relative my-2 flex h-11 items-center justify-center">
              <svg
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 hidden h-full w-full sm:block"
                viewBox="0 0 540 44"
                fill="none"
                preserveAspectRatio="none"
              >
                <path
                  d="M 410 2 C 410 24, 150 20, 150 42"
                  stroke={confirmed ? 'var(--human-solid)' : 'var(--ai-color)'}
                  strokeWidth={confirmed ? 1.75 : 1.5}
                  strokeDasharray={confirmed ? undefined : '5 4'}
                />
              </svg>
              <span
                className="relative z-10 inline-flex whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors"
                style={{
                  backgroundColor: confirmed ? 'var(--human-pill-bg)' : 'var(--ai-pill-bg)',
                  color: confirmed ? 'var(--human-pill-text)' : 'var(--ai-color)',
                  borderColor: confirmed ? 'var(--human-pill-bg)' : 'var(--ai-pill-border)',
                }}
              >
                但是
              </span>
            </div>

            {/* Row 2: Card 3 */}
            <div className="sm:max-w-[300px]">
              <div
                className="rounded-xl border p-4 text-[13px] leading-6 transition-colors"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: confirmed ? 'var(--human-hl-border)' : 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                把决定权留给人，AI 只适合做副驾驶，而不是替你思考。
              </div>
            </div>
          </div>
        </div>

        {/* Right Pane: Quiet Dual-Voice Prose — No counters, no legends, pure typography */}
        <div
          className="flex flex-col justify-center border-t p-6 sm:p-8 md:col-span-5 md:border-l md:border-t-0"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
          }}
        >
          <div className="space-y-4 text-[14px] leading-8" style={{ color: 'var(--text-primary)' }}>
            <p>
              <span
                className="rounded px-1 py-0.5"
                style={{
                  backgroundColor: 'var(--human-hl-bg)',
                  borderBottom: '1px solid var(--human-hl-border)',
                }}
              >
                落地到真实系统，模型之外的工程护栏才是分水岭。
              </span>
              <span
                className="rounded px-1 py-0.5"
                style={{
                  backgroundColor: 'var(--ai-hl-bg)',
                  color: 'var(--ai-color)',
                }}
              >
                看个具体的场景：
              </span>
              <span
                className="rounded px-1 py-0.5"
                style={{
                  backgroundColor: 'var(--human-hl-bg)',
                  borderBottom: '1px solid var(--human-hl-border)',
                }}
              >
                客服说“已退款”不算数，调出支付回执才算数。
              </span>
            </p>
            <p>
              <span
                className="rounded px-1 py-0.5"
                style={{
                  backgroundColor: 'var(--ai-hl-bg)',
                  color: 'var(--ai-color)',
                }}
              >
                不过走到产品边界上，
              </span>
              <span
                className="rounded px-1 py-0.5"
                style={{
                  backgroundColor: 'var(--human-hl-bg)',
                  borderBottom: '1px solid var(--human-hl-border)',
                }}
              >
                把决定权留给人，AI 只适合做副驾驶，而不是替你思考。
              </span>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
