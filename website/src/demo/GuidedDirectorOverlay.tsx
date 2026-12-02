import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Download,
  Film,
  Play,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import type { useFuWriteStore } from '@fuwrite/store/useFuWriteStore';
import {
  DEMO_AI_FLAVOR_BRIDGE_SPAN_ID,
  DEMO_INBOX_HERO_CAPSULE_ID,
  DEMO_INTERVIEW_SUGGESTED_ANSWER,
  DEMO_LONG_CAPSULE_ID,
  DEMO_MAIN_TOPIC_ID,
} from './bookSeed';

export const GITHUB_RELEASES_URL = 'https://github.com/fufer97/FU-Write/releases/latest';
export const GITHUB_REPO_URL = 'https://github.com/fufer97/FU-Write';

type StoreType = ReturnType<typeof useFuWriteStore>;

interface GuidedDirectorOverlayProps {
  store: StoreType;
  active: boolean;
  onDismiss: () => void;
  onRestart: () => void;
  onBackToLanding: () => void;
}

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

function findElementByText(selector: string, keyword: string): HTMLElement | null {
  const nodes = Array.from(document.querySelectorAll<HTMLElement>(selector));
  return (
    nodes.find((el) => {
      const text = (el.innerText || el.textContent || '').trim();
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && text.includes(keyword);
    }) ?? null
  );
}

