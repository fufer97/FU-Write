import React, { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  Copy,
  Download,
  ExternalLink,
  Feather,
  GitBranch,
  KeyRound,
  Lock,
  MessageSquareQuote,
  Moon,
  Play,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Terminal,
  Wand2,
} from 'lucide-react';
import { HeroInteractiveStage } from './HeroInteractiveStage';
import { GITHUB_RELEASES_URL, GITHUB_REPO_URL } from '../demo/GuidedDirectorOverlay';

interface LandingPageProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenDemo: () => void;
}

type PreviewTier = 'CONCAT_ONLY' | 'LIGHT_SMOOTH' | 'FORMAL_ARTICLE';

const TIER_CONTENT: Record<
  PreviewTier,
  {
    label: string;
    ratio: string;
    note: string;
    humanPart1: string;
    aiBridge: string;
    humanPart2: string;
  }
> = {
  CONCAT_ONLY: {
    label: '轻度顺句',
    ratio: '91% 原话',
    note: '几乎不动一字，仅理顺句间气口，最像你自己随手写出来的笔记',
    humanPart1:
      '做 Agent 前要先问用户：哪一步想省事，哪一步必须亲自参与？购物实验里助手先挑了十件商品，买家起初一件没看上，自己逛了一圈形成偏好后，最后选中的恰是原来十件里的一件。',
    aiBridge: '换句话说，',
    humanPart2:
      '选品或写作这类边看边长出想法的事，AI 只适合做副驾驶，把判断权留给人。',
  },
  LIGHT_SMOOTH: {
    label: '输出段落',
    ratio: '81% 原话',
    note: '自然分段与节奏承接，保留口吻与具体例子，可直接发长微博或专栏草稿',
    humanPart1:
      '做 Agent 前要先问用户：哪一步想省事，哪一步必须亲自参与？购物实验里助手先挑了十件商品，买家起初一件没看上，自己逛了一圈形成偏好后，最后选中的恰是原来十件里的一件。',
    aiBridge: '这背后其实划出了一条清晰的产品边界——',
    humanPart2:
      '选品或写作这类边看边长出想法的事，AI 只适合做副驾驶，把判断权留给人。',
  },
  FORMAL_ARTICLE: {
    label: '输出文章',
    ratio: '74% 原话',
    note: '自动补齐小标题与结构过渡，保留核心论证原句，适合完整长文成稿',
    humanPart1:
      '做 Agent 前要先问用户：哪一步想省事，哪一步必须亲自参与？购物实验里助手先挑了十件商品，买家起初一件没看上，自己逛了一圈形成偏好后，最后选中的恰是原来十件里的一件。',
    aiBridge: '在「工作流与自主」的委托取舍上，这个实验给出了最直接的答案：',
    humanPart2:
      '选品或写作这类边看边长出想法的事，AI 只适合做副驾驶，把判断权留给人。',
  },
};

const AI_SLOP_BEFORE =
  '由此可见，在当前大模型能力趋同的背景下，上述工程范式不仅为系统稳定性筑牢了坚实底座，也为构建高效人机协作体系提供了重要启示。';
const AI_SLOP_AFTER =
  '说白了，模型底座差距越来越小，真正决定工具好不好用的，一边是把容错兜底做扎实的工程手艺，另一边是分清哪些决定该留给人自己做。';

