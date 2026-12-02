import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  GitBranch,
  Layers,
  Pause,
  Play,
  Sparkles,
  Wand2,
} from 'lucide-react';

interface HeroInteractiveStageProps {
  onOpenDemo: () => void;
}

type BeatId = 0 | 1 | 2 | 3;

const BEATS: Array<{ id: BeatId; label: string; caption: string }> = [
  {
    id: 0,
    label: '1 · 随手丢碎片',
    caption: '不排版、不分段，先把大脑里的零散句子扔上画布',
  },
  {
    id: 1,
    label: '2 · AI 关联虚线',
    caption: '蓝色虚线给出逻辑关系建议，绝不擅自改你原话',
  },
  {
    id: 2,
    label: '3 · 确认转实线',
    caption: '你点头确认后充能为深色实线，翡翠光脉贯通主干',
  },
  {
    id: 3,
    label: '4 · 双色原话成文',
    caption: '翡翠青标出你的原话，钴蓝标出 AI 衔接词，一目了然',
  },
];

export const HeroInteractiveStage: React.FC<HeroInteractiveStageProps> = ({ onOpenDemo }) => {
  const [beat, setBeat] = useState<BeatId>(0);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setPlaying(false);
      setBeat(3);
      return;
    }
    if (!playing) return;
    const timer = window.setInterval(() => {
      setBeat((prev) => ((prev + 1) % 4) as BeatId);
    }, 3200);
    return () => window.clearInterval(timer);
  }, [playing]);

  const showDashed = beat === 1;
  const showSolid = beat >= 2;
  const showPulse = beat >= 2;
  const showWorkbench = beat === 3;

  return (
    <div
      className="overflow-hidden rounded-2xl border shadow-xl transition-colors"
      style={{
        backgroundColor: 'var(--bg-window)',
        borderColor: 'var(--border-strong)',
      }}
    >
      {/* macOS Window Chrome */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5"
        style={{
          backgroundColor: 'var(--bg-sidebar)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            <span className="h-2.5 w-2.5 rounded-full bg-slate-300 dark:bg-slate-600" />
            <span className="h-2.5 w-2.5 rounded-full bg-slate-300 dark:bg-slate-600" />
            <span className="h-2.5 w-2.5 rounded-full bg-slate-300 dark:bg-slate-600" />
          </div>
          <span
            className="ml-2 font-mono text-xs"
            style={{ color: 'var(--text-muted)' }}
          >
            FuWrite · 现代 Agent 与 Harness 工程
          </span>
        </div>

        {/* Interactive Beat Controller */}
        <div className="flex flex-wrap items-center gap-1">
          {BEATS.map((b) => {
            const active = beat === b.id;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => {
                  setBeat(b.id);
                  setPlaying(false);
                }}
                className="cursor-pointer rounded-md px-2 py-1 text-[11px] font-medium transition"
                style={{
                  backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                  color: active ? 'var(--accent)' : 'var(--text-secondary)',
                }}
              >
                {b.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setPlaying((v) => !v)}
            aria-label={playing ? '暂停演示循环' : '继续演示循环'}
            className="ml-1 inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border transition hover:opacity-80"
            style={{
              borderColor: 'var(--border-hairline)',
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--text-secondary)',
            }}
          >
            {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
          </button>
        </div>
      </div>

      {/* Interactive Split Stage: Dot-grid Canvas + Expanding Article Workbench */}
      <div className="relative grid min-h-[390px] grid-cols-1 lg:grid-cols-12">
        {/* Left/Main Dot-Grid Canvas */}
        <div
          className={`landing-dot-grid relative overflow-hidden p-5 ${
            showWorkbench ? 'lg:col-span-7' : 'lg:col-span-12'
          }`}
        >
          {/* Floating Toolbar Preview */}
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span
                className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition"
                style={{
                  backgroundColor:
                    beat === 1 ? 'var(--ai-pill-bg)' : 'var(--bg-surface)',
                  borderColor:
                    beat === 1 ? 'var(--ai-pill-border)' : 'var(--border-hairline)',
                  color: beat === 1 ? 'var(--ai-color)' : 'var(--text-secondary)',
                }}
              >
                <GitBranch className="h-3.5 w-3.5" />
                AI 关联
              </span>
              <span
                className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition"
                style={{
                  backgroundColor:
                    beat >= 2 ? 'var(--accent-soft)' : 'var(--bg-surface)',
                  borderColor:
                    beat >= 2 ? 'var(--human-hl-border)' : 'var(--border-hairline)',
                  color: beat >= 2 ? 'var(--accent)' : 'var(--text-secondary)',
                }}
              >
                <Sparkles className="h-3.5 w-3.5" />
                生成文章
              </span>
            </div>
            <span
              className="font-mono text-[11px] tabular-nums"
              style={{ color: 'var(--text-muted)' }}
            >
              {beat >= 2 ? '3 张胶囊 · 2 条已确认实线' : beat === 1 ? '3 张胶囊 · 2 条 AI 虚线建议' : '3 张碎片胶囊'}
            </span>
          </div>

          {/* Canvas Scene: 3 Real Capsules + Clean Non-Overlapping Connectors */}
          <div className="relative mx-auto max-w-[680px] py-2">
            {/* Top Row: Capsule 1 -> Relation 1 -> Capsule 2 */}
            <div className="relative z-10 grid grid-cols-1 items-center gap-3 sm:grid-cols-[1fr_auto_1fr] sm:gap-2">
              <div
                className="stage-card-enter rounded-xl border p-3.5 shadow-sm"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: showSolid ? 'var(--human-hl-border)' : 'var(--border-hairline)',
                  animationDelay: '0ms',
                }}
              >
                <div className="mb-1.5 flex items-center justify-between text-[11px]">
                  <span
                    className="rounded px-1.5 py-0.5 font-medium"
                    style={{ backgroundColor: 'var(--bg-tag)', color: 'var(--text-secondary)' }}
                  >
                    Harness工程
                  </span>
                  <span className="font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                    #1
                  </span>
                </div>
                <p className="text-[13px] leading-relaxed" style={{ color: 'var(--text-primary)' }}>
                  落实到生产代码，Agent = Model + Harness。Harness 负责上下文、工具、约束、验证与纠正。
                </p>
              </div>

              {/* Clean Horizontal Connector + Pill 1 (zero overlap!) */}
              <div className="flex flex-col items-center justify-center sm:w-24">
                {showDashed || showSolid ? (
                  <div className="relative flex w-full items-center justify-center py-1">
                    <svg
                      aria-hidden="true"
                      className="hidden h-4 w-full sm:block"
                      viewBox="0 0 96 16"
                      fill="none"
                    >
                      <path
                        d="M 2 8 L 94 8"
                        stroke={showSolid ? 'var(--human-solid)' : 'var(--ai-color)'}
                        strokeWidth={showSolid ? 2 : 1.75}
                        strokeDasharray={showSolid ? undefined : '5 4'}
                        className="stage-line-draw"
                      />
                      {showPulse && (
                        <path
                          d="M 2 8 L 94 8"
                          stroke="var(--accent)"
                          strokeWidth="3"
                          strokeLinecap="round"
                          className="stage-pulse-flow"
                        />
                      )}
                    </svg>
                    <span
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-medium shadow-xs transition-all duration-300 sm:absolute"
                      style={{
                        backgroundColor: showSolid ? 'var(--human-pill-bg)' : 'var(--ai-pill-bg)',
                        color: showSolid ? 'var(--human-pill-text)' : 'var(--ai-color)',
                        borderColor: showSolid ? 'var(--human-pill-bg)' : 'var(--ai-pill-border)',
                      }}
                    >
                      {showSolid && <Check className="h-3 w-3" />}
                      举个例子
                    </span>
                  </div>
                ) : (
                  <div className="hidden h-4 sm:block" />
                )}
              </div>

              <div
                className="stage-card-enter rounded-xl border p-3.5 shadow-sm"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: showSolid ? 'var(--human-hl-border)' : 'var(--border-hairline)',
                  animationDelay: '120ms',
                }}
              >
                <div className="mb-1.5 flex items-center justify-between text-[11px]">
                  <span
                    className="rounded px-1.5 py-0.5 font-medium"
                    style={{ backgroundColor: 'var(--bg-tag)', color: 'var(--text-secondary)' }}
                  >
                    案例
                  </span>
                  <span className="font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                    #2
                  </span>
                </div>
                <p className="text-[13px] leading-relaxed" style={{ color: 'var(--text-primary)' }}>
                  两套客服都答复“已退款”，第二套却能调出支付回执——生成一句话与改变状态必须分别核实。
                </p>
              </div>
            </div>

            {/* Middle Dedicated Air-Gap Connector + Pill 2 (zero card collision!) */}
            <div className="relative my-2 flex h-12 items-center justify-center">
              {(showDashed || showSolid) && (
                <>
                  <svg
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 hidden h-full w-full sm:block"
                    viewBox="0 0 680 48"
                    fill="none"
                    preserveAspectRatio="none"
                  >
                    <path
                      d="M 520 2 C 520 28, 190 20, 190 46"
                      stroke={showSolid ? 'var(--human-solid)' : 'var(--ai-color)'}
                      strokeWidth={showSolid ? 2 : 1.75}
                      strokeDasharray={showSolid ? undefined : '6 5'}
                      className="stage-line-draw"
                    />
                    {showPulse && (
                      <path
                        d="M 520 2 C 520 28, 190 20, 190 46"
                        stroke="var(--accent)"
                        strokeWidth="3"
                        strokeLinecap="round"
                        className="stage-pulse-flow"
                      />
                    )}
                  </svg>
                  <span
                    className="relative z-10 inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-medium shadow-xs transition-all duration-300"
                    style={{
                      backgroundColor: showSolid ? 'var(--human-pill-bg)' : 'var(--ai-pill-bg)',
                      color: showSolid ? 'var(--human-pill-text)' : 'var(--ai-color)',
                      borderColor: showSolid ? 'var(--human-pill-bg)' : 'var(--ai-pill-border)',
                    }}
                  >
                    {showSolid && <Check className="h-3 w-3" />}
                    数据佐证
                  </span>
                </>
              )}
            </div>

            {/* Bottom Row: Capsule 3 */}
            <div className="relative z-10 sm:max-w-[380px]">
              <div
                className="stage-card-enter rounded-xl border p-3.5 shadow-sm"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: showSolid ? 'var(--human-hl-border)' : 'var(--border-hairline)',
                  animationDelay: '220ms',
                }}
              >
                <div className="mb-1.5 flex items-center justify-between text-[11px]">
                  <span
                    className="rounded px-1.5 py-0.5 font-medium"
                    style={{ backgroundColor: 'var(--bg-tag)', color: 'var(--text-secondary)' }}
                  >
                    Terminal Bench 2.0
                  </span>
                  <span className="font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                    #3
                  </span>
                </div>
                <p className="text-[13px] leading-relaxed" style={{ color: 'var(--text-primary)' }}>
                  固定同一模型，仅靠打磨 Harness 自检与防重复机制，得分就从 52.8% 跃升至 66.5%。
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Right Side: Expanding Dual-Voice Article Workbench (Visible on Beat 3) */}
        {showWorkbench && (
          <div
            className="stage-card-enter flex flex-col justify-between border-t p-5 lg:col-span-5 lg:border-l lg:border-t-0"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
            }}
          >
            <div>
              <div className="flex items-center justify-between gap-2 border-b pb-3" style={{ borderColor: 'var(--border-hairline)' }}>
                <div className="flex items-center gap-1.5 text-xs font-medium">
                  <Layers className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                  双色原话成文
                </div>
                <div className="flex items-center gap-2 text-[11px]">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: 'var(--accent)' }} />
                    你的原话 <strong className="font-mono tabular-nums">84%</strong>
                  </span>
                  <span className="inline-flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: 'var(--ai-color)' }} />
                    AI 衔接
                  </span>
                </div>
              </div>

              <div className="mt-4 space-y-3 text-[13px] leading-7">
                <p>
                  <span
                    className="rounded px-1 py-0.5"
                    style={{
                      backgroundColor: 'var(--human-hl-bg)',
                      borderBottom: '1px solid var(--human-hl-border)',
                    }}
                  >
                    落实到生产代码，Agent = Model + Harness。Harness 负责上下文、工具、约束、验证与纠正。
                  </span>
                </p>
                <p>
                  <span
                    className="rounded px-1 py-0.5"
                    style={{ backgroundColor: 'var(--ai-hl-bg)', color: 'var(--ai-color)' }}
                  >
                    为什么不能只靠模型自觉？看一个很实在的场景：
                  </span>
                  <span
                    className="rounded px-1 py-0.5"
                    style={{
                      backgroundColor: 'var(--human-hl-bg)',
                      borderBottom: '1px solid var(--human-hl-border)',
                    }}
                  >
                    两套客服都答复“已退款”，第二套却能调出支付回执——生成一句话与改变状态必须分别核实。
                  </span>
                </p>
                <p>
                  <span
                    className="rounded px-1 py-0.5"
                    style={{ backgroundColor: 'var(--ai-hl-bg)', color: 'var(--ai-color)' }}
                  >
                    实测数据也很能说明问题：
                  </span>
                  <span
                    className="rounded px-1 py-0.5"
                    style={{
                      backgroundColor: 'var(--human-hl-bg)',
                      borderBottom: '1px solid var(--human-hl-border)',
                    }}
                  >
                    固定同一模型，仅靠打磨 Harness 自检与防重复机制，得分就从 52.8% 跃升至 66.5%。
                  </span>
                </p>
              </div>
            </div>

            <div
              className="mt-4 flex items-center justify-between border-t pt-3 text-xs"
              style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-muted)' }}
            >
              <span className="inline-flex items-center gap-1">
                <Wand2 className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                点击任意句即可聚光灯微调
              </span>
              <span className="font-mono">Markdown 纯净导出</span>
            </div>
          </div>
        )}
      </div>

      {/* Stage Caption Footer */}
      <div
        className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-2.5 text-xs"
        style={{
          backgroundColor: 'var(--bg-sidebar)',
          borderColor: 'var(--border-hairline)',
          color: 'var(--text-secondary)',
        }}
      >
        <span>{BEATS[beat].caption}</span>
        <button
          type="button"
          onClick={onOpenDemo}
          className="inline-flex cursor-pointer items-center gap-1 font-medium transition hover:underline"
          style={{ color: 'var(--accent)' }}
        >
          亲自上手 7 幕交互预览
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};