export const GuidedDirectorOverlay: React.FC<GuidedDirectorOverlayProps> = ({
  store,
  active,
  onDismiss,
  onRestart,
  onBackToLanding,
}) => {
  const [tierSwitched, setTierSwitched] = useState(false);
  const [act5Confirmed, setAct5Confirmed] = useState(false);
  const [act6DoneSeen, setAct6DoneSeen] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [spotlight, setSpotlight] = useState<SpotlightRect | null>(null);

  const { state } = store;

  // Derived reactive milestones directly from real FuWrite store state
  const inboxHeroCap = state.capsules.find((c) => c.capsule_id === DEMO_INBOX_HERO_CAPSULE_ID);
  const heroMovedToMain = inboxHeroCap?.topic_id === DEMO_MAIN_TOPIC_ID;
  const onMainTopic = state.activeTopicId === DEMO_MAIN_TOPIC_ID;

  const longCap = state.capsules.find((c) => c.capsule_id === DEMO_LONG_CAPSULE_ID);
  const longCapSplit = Boolean(longCap?.is_folded_origin);

  const mainLinks = state.links.filter(
    (l) => l.topic_id === DEMO_MAIN_TOPIC_ID && l.confirm_status !== 'DISCONNECTED'
  );
  const suggestedLinks = mainLinks.filter((l) => l.confirm_status === 'AI_SUGGESTED');
  const confirmedLinks = mainLinks.filter((l) => l.confirm_status === 'CONFIRMED');
  const hasLinksConfirmed = confirmedLinks.length >= 2 && suggestedLinks.length === 0;

  const mainGaps = state.gapMarks.filter((g) => g.topic_id === DEMO_MAIN_TOPIC_ID);
  const openGap = mainGaps.find((g) => g.status === 'OPEN') ?? null;
  const activeInterview =
    state.interviews.find((s) => s.topic_id === DEMO_MAIN_TOPIC_ID && s.status === 'ACTIVE') ?? null;
  const hasInterviewCapsule = state.capsules.some(
    (c) => c.topic_id === DEMO_MAIN_TOPIC_ID && c.source_type === 'INTERVIEW' && c.status === 'ACTIVE'
  );

  const mainDoc = state.articleDocs.find((d) => d.topic_id === DEMO_MAIN_TOPIC_ID) ?? null;
  const hasArticle = Boolean(mainDoc && mainDoc.spans.length > 0);
  const hasRefinedArticle = Boolean(mainDoc?.is_user_refined);

  // Track if user switched style tier after generating article
  useEffect(() => {
    if (hasArticle && mainDoc && mainDoc.active_style !== 'LIGHT_SMOOTH') {
      setTierSwitched(true);
    }
  }, [hasArticle, mainDoc]);

  // Auto-fit canvas camera gently on major layout transitions (split, AI link, gap scan, interview answer)
  useEffect(() => {
    if (!active || !onMainTopic) return;
    const timer = window.setTimeout(() => {
      const fitBtn = document.querySelector<HTMLButtonElement>('button[aria-label="适配视图"]');
      fitBtn?.click();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [active, onMainTopic, longCapSplit, mainLinks.length, Boolean(openGap), hasInterviewCapsule, hasArticle]);
  useEffect(() => {
    if (!active) return;
    if (heroMovedToMain && !onMainTopic && !longCapSplit) {
      const timer = window.setTimeout(() => {
        store.selectTopic(DEMO_MAIN_TOPIC_ID);
      }, 360);
      return () => window.clearTimeout(timer);
    }
  }, [active, heroMovedToMain, onMainTopic, longCapSplit, store]);

  // Pause briefly after Act 6 refinement so visitor sees the transformed prose before finale
  useEffect(() => {
    if (!active || !hasRefinedArticle) {
      setAct6DoneSeen(false);
      return;
    }
    const timer = window.setTimeout(() => setAct6DoneSeen(true), 1500);
    return () => window.clearTimeout(timer);
  }, [active, hasRefinedArticle]);

  // Compute current act (1..7)
  const act = useMemo(() => {
    if (!heroMovedToMain || !onMainTopic) return 1;
    if (!longCapSplit) return 2;
    if (!hasLinksConfirmed) return 3;
    if (!hasInterviewCapsule) return 4;
    if (!hasArticle || (!act5Confirmed && !tierSwitched)) return 5;
    if (!act6DoneSeen) return 6;
    return 7;
  }, [
    heroMovedToMain,
    onMainTopic,
    longCapSplit,
    hasLinksConfirmed,
    hasInterviewCapsule,
    hasArticle,
    act5Confirmed,
    tierSwitched,
    act6DoneSeen,
  ]);

  // Resolve spotlight target DOM element for the current act/sub-phase
  useEffect(() => {
    if (!active || act === 7) {
      setSpotlight(null);
      return;
    }

    const locateTarget = (): HTMLElement | null => {
      if (act === 1) {
        if (!heroMovedToMain) {
          return findElementByText('button, div', '两套客服应用用了同一个模型');
        }
        return findElementByText('aside button, aside div', '现代 Agent 与 Harness 工程');
      }
      if (act === 2) {
        if (state.splitPreview) {
          return findElementByText('button', '确认拆解');
        }
        return findElementByText('button', '拆解');
      }
      if (act === 3) {
        if (suggestedLinks.length > 0) {
          return findElementByText('button', '全部确认');
        }
        return findElementByText('button', 'AI 关联');
      }
      if (act === 4) {
        if (activeInterview) {
          return (
            (document.querySelector<HTMLElement>('[aria-label="关闭采访气泡"]')?.closest('.capsule-focus-shell') as HTMLElement | null) ??
            null
          );
        }
        if (openGap) {
          return findElementByText('button', '分界判断') ?? findElementByText('button', '缺少');
        }
        return findElementByText('button', '帮我查漏');
      }
      if (act === 5) {
        if (!hasArticle) {
          return findElementByText('button', '生成文章');
        }
        return findElementByText('button', '输出文章') ?? findElementByText('button', '轻度顺句');
      }
      if (act === 6) {
        return (
          findElementByText('[data-testid="article-workbench"] span', '筑牢了坚实底座') ??
          document.querySelector<HTMLElement>('[data-testid="article-workbench"]')
        );
      }
      return null;
    };

    const updateRect = () => {
      const el = locateTarget();
      if (!el) {
        setSpotlight(null);
        return;
      }
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) {
        setSpotlight(null);
        return;
      }
      const pad = 6;
      setSpotlight({
        top: Math.max(4, r.top - pad),
        left: Math.max(4, r.left - pad),
        width: r.width + pad * 2,
        height: r.height + pad * 2,
      });
    };

    updateRect();
    const interval = window.setInterval(updateRect, 260);
    window.addEventListener('resize', updateRect);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('resize', updateRect);
    };
  }, [active, act, heroMovedToMain, state.splitPreview, suggestedLinks.length, openGap, activeInterview, hasArticle]);

  if (!active) return null;

  // Director copy & anti-stuck one-click helper per act
  const getActMeta = () => {
    if (act === 1) {
      return {
        tag: '第 1 幕 · 零摩擦捕获与入画',
        title: '把暂存区里的灵感，送进主题画布',
        desc: '平时随手扔进「自由暂存区」的碎片，写文章时直接拖入左侧主题即可（也可点右侧按钮一键送入）。',
        actionLabel: '一键送入主题',
        runAction: async () => {
          if (!heroMovedToMain) {
            await store.moveCapsule(DEMO_INBOX_HERO_CAPSULE_ID, DEMO_MAIN_TOPIC_ID, {
              x: 430,
              y: 350,
            });
          }
          store.selectTopic(DEMO_MAIN_TOPIC_ID);
        },
      };
    }
    if (act === 2) {
      return {
        tag: '第 2 幕 · 长胶囊无损拆解',
        title: state.splitPreview
          ? '核对拆解预览，原话将折叠保留'
          : '一段话塞了三层意思？点「拆解」变成三张卡',
        desc: state.splitPreview
          ? '点击「确认拆解」，118 字长思考会拆成 3 张清晰短卡，原始母卡折叠收进画布角落随时核对。'
          : '左上角这张 >80 字的胶囊混合了 LLM、上下文与工具三个概念，点它右下角的「拆解」试试。',
        actionLabel: state.splitPreview ? '确认拆解' : '打开拆解预览',
        runAction: async () => {
          if (state.splitPreview) {
            await store.confirmCapsuleSplit(
              state.splitPreview.parent_capsule_id,
              state.splitPreview.draft_items
            );
          } else {
            await store.previewCapsuleSplit(DEMO_LONG_CAPSULE_ID, DEMO_MAIN_TOPIC_ID);
          }
        },
      };
    }
    if (act === 3) {
      if (suggestedLinks.length > 0) {
        return {
          tag: '第 3 幕（续）· 虚线充能转实线',
          title: 'AI 只画蓝色虚线建议，你点确认才生效',
          desc: '你可以点任意关系词修改或逐条 ✓，也可以点「全部确认」让逻辑连线充能转为人类深色实线。',
          actionLabel: '全部确认转实线',
          runAction: async () => {
            await store.confirmAllLinks(DEMO_MAIN_TOPIC_ID);
          },
        };
      }
      return {
        tag: '第 3 幕 · AI 关联找逻辑',
        title: '不用手动画脑图，点「AI 关联」自动梳理脉络',
        desc: '点击上方工具栏「AI 关联」，系统会自动排布画布并用蓝色虚线标出「进一步 / 举个例子 / 数据佐证 / 但是」。',
        actionLabel: '执行 AI 关联',
        runAction: async () => {
          await store.runAiLink(DEMO_MAIN_TOPIC_ID);
        },
      };
    }
    if (act === 4) {
      if (activeInterview) {
        return {
          tag: '第 4 幕（收束）· 采访者只问不代答',
          title: '回答 AI 的追问，自动长出桥接胶囊',
          desc: 'AI 不会替你编观点，而是精准追问。你可以自己打字，或点右侧按钮填入参考回答，自动连成 A → M → B 实线。',
          actionLabel: '一键填入参考回答',
          runAction: async () => {
            await store.answerInterview(
              activeInterview.interview_id,
              DEMO_INTERVIEW_SUGGESTED_ANSWER
            );
          },
        };
      }
      if (openGap) {
        return {
          tag: '第 4 幕（续）· 捕捉到逻辑断层',
          title: '发现一处论证跳跃，点蓝色浮标开启追问',
          desc: '从“Harness 把成功率拉高”直接跳到“购物实验”有点快——点击画布上的蓝色断层浮标召唤采访者。',
          actionLabel: '打开采访气泡',
          runAction: async () => {
            await store.startInterview(
              DEMO_MAIN_TOPIC_ID,
              openGap.anchor_capsule_ids[0],
              openGap.gap_id
            );
          },
        };
      }
      return {
        tag: '第 4 幕 · 独立帮我查漏',
        title: '写着写着觉得逻辑有缺口？点「帮我查漏」',
        desc: '点击画布上方「帮我查漏」，系统会扫描你的卡片链条，在论证断层处浮出提示。',
        actionLabel: '扫描逻辑缺口',
        runAction: async () => {
          await store.findCanvasGaps(DEMO_MAIN_TOPIC_ID);
        },
      };
    }
    if (act === 5) {
      if (!hasArticle) {
        return {
          tag: '第 5 幕 · 翡翠青光脉成文',
          title: '结构已稳，点「生成文章」展宽工作台',
          desc: '右侧工作台会平滑展开，并用翡翠青标出「你的原话」、钴蓝标出「AI 过渡词」，一眼看清原话占比。',
          actionLabel: '一键生成文章',
          runAction: async () => {
            await store.generateArticle(DEMO_MAIN_TOPIC_ID, 'LIGHT_SMOOTH', true, false);
          },
        };
      }
      return {
        tag: '第 5 幕（续）· 三档 0 延迟秒切',
        title: '切一下「轻度顺句 / 输出文章」，体验双色高亮',
        desc: '三档风格已在本地缓存，切换零等待、零费用。试完后即可进入最后一幕：用聚光灯消除一句“AI 味”。',
        actionLabel: tierSwitched ? '进入第 6 幕' : '切到「输出文章」看看',
        runAction: async () => {
          if (!tierSwitched) {
            await store.switchArticleStyle(DEMO_MAIN_TOPIC_ID, 'FORMAL_ARTICLE');
            setTierSwitched(true);
          } else {
            setAct5Confirmed(true);
          }
        },
      };
    }
    // Act 6
    return {
      tag: '第 6 幕 · 毛玻璃聚光灯去 AI 味',
      title: hasRefinedArticle
        ? '已改写为自然人话！正在进入谢幕总结…'
        : '嫌文末那句蓝色过渡太书面？点它直接“说人话”',
      desc: hasRefinedArticle
        ? '原本生硬的“筑牢了坚实底座”已经变成干净直白的人话表达，随时还可点「用回原词」或右上角「导出」下载 .md。'
        : '点击文末那句“由此可见，在当前大模型能力趋同的背景下…”呼出聚光灯微调，或直接点右侧「一键说人话」。',
      actionLabel: hasRefinedArticle ? '查看通关总结' : '一键“说人话”微调',
      runAction: async () => {
        if (hasRefinedArticle) {
          setAct6DoneSeen(true);
          return;
        }
        // Ensure we are on LIGHT_SMOOTH or FORMAL_ARTICLE where the target span exists
        if (mainDoc?.active_style === 'CONCAT_ONLY') {
          await store.switchArticleStyle(DEMO_MAIN_TOPIC_ID, 'LIGHT_SMOOTH');
        }
        await store.refineArticleSpan(
          DEMO_MAIN_TOPIC_ID,
          DEMO_AI_FLAVOR_BRIDGE_SPAN_ID,
          '太书面了，说人话'
        );
      },
    };
  };

  const meta = getActMeta();

  const handleRunAction = async () => {
    if (busyAction) return;
    setBusyAction(true);
    try {
      await meta.runAction();
    } finally {
      setBusyAction(false);
    }
  };

  // Act 7: Finale Conversion Modal
  if (act === 7) {
    const recapSteps = [
      '暂存区入画',
      '长卡无损拆解',
      'AI 虚线转实线',
      '采访桥接断层',
      '双色原话成文',
      '聚光灯说人话',
    ];
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4"
        style={{ backgroundColor: 'rgba(15, 23, 42, 0.42)', backdropFilter: 'blur(6px)' }}
      >
        <div
          className="w-full max-w-lg rounded-2xl border p-6 shadow-2xl"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-strong)',
            color: 'var(--text-primary)',
          }}
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <div
                className="inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                <Check className="h-3.5 w-3.5" />
                全流程演练完成 · 6 / 6
              </div>
              <h2 className="mt-2.5 text-xl font-semibold tracking-tight">
                你刚刚走完了 FuWrite 的完整写作流
              </h2>
            </div>
            <button
              type="button"
              onClick={onDismiss}
              aria-label="关闭总结弹窗"
              className="rounded-lg p-1.5 transition hover:opacity-80"
              style={{ color: 'var(--text-muted)' }}
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <p className="mt-2.5 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            从碎片捕获、逻辑确认到保留原话口吻成文，你始终握着表达的主导权。当前网页预览使用离线模拟引擎；下载 macOS 正式版，填入你自己的 API Key 即可纯本地离线写作。
          </p>

          <div className="mt-4 grid grid-cols-3 gap-2">
            {recapSteps.map((label, idx) => (
              <div
                key={label}
                className="flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                <span
                  className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px]"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  {idx + 1}
                </span>
                <span className="truncate">{label}</span>
              </div>
            ))}
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            <a
              href={GITHUB_RELEASES_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium transition hover:opacity-95"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
            >
              <Download className="h-4 w-4" />
              下载 Mac 版（GitHub）
            </a>
            <button
              type="button"
              onClick={onDismiss}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border px-4 py-2.5 text-sm font-medium transition hover:opacity-90"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              留在画布自由体验
            </button>
          </div>

          <div
            className="mt-4 flex items-center justify-between border-t pt-3.5 text-xs"
            style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-muted)' }}
          >
            <button
              type="button"
              onClick={onRestart}
              className="inline-flex items-center gap-1 transition hover:underline"
              style={{ color: 'var(--text-secondary)' }}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              重播新手引导
            </button>
            <button
              type="button"
              onClick={onBackToLanding}
              className="transition hover:underline"
              style={{ color: 'var(--text-secondary)' }}
            >
              返回宣传页
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      {/* Non-blocking spotlight ring around the exact live target element */}
      {spotlight && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed z-40 rounded-xl transition-all duration-300 ease-out"
          style={{
            top: spotlight.top,
            left: spotlight.left,
            width: spotlight.width,
            height: spotlight.height,
            border: '2px solid var(--accent)',
            boxShadow: '0 0 0 4px rgba(15, 118, 110, 0.16)',
          }}
        />
      )}

      {/* Non-overlapping Bottom-Docked Director Script Ribbon */}
      <div
        role="region"
        aria-label="新手引导导演条"
        className="relative z-40 shrink-0 border-t px-4 py-3 transition-colors"
        style={{
          backgroundColor: 'var(--bg-elevated)',
          borderColor: 'var(--border-strong)',
          color: 'var(--text-primary)',
        }}
      >
        <div className="mx-auto flex max-w-5xl flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                <Film className="h-3 w-3" />
                {meta.tag}
              </span>
              <div className="flex items-center gap-1" aria-label={`进度 第 ${act} 幕 共 6 幕`}>
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <span
                    key={n}
                    className="h-1.5 rounded-full transition-all duration-200"
                    style={{
                      width: n === act ? 18 : 6,
                      backgroundColor: n <= act ? 'var(--accent)' : 'var(--border-strong)',
                      opacity: n < act ? 0.55 : 1,
                    }}
                  />
                ))}
              </div>
              <span className="text-sm font-semibold leading-snug">{meta.title}</span>
            </div>
            <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {meta.desc}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-3">
            <button
              type="button"
              onClick={onDismiss}
              className="cursor-pointer text-xs font-medium transition hover:underline"
              style={{ color: 'var(--text-muted)' }}
            >
              跳过引导
            </button>
            <button
              type="button"
              disabled={busyAction || Boolean(state.aiBusyKind)}
              onClick={handleRunAction}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium transition hover:opacity-95 disabled:opacity-60"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
            >
              {busyAction || state.aiBusyKind ? (
                <Sparkles className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5 fill-current" />
              )}
              {meta.actionLabel}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </>
  );
};