export const LandingPage: React.FC<LandingPageProps> = ({
  theme,
  onToggleTheme,
  onOpenDemo,
}) => {
  const [selectedTier, setSelectedTier] = useState<PreviewTier>('LIGHT_SMOOTH');
  const [highlightOn, setHighlightOn] = useState(true);
  const [polished, setPolished] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const tierData = TIER_CONTENT[selectedTier];

  const handleCopyXattr = async () => {
    try {
      await navigator.clipboard.writeText('xattr -cr /Applications/FuWrite.app');
      setCopiedCmd(true);
      window.setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      // ignore clipboard errors in restricted contexts
    }
  };

  return (
    <div
      className="min-h-screen transition-colors"
      style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
    >
      {/* Quiet Top Navigation */}
      <header
        className="sticky top-0 z-40 border-b backdrop-blur-md"
        style={{
          backgroundColor: 'var(--bg-elevated)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-6">
          <a
            href="#/"
            className="inline-flex items-center gap-2 text-sm font-semibold tracking-tight"
            style={{ color: 'var(--text-primary)' }}
          >
            <span
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg"
              style={{ backgroundColor: 'var(--human-pill-bg)', color: 'var(--human-pill-text)' }}
            >
              <Feather className="h-3.5 w-3.5" />
            </span>
            <span>FuWrite</span>
            <span
              className="hidden font-mono text-[11px] font-normal sm:inline"
              style={{ color: 'var(--text-muted)' }}
            >
              v1.0
            </span>
          </a>

          <nav className="hidden items-center gap-6 text-xs font-medium md:flex" style={{ color: 'var(--text-secondary)' }}>
            <a href="#workflow" className="transition hover:opacity-75">
              工作流
            </a>
            <a href="#voice" className="transition hover:opacity-75">
              双色归因
            </a>
            <a href="#local" className="transition hover:opacity-75">
              隐私与安装
            </a>
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 transition hover:opacity-75"
            >
              GitHub
              <ExternalLink className="h-3 w-3" />
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="切换浅暗外观"
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border transition hover:opacity-80"
              style={{
                borderColor: 'var(--border-hairline)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-secondary)',
              }}
            >
              {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={onOpenDemo}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition hover:opacity-95"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
            >
              <Play className="h-3 w-3 fill-current" />
              网页预览
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section: Calm Typography on Dot-Grid + Living Interactive Stage */}
      <section className="landing-dot-grid border-b" style={{ borderColor: 'var(--border-hairline)' }}>
        <div className="mx-auto max-w-6xl px-6 pb-16 pt-14 md:pb-20 md:pt-18">
          <div className="max-w-3xl">
            <div
              className="inline-flex items-center gap-2 rounded-md border px-2.5 py-1 text-xs"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-secondary)',
              }}
            >
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: 'var(--accent)' }} />
              macOS Apple Silicon · 纯本地优先 · 自带 Key 免注册
            </div>

            <h1 className="mt-5 text-3xl font-semibold tracking-tight sm:text-5xl sm:leading-[1.14]">
              把零散的想法碎片
              <br />
              理成<span style={{ color: 'var(--accent)' }}>还是你口吻</span>的完整文章
            </h1>

            <p
              className="mt-4 max-w-2xl text-base leading-relaxed sm:text-lg"
              style={{ color: 'var(--text-secondary)' }}
            >
              FuWrite 不替你代笔，也不让你陷进思维导图的排版里。先随手丢进碎片胶囊，确认 AI 找到的逻辑连线，最后用双色高亮看清每一句「你的原话」和「AI 衔接」。
            </p>

            {/* Exactly Two Clear Hero CTAs */}
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <a
                href={GITHUB_RELEASES_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl px-5 py-3 text-sm font-medium shadow-sm transition hover:opacity-95"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
              >
                <Download className="h-4 w-4" />
                下载 Mac 版
                <span className="font-mono text-xs opacity-80">arm64</span>
              </a>

              <button
                type="button"
                onClick={onOpenDemo}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl border px-5 py-3 text-sm font-medium transition hover:opacity-90"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                <Play className="h-4 w-4" style={{ color: 'var(--accent)' }} />
                网页预览
                <ArrowRight className="h-4 w-4" style={{ color: 'var(--text-muted)' }} />
              </button>
            </div>

            <div
              className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs"
              style={{ color: 'var(--text-muted)' }}
            >
              <span>7.3 MB 原生 Tauri 应用</span>
              <span>网页预览内置 7 幕新手引导，无需填写 Key</span>
              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noreferrer"
                className="underline decoration-dotted underline-offset-2 transition hover:opacity-80"
                style={{ color: 'var(--text-secondary)' }}
              >
                查看开源源码
              </a>
            </div>
          </div>

          {/* Centerpiece: Pure Frontend Living Interactive Stage */}
          <div className="mt-10">
            <HeroInteractiveStage onOpenDemo={onOpenDemo} />
          </div>
        </div>
      </section>

      {/* Section 2: 4-Stage Workflow (Asymmetric Grid, Real UI Mechanics, Zero Hype) */}
      <section id="workflow" className="mx-auto max-w-6xl px-6 py-16 md:py-20">
        <div className="max-w-2xl">
          <div className="font-mono text-xs" style={{ color: 'var(--accent)' }}>
            01 · 写作动线
          </div>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
            四步走完「网状碎片 → 线性长文」
          </h2>
          <p className="mt-2.5 text-sm leading-relaxed sm:text-base" style={{ color: 'var(--text-secondary)' }}>
            每一步都把判断权交还给写作者，AI 只在你需要时出手搭桥或追问。
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-12">
          {/* Wide Card 1: Inbox + Split */}
          <div
            className="flex flex-col justify-between rounded-2xl border p-6 md:col-span-7"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
            }}
          >
            <div>
              <div className="flex items-center gap-2 text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                <Scissors className="h-4 w-4" style={{ color: 'var(--accent)' }} />
                捕获与无损拆解
              </div>
              <h3 className="mt-2.5 text-lg font-semibold">
                先往暂存区乱扔，长段落一键拆成短胶囊
              </h3>
              <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                顶部状态栏小毛笔随时记下零散念头，自动落入「自由暂存区」。一段话超过 80 字塞了多层意思时，可无损拆成多张短卡，原始母卡折叠保留在画布角落随时核对。
              </p>
            </div>
            <div
              className="mt-5 flex flex-wrap items-center gap-2 rounded-xl border p-3 text-xs"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-secondary)',
              }}
            >
              <span className="rounded-md px-2 py-1 font-medium" style={{ backgroundColor: 'var(--bg-surface)' }}>
                状态栏速记窗
              </span>
              <ArrowRight className="h-3.5 w-3.5" style={{ color: 'var(--text-muted)' }} />
              <span className="rounded-md px-2 py-1 font-medium" style={{ backgroundColor: 'var(--bg-surface)' }}>
                自由暂存区拖入主题
              </span>
              <ArrowRight className="h-3.5 w-3.5" style={{ color: 'var(--text-muted)' }} />
              <span
                className="rounded-md px-2 py-1 font-medium"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                折叠原件零丢失
              </span>
            </div>
          </div>

          {/* Narrow Card 2: Dashed -> Solid */}
          <div
            className="flex flex-col justify-between rounded-2xl border p-6 md:col-span-5"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
            }}
          >
            <div>
              <div className="flex items-center gap-2 text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                <GitBranch className="h-4 w-4" style={{ color: 'var(--ai-color)' }} />
                逻辑画布与实虚线契约
              </div>
              <h3 className="mt-2.5 text-lg font-semibold">
                蓝色虚线是 AI 建议，黑色实线才算数
              </h3>
              <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                点「AI 关联」自动排布并挂出「但是」「举个例子」「数据佐证」等逻辑词。逐条点确认或修改后，虚线充能转为实线；不满意可一键撤销而不伤已确认连线。
              </p>
            </div>
            <div className="mt-5 flex items-center gap-3 text-xs">
              <span
                className="inline-flex items-center gap-1.5 rounded-full border border-dashed px-3 py-1 font-medium"
                style={{
                  borderColor: 'var(--ai-color)',
                  backgroundColor: 'var(--ai-pill-bg)',
                  color: 'var(--ai-color)',
                }}
              >
                AI 建议虚线
              </span>
              <ArrowRight className="h-3.5 w-3.5" style={{ color: 'var(--text-muted)' }} />
              <span
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium"
                style={{
                  backgroundColor: 'var(--human-pill-bg)',
                  color: 'var(--human-pill-text)',
                }}
              >
                <Check className="h-3 w-3" />
                人类确认实线
              </span>
            </div>
          </div>

          {/* Narrow Card 3: Interviewer */}
          <div
            className="flex flex-col justify-between rounded-2xl border p-6 md:col-span-5"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
            }}
          >
            <div>
              <div className="flex items-center gap-2 text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                <MessageSquareQuote className="h-4 w-4" style={{ color: 'var(--accent)' }} />
                独立查漏与采访者模式
              </div>
              <h3 className="mt-2.5 text-lg font-semibold">
                卡壳时只问不代答，把你的想法逼出来
              </h3>
              <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                「帮我查漏」扫描论证跳跃处并浮出断层提示。点开采访气泡后，AI 只针对缺口提一个精准追问；你的回答直接生成新胶囊，并自动桥接进前后实线。
              </p>
            </div>
            <div
              className="mt-5 rounded-xl border p-3 text-xs leading-relaxed"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-secondary)',
              }}
            >
              “区分『该交给 Agent 自动跑』和『该留给人自己逛』的分界线是什么？”
            </div>
          </div>

          {/* Wide Card 4: 3-tier cache & Pure Markdown */}
          <div
            className="flex flex-col justify-between rounded-2xl border p-6 md:col-span-7"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
            }}
          >
            <div>
              <div className="flex items-center gap-2 text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                <SlidersHorizontal className="h-4 w-4" style={{ color: 'var(--accent)' }} />
                三档风格缓存与纯净导出
              </div>
              <h3 className="mt-2.5 text-lg font-semibold">
                三档成文 0 费用秒切，20 版历史随时回溯
              </h3>
              <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                同一图谱指纹下，「轻度顺句」「输出段落」「输出文章」三档结果全部本地持久化缓存，切换零延迟。支持预览/Markdown 源码双视图，导出经过净化校验的纯净 `.md` 文件。
              </p>
            </div>
            <div className="mt-5 grid grid-cols-3 gap-2 text-center text-xs">
              {[
                { name: '轻度顺句', desc: '仅顺气口 · 最像你' },
                { name: '输出段落', desc: '节奏流畅 · 保留口吻' },
                { name: '输出文章', desc: '完整结构 · 可直接发' },
              ].map((t) => (
                <div
                  key={t.name}
                  className="rounded-xl border px-3 py-2.5"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-hairline)',
                  }}
                >
                  <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                    {t.name}
                  </div>
                  <div className="mt-0.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {t.desc}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Section 3: Interactive Dual-Voice & Spotlight Polish Comparator */}
      <section
        id="voice"
        className="border-y"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        <div className="mx-auto max-w-6xl px-6 py-16 md:py-20">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div className="max-w-2xl">
              <div className="font-mono text-xs" style={{ color: 'var(--accent)' }}>
                02 · 去 AI 味与双色归因
              </div>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
                一眼看清「自己写了多少，AI 添了多少」
              </h2>
              <p className="mt-2 text-sm leading-relaxed sm:text-base" style={{ color: 'var(--text-secondary)' }}>
                下方文案取材自开源电子书《深入理解 AI Agent》（bojieli/ai-agent-book），可直接点选切换三档风格与聚光灯微调。
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setHighlightOn((v) => !v)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition"
                style={{
                  backgroundColor: highlightOn ? 'var(--accent-soft)' : 'var(--bg-canvas)',
                  borderColor: highlightOn ? 'var(--human-hl-border)' : 'var(--border-hairline)',
                  color: highlightOn ? 'var(--accent)' : 'var(--text-secondary)',
                }}
              >
                双色高亮：{highlightOn ? '开' : '关'}
              </button>
            </div>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left: Interactive 3-Tier Switcher */}
            <div
              className="rounded-2xl border p-6 lg:col-span-7"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-hairline)',
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4" style={{ borderColor: 'var(--border-hairline)' }}>
                <div className="inline-flex rounded-xl border p-1" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}>
                  {(['CONCAT_ONLY', 'LIGHT_SMOOTH', 'FORMAL_ARTICLE'] as PreviewTier[]).map((t) => {
                    const active = selectedTier === t;
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setSelectedTier(t)}
                        className="cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium transition"
                        style={{
                          backgroundColor: active ? 'var(--human-pill-bg)' : 'transparent',
                          color: active ? 'var(--human-pill-text)' : 'var(--text-secondary)',
                        }}
                      >
                        {TIER_CONTENT[t].label}
                      </button>
                    );
                  })}
                </div>
                <span className="font-mono text-xs font-medium tabular-nums" style={{ color: 'var(--accent)' }}>
                  {tierData.ratio}
                </span>
              </div>

              <p className="mt-3 text-xs" style={{ color: 'var(--text-muted)' }}>
                {tierData.note}
              </p>

              <div className="mt-4 rounded-xl border p-4 text-sm leading-8" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}>
                <span
                  className="rounded px-1 py-0.5 transition-colors"
                  style={
                    highlightOn
                      ? {
                          backgroundColor: 'var(--human-hl-bg)',
                          borderBottom: '1px solid var(--human-hl-border)',
                        }
                      : undefined
                  }
                >
                  {tierData.humanPart1}
                </span>
                <span
                  className="rounded px-1 py-0.5 transition-colors"
                  style={
                    highlightOn
                      ? { backgroundColor: 'var(--ai-hl-bg)', color: 'var(--ai-color)' }
                      : undefined
                  }
                >
                  {tierData.aiBridge}
                </span>
                <span
                  className="rounded px-1 py-0.5 transition-colors"
                  style={
                    highlightOn
                      ? {
                          backgroundColor: 'var(--human-hl-bg)',
                          borderBottom: '1px solid var(--human-hl-border)',
                        }
                      : undefined
                  }
                >
                  {tierData.humanPart2}
                </span>
              </div>
            </div>

            {/* Right: Interactive Spotlight De-AI-Flavor Micro-Card */}
            <div
              className="flex flex-col justify-between rounded-2xl border p-6 lg:col-span-5"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-hairline)',
              }}
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                    <Wand2 className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                    毛玻璃聚光灯 · 局部“说人话”
                  </span>
                  <span className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {polished ? '已去 AI 味' : '含书面腔'}
                  </span>
                </div>

                <div
                  className="mt-4 rounded-xl border p-4 text-sm leading-7 transition-all"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: polished ? 'var(--human-hl-border)' : 'var(--ai-pill-border)',
                  }}
                >
                  {polished ? AI_SLOP_AFTER : AI_SLOP_BEFORE}
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setPolished((v) => !v)}
                  className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-medium transition hover:opacity-95"
                  style={{
                    backgroundColor: polished ? 'var(--bg-surface)' : 'var(--accent)',
                    color: polished ? 'var(--text-primary)' : 'var(--text-on-accent)',
                    border: polished ? '1px solid var(--border-strong)' : '1px solid transparent',
                  }}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {polished ? '还原书面原句对比' : '试试“太书面了，说人话”'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 4: Local-first Privacy, BYOK & macOS Install Guide */}
      <section id="local" className="mx-auto max-w-6xl px-6 py-16 md:py-20">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <div className="font-mono text-xs" style={{ color: 'var(--accent)' }}>
              03 · 纯本地优先与隐私边界
            </div>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
              无账号、无云同步、Key 只留在本机
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed sm:text-base" style={{ color: 'var(--text-secondary)' }}>
              FuWrite 使用 Tauri v2 + Rust 原生内核，所有灵感与历史草稿均存于本机 SQLite WAL 数据库；你填写的模型 API Key 通过本地 AES-256-GCM 加密保险箱保存，零明文落库、零中转服务器。
            </p>

            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {[
                {
                  icon: Lock,
                  title: '本地加密保险箱',
                  desc: 'AES-256-GCM 加密落盘，权限 0600，不弹窗不上传',
                },
                {
                  icon: KeyRound,
                  title: 'BYOK 自由切换',
                  desc: '内置 DeepSeek / MiMo / GLM 及任意 OpenAI 兼容接口',
                },
                {
                  icon: BookOpen,
                  title: '完全开源可审计',
                  desc: '设计文档、规格验收与 Rust/React 源码全部公开在 GitHub',
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="rounded-xl border p-4"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-hairline)',
                    }}
                  >
                    <Icon className="h-4 w-4" style={{ color: 'var(--accent)' }} />
                    <div className="mt-2.5 text-sm font-medium">{item.title}</div>
                    <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                      {item.desc}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: Crisp macOS Installation Box */}
          <div
            className="flex flex-col justify-between rounded-2xl border p-6 lg:col-span-5"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-strong)',
            }}
          >
            <div>
              <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
                <span className="inline-flex items-center gap-1.5 font-medium" style={{ color: 'var(--text-primary)' }}>
                  <Terminal className="h-4 w-4" style={{ color: 'var(--accent)' }} />
                  macOS 首次安装提示
                </span>
                <span className="font-mono">arm64 · 7.3 MB</span>
              </div>

              <ol className="mt-4 space-y-2.5 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                <li>1. 从 GitHub Releases 下载 <code className="font-mono">FuWrite-1.0.0-arm64.dmg</code>，拖入 Applications。</li>
                <li>2. 因个人开源版未做 Apple 公证，首次打开若提示无法验证开发者，执行下方命令放行即可：</li>
              </ol>

              <div
                className="mt-3 flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 font-mono text-xs"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                <span className="truncate">xattr -cr /Applications/FuWrite.app</span>
                <button
                  type="button"
                  onClick={handleCopyXattr}
                  aria-label="复制放行命令"
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] font-sans font-medium transition hover:opacity-80"
                  style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-secondary)' }}
                >
                  {copiedCmd ? <Check className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedCmd ? '已复制' : '复制'}
                </button>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap gap-2.5">
              <a
                href={GITHUB_RELEASES_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-medium transition hover:opacity-95"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
              >
                <Download className="h-3.5 w-3.5" />
                下载 Mac 版
              </a>
              <button
                type="button"
                onClick={onOpenDemo}
                className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-4 py-2.5 text-xs font-medium transition hover:opacity-90"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                <Play className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                网页预览
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer
        className="border-t py-8 text-xs"
        style={{
          borderColor: 'var(--border-hairline)',
          color: 'var(--text-muted)',
        }}
      >
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-3 px-6 sm:flex-row sm:items-center">
          <div>
            FuWrite · 作者 fufu · 开源于{' '}
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="underline decoration-dotted underline-offset-2"
              style={{ color: 'var(--text-secondary)' }}
            >
              github.com/fufer97/FU-Write
            </a>
          </div>
          <div>
            网页预览演示案例摘自开源电子书{' '}
            <a
              href="https://bojieli.github.io/ai-agent-book/"
              target="_blank"
              rel="noreferrer"
              className="underline decoration-dotted underline-offset-2"
              style={{ color: 'var(--text-secondary)' }}
            >
              《深入理解 AI Agent》（bojieli/ai-agent-book）
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
};
