import React, { useEffect, useRef, useState } from 'react';
import { Loader2, MousePointerClick } from 'lucide-react';
import type { FuWriteStore } from '../store/useFuWriteStore';

export const ONBOARDING_TOPIC_TITLE = '现代 Agent 与 Harness 工程';

export const ONBOARDING_CARD_1 = {
  raw_content:
    '现代 Agent 可以用一个公式概括：Agent = LLM + 上下文 + 工具。LLM 负责理解与决策，上下文是当前视野，工具则是连接真实世界的感官和手脚。',
  tag_names: ['Agent基础', '上下文工程'],
  pos_x: 84,
  pos_y: 112,
};

export const ONBOARDING_CARD_2_TEXT =
  '落实到生产代码，Agent = Model + Harness。Harness 负责上下文、工具、约束、验证与纠正，才是模型之外真正的竞争力。';

export const ONBOARDING_AUTO_CARDS: Array<{
  raw_content: string;
  tag_names: string[];
  pos_x: number;
  pos_y: number;
}> = [
  {
    raw_content:
      '两套客服应用用了同一个模型，都答复“已经退款”。第一套只保存了这句话，第二套却能调出支付回执——模型生成一句话和系统改变状态，必须分别核实。',
    tag_names: ['Harness工程', '案例'],
    pos_x: 84,
    pos_y: 332,
  },
  {
    raw_content:
      'LangChain 在 Terminal Bench 2.0 固定使用同一模型，仅靠打磨 Harness 自检与纠错机制，得分就从 52.8% 提到 66.5%，排名冲进前五。',
    tag_names: ['数据', '案例'],
    pos_x: 424,
    pos_y: 332,
  },
];

interface OnboardingGuideProps {
  store: FuWriteStore;
  topicId: string | null;
  active: boolean;
  /** Enables Web-Demo-only tactile choreography beats & Step 4 flowing drag-arc cue (Mac App keeps default false) */
  demoMotion?: boolean;
  onDismiss: () => void;
}

interface ConnectArcHint {
  d: string;
  sx: number;
  sy: number;
}

interface RectBox {
  top: number;
  left: number;
  width: number;
  height: number;
}

type GuideStep =
  | 'dblclick_canvas' // Step 1+2: 1 card on canvas -> prompt double-click canvas
  | 'editor_typing' // Step 3a: CapsuleEditorCard opened -> loading + typewriter auto-fill
  | 'editor_save' // Step 3b: Typewriter finished -> highlight Save button
  | 'connect_cards' // Step 4a: 2nd card saved -> prompt drag link between cards
  | 'pick_relation' // Step 4b: Link dropped -> RelationWordPopover open -> pick relation word
  | 'auto_adding' // Step 5: Automatically add remaining 2 cards
  | 'click_ai_link' // Step 6: Highlight 「AI 关联」 button
  | 'click_generate'; // Step 7: Highlight 「生成文章」 button -> article shown -> guide ends

function findVisibleButtonByText(keyword: string, root: ParentNode = document): HTMLElement | null {
  const buttons = Array.from(root.querySelectorAll<HTMLElement>('button'));
  return (
    buttons.find((el) => {
      const text = (el.innerText || el.textContent || '').trim();
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && text.includes(keyword);
    }) ?? null
  );
}

/** Strictly find ONLY RelationWordPopover (never the bottom-left zoom bar which also uses .glass-surface) */
function findRelationPopover(): HTMLElement | null {
  const customInput = document.querySelector<HTMLElement>('input[placeholder="自定义（1~12 字）"]');
  if (customInput) {
    return customInput.closest<HTMLElement>('.glass-surface');
  }
  const glassNodes = Array.from(document.querySelectorAll<HTMLElement>('.glass-surface'));
  return glassNodes.find((el) => Boolean(el.querySelector('form'))) ?? null;
}

/** Find all visible capsule card bounding boxes on LogicCanvas */
function findAllCanvasCardRects(): DOMRect[] {
  const cards = Array.from(document.querySelectorAll<HTMLElement>('main div.group')).filter((el) => {
    const hasAnchor = Boolean(el.querySelector('button[aria-label="向右连线"]'));
    if (!hasAnchor) return false;
    const r = el.getBoundingClientRect();
    return r.width > 80 && r.height > 40;
  });
  return cards.map((c) => c.getBoundingClientRect());
}

/** Find the visible dot-grid canvas area (excludes sidebar, top toolbar, and right workbench) */
function findCanvasViewportRect(): DOMRect | null {
  const canvasEl = document.querySelector<HTMLElement>('main .canvas-dot-grid');
  if (canvasEl) {
    const r = canvasEl.getBoundingClientRect();
    if (r.width > 120 && r.height > 120) return r;
  }
  const mainEl = document.querySelector<HTMLElement>('main');
  return mainEl ? mainEl.getBoundingClientRect() : null;
}

function setReactTextareaValue(el: HTMLTextAreaElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(
    window.HTMLTextAreaElement.prototype,
    'value'
  )?.set;
  if (setter) {
    setter.call(el, value);
  } else {
    el.value = value;
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

function padRect(r: DOMRect, pad: number, vw: number, vh: number): RectBox {
  const left = Math.max(4, Math.floor(r.left - pad));
  const top = Math.max(4, Math.floor(r.top - pad));
  const right = Math.min(vw - 4, Math.ceil(r.right + pad));
  const bottom = Math.min(vh - 4, Math.ceil(r.bottom + pad));
  return {
    top,
    left,
    width: Math.max(24, right - left),
    height: Math.max(24, bottom - top),
  };
}

/**
 * Dynamically computes tooltip position beside the target cutout using the actual
 * measured tooltip dimensions and live viewport bounds — guaranteed zero overlap.
 */
function computeTooltipPosition(
  rect: RectBox,
  vw: number,
  vh: number,
  tipW: number,
  tipH: number,
  preferred: 'bottom' | 'right' | 'top' | 'left' = 'bottom'
): { top: number; left: number } {
  const gap = 16;
  const margin = 12;

  const fitsBottom = rect.top + rect.height + gap + tipH + margin <= vh;
  const fitsTop = rect.top - gap - tipH - margin >= 0;
  const fitsRight = rect.left + rect.width + gap + tipW + margin <= vw;
  const fitsLeft = rect.left - gap - tipW - margin >= 0;

  const placeOrder: Array<'bottom' | 'right' | 'top' | 'left'> =
    preferred === 'right'
      ? ['right', 'bottom', 'left', 'top']
      : preferred === 'top'
        ? ['top', 'bottom', 'right', 'left']
        : preferred === 'left'
          ? ['left', 'right', 'bottom', 'top']
          : ['bottom', 'top', 'right', 'left'];

  for (const side of placeOrder) {
    if (side === 'bottom' && fitsBottom) {
      return {
        top: rect.top + rect.height + gap,
        left: Math.max(margin, Math.min(vw - tipW - margin, rect.left + rect.width / 2 - tipW / 2)),
      };
    }
    if (side === 'top' && fitsTop) {
      return {
        top: rect.top - gap - tipH,
        left: Math.max(margin, Math.min(vw - tipW - margin, rect.left + rect.width / 2 - tipW / 2)),
      };
    }
    if (side === 'right' && fitsRight) {
      return {
        top: Math.max(margin, Math.min(vh - tipH - margin, rect.top + rect.height / 2 - tipH / 2)),
        left: rect.left + rect.width + gap,
      };
    }
    if (side === 'left' && fitsLeft) {
      return {
        top: Math.max(margin, Math.min(vh - tipH - margin, rect.top + rect.height / 2 - tipH / 2)),
        left: rect.left - gap - tipW,
      };
    }
  }

  // Fallback inside viewport without overlapping target vertically if possible
  const topFallback =
    rect.top > vh - (rect.top + rect.height)
      ? Math.max(margin, rect.top - gap - tipH)
      : Math.min(vh - tipH - margin, rect.top + rect.height + gap);
  return {
    top: topFallback,
    left: Math.max(margin, Math.min(vw - tipW - margin, rect.left + rect.width / 2 - tipW / 2)),
  };
}

/**
 * Shared 7-step semi-transparent spotlight onboarding guide for both Mac App and Web Demo.
 * - 4-panel semi-transparent dim mask keeps surroundings visible yet clearly dimmed
 * - Target cutout is 100% open & clickable (no event obstruction)
 * - Every highlight & tooltip is dynamically calculated from live DOM bounding rects
 *   and re-measured on window resize / layout shifts (zero hardcoded screen coordinates)
 */
export const OnboardingGuide: React.FC<OnboardingGuideProps> = ({
  store,
  topicId,
  active,
  demoMotion = false,
  onDismiss,
}) => {
  const { state } = store;

  const [step, setStep] = useState<GuideStep>('dblclick_canvas');
  const [typingPhase, setTypingPhase] = useState<'idle' | 'loading' | 'typing' | 'done'>('idle');
  const [spotlight, setSpotlight] = useState<RectBox | null>(null);
  const [connectArc, setConnectArc] = useState<ConnectArcHint | null>(null);
  const [beatActive, setBeatActive] = useState(false);
  const [viewport, setViewport] = useState(() => ({
    vw: typeof window !== 'undefined' ? window.innerWidth : 1440,
    vh: typeof window !== 'undefined' ? window.innerHeight : 900,
  }));

  const tooltipRef = useRef<HTMLDivElement>(null);
  const [tipSize, setTipSize] = useState({ w: 268, h: 88 });

  const autoAddStartedRef = useRef(false);
  const typingStartedRef = useRef(false);
  const relationPopoverSeenRef = useRef(false);
  const beatPendingRef = useRef(false);
  const beatTimerRef = useRef<number | null>(null);
  const storeRef = useRef(store);
  storeRef.current = store;

  const clearBeat = () => {
    beatPendingRef.current = false;
    if (beatTimerRef.current) {
      window.clearTimeout(beatTimerRef.current);
      beatTimerRef.current = null;
    }
    setBeatActive(false);
  };

  /** Pause briefly with full-brightness canvas so users clearly witness each step's visual result */
  const advanceStep = (next: GuideStep, beatMs: number) => {
    if (!demoMotion || beatMs <= 0) {
      setStep(next);
      return;
    }
    if (beatPendingRef.current) return;
    beatPendingRef.current = true;
    setBeatActive(true);
    beatTimerRef.current = window.setTimeout(() => {
      beatPendingRef.current = false;
      beatTimerRef.current = null;
      setBeatActive(false);
      setStep(next);
    }, beatMs);
  };

  // Reset internal onboarding machine whenever re-activated
  useEffect(() => {
    if (active) {
      clearBeat();
      setStep('dblclick_canvas');
      setTypingPhase('idle');
      setConnectArc(null);
      autoAddStartedRef.current = false;
      typingStartedRef.current = false;
      relationPopoverSeenRef.current = false;
    } else {
      clearBeat();
    }
    return () => {
      if (beatTimerRef.current) {
        window.clearTimeout(beatTimerRef.current);
        beatTimerRef.current = null;
      }
    };
  }, [active, topicId]);

  const activeTopicId = topicId ?? state.activeTopicId;

  const mainCaps = state.capsules.filter(
    (c) => c.topic_id === activeTopicId && c.status === 'ACTIVE' && !c.is_folded_origin
  );
  const mainLinks = state.links.filter(
    (l) => l.topic_id === activeTopicId && l.confirm_status !== 'DISCONNECTED'
  );
  const mainDoc = state.articleDocs.find((d) => d.topic_id === activeTopicId);
  const hasArticle = Boolean(mainDoc && mainDoc.plain_markdown.trim().length > 0);

  // Measure actual tooltip size dynamically whenever step text changes
  useEffect(() => {
    const el = tooltipRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      setTipSize((prev) =>
        Math.abs(prev.w - r.width) > 1 || Math.abs(prev.h - r.height) > 1
          ? { w: Math.ceil(r.width), h: Math.ceil(r.height) }
          : prev
      );
    }
  }, [step, typingPhase, viewport.vw, viewport.vh]);

  // Toggle permanent magnetic anchor visibility during Step 4
  useEffect(() => {
    const show = active && step === 'connect_cards';
    document.body.classList.toggle('guide-show-anchors', show);
    return () => {
      document.body.classList.remove('guide-show-anchors');
    };
  }, [active, step]);

  // If BYOK overlay pops up on Mac (e.g. user hasn't configured an API key yet), gracefully end guide so modal isn't dimmed
  useEffect(() => {
    if (active && state.byokOverlayOpen) {
      onDismiss();
    }
  }, [active, state.byokOverlayOpen, onDismiss]);

  // Step 3: Loading animation -> Typewriter auto-fill when CapsuleEditorCard opens
  useEffect(() => {
    if (!active || step !== 'editor_typing') return;
    if (typingStartedRef.current) return;
    typingStartedRef.current = true;

    let cancelled = false;
    setTypingPhase('loading');

    let typeTimer: number | null = null;
    const startTimer = window.setTimeout(() => {
      if (cancelled) return;
      const textarea = document.querySelector<HTMLTextAreaElement>(
        '.capsule-focus-shell textarea[placeholder="写下这条灵感…"]'
      );
      if (!textarea) {
        typingStartedRef.current = false;
        setStep('dblclick_canvas');
        return;
      }

      setTypingPhase('typing');
      const chars = Array.from(ONBOARDING_CARD_2_TEXT);
      let idx = 0;

      typeTimer = window.setInterval(() => {
        if (cancelled) return;
        const liveTextarea = document.querySelector<HTMLTextAreaElement>(
          '.capsule-focus-shell textarea[placeholder="写下这条灵感…"]'
        );
        if (!liveTextarea) {
          if (typeTimer) window.clearInterval(typeTimer);
          typingStartedRef.current = false;
          setStep('dblclick_canvas');
          return;
        }
        idx += 1;
        setReactTextareaValue(liveTextarea, chars.slice(0, idx).join(''));
        if (idx >= chars.length) {
          if (typeTimer) window.clearInterval(typeTimer);
          setTypingPhase('done');
          if (demoMotion) {
            window.setTimeout(() => {
              if (!cancelled) setStep('editor_save');
            }, 220);
          } else {
            setStep('editor_save');
          }
        }
      }, 26);
    }, 420);

    return () => {
      cancelled = true;
      window.clearTimeout(startTimer);
      if (typeTimer) window.clearInterval(typeTimer);
    };
  }, [active, step, demoMotion]);

  // Step 5: Automatically insert remaining 2 cards (zero manual creation), then advance to Step 6
  useEffect(() => {
    if (!active || step !== 'auto_adding' || !activeTopicId) return;
    if (autoAddStartedRef.current) return;
    autoAddStartedRef.current = true;

    let cancelled = false;
    const run = async () => {
      await new Promise((r) => window.setTimeout(r, demoMotion ? 320 : 240));
      if (cancelled) return;
      for (const card of ONBOARDING_AUTO_CARDS) {
        if (cancelled) return;
        await storeRef.current.createCapsule({
          topic_id: activeTopicId,
          raw_content: card.raw_content,
          tag_names: card.tag_names,
          source_type: 'CANVAS',
          pos_x: card.pos_x,
          pos_y: card.pos_y,
        });
        await new Promise((r) => window.setTimeout(r, demoMotion ? 520 : 340));
      }
      if (cancelled) return;
      window.setTimeout(() => {
        document.querySelector<HTMLButtonElement>('button[aria-label="适配视图"]')?.click();
      }, 120);
      await new Promise((r) => window.setTimeout(r, demoMotion ? 740 : 540));
      if (!cancelled) {
        setStep('click_ai_link');
      }
    };
    void run();

    return () => {
      cancelled = true;
    };
  }, [active, step, activeTopicId, demoMotion]);

  // Dynamic live DOM tracking + ResizeObserver + window resize recomputation
  useEffect(() => {
    if (!active) {
      setSpotlight(null);
      return;
    }

    const computeSpotlight = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      setViewport((prev) => (prev.vw === vw && prev.vh === vh ? prev : { vw, vh }));

      const editorShell = document.querySelector<HTMLElement>('.capsule-focus-shell');
      const editorTextarea = editorShell?.querySelector<HTMLTextAreaElement>(
        'textarea[placeholder="写下这条灵感…"]'
      );
      const relPopover = findRelationPopover();

      // 1) State transitions driven by real user interaction
      if (!beatPendingRef.current) {
        if (step === 'dblclick_canvas') {
          if (mainCaps.length >= 2) {
            advanceStep('connect_cards', 480);
            return;
          }
          if (editorTextarea) {
            typingStartedRef.current = false;
            setStep('editor_typing');
            return;
          }
        } else if (step === 'editor_save') {
          if (mainCaps.length >= 2) {
            advanceStep('connect_cards', 480);
            return;
          }
          if (!editorTextarea) {
            typingStartedRef.current = false;
            setTypingPhase('idle');
            setStep('dblclick_canvas');
            return;
          }
        } else if (step === 'connect_cards') {
          if (mainLinks.length >= 1) {
            if (relPopover) {
              relationPopoverSeenRef.current = true;
            }
            setConnectArc(null);
            setStep('pick_relation');
            return;
          }
        } else if (step === 'pick_relation') {
          if (relPopover) {
            relationPopoverSeenRef.current = true;
          } else if (
            mainLinks.length >= 1 &&
            (relationPopoverSeenRef.current || mainLinks[0].relation_label.trim().length > 0)
          ) {
            advanceStep('auto_adding', 520);
            return;
          }
        } else if (step === 'click_ai_link') {
          if (mainLinks.length >= 3 && !state.aiBusyKind) {
            window.setTimeout(() => {
              document.querySelector<HTMLButtonElement>('button[aria-label="适配视图"]')?.click();
            }, demoMotion ? 500 : 120);
            advanceStep('click_generate', 1050);
            return;
          }
        } else if (step === 'click_generate') {
          if (hasArticle && !state.aiBusyKind) {
            onDismiss();
            return;
          }
        }
      }

      // 2) Dynamically compute spotlight cutout from actual DOM element positions & sizes
      const canvasRect = findCanvasViewportRect();

      if (step === 'dblclick_canvas') {
        const cardRects = findAllCanvasCardRects();
        const card1 = cardRects[0];
        if (canvasRect) {
          // Tighten Step 1 highlight directly to the exact clickable 「双击这里」 pill target
          const pillW = 112;
          const pillH = 38;
          const availRight = card1 ? canvasRect.right - card1.right - 24 : canvasRect.width * 0.45;
          const availBelow = card1 ? canvasRect.bottom - card1.bottom - 24 : canvasRect.height * 0.45;

          if (card1 && availRight >= pillW + 24) {
            const left = Math.round(
              Math.min(canvasRect.right - pillW - 16, card1.right + Math.min(56, Math.max(24, (availRight - pillW) / 2)))
            );
            const top = Math.round(
              Math.max(
                canvasRect.top + 16,
                Math.min(canvasRect.bottom - pillH - 16, card1.top + (card1.height - pillH) / 2)
              )
            );
            setSpotlight({ left, top, width: pillW, height: pillH });
          } else if (card1 && availBelow >= pillH + 28) {
            const left = Math.round(
              Math.max(
                canvasRect.left + 16,
                Math.min(canvasRect.right - pillW - 16, card1.left + (card1.width - pillW) / 2)
              )
            );
            const top = Math.round(Math.min(canvasRect.bottom - pillH - 16, card1.bottom + 24));
            setSpotlight({ left, top, width: pillW, height: pillH });
          } else {
            setSpotlight({
              left: Math.round(canvasRect.left + (canvasRect.width - pillW) / 2),
              top: Math.round(canvasRect.top + (canvasRect.height - pillH) / 2),
              width: pillW,
              height: pillH,
            });
          }
        }
      } else if (step === 'editor_typing') {
        if (editorShell) {
          setSpotlight(padRect(editorShell.getBoundingClientRect(), 2, vw, vh));
        }
      } else if (step === 'editor_save') {
        const saveBtn =
          (editorShell ? findVisibleButtonByText('保存', editorShell) : null) ??
          findVisibleButtonByText('保存');
        if (saveBtn) {
          // 2px pad matches the 2px border-box highlight frame so inner edge hugs exact clickable button bounds
          setSpotlight(padRect(saveBtn.getBoundingClientRect(), 2, vw, vh));
        }
      } else if (step === 'connect_cards') {
        const cardRects = findAllCanvasCardRects();
        if (cardRects.length >= 2) {
          // 10px pad tightly covers the 8px magnetic link anchor dots without excess dead space
          const pad = 10;
          const left = Math.max(4, Math.floor(Math.min(...cardRects.map((r) => r.left)) - pad));
          const top = Math.max(4, Math.floor(Math.min(...cardRects.map((r) => r.top)) - pad));
          const right = Math.min(vw - 4, Math.ceil(Math.max(...cardRects.map((r) => r.right)) + pad));
          const bottom = Math.min(vh - 4, Math.ceil(Math.max(...cardRects.map((r) => r.bottom)) + pad));
          setSpotlight({ top, left, width: Math.max(48, right - left), height: Math.max(48, bottom - top) });

          if (demoMotion) {
            const [a, b] = cardRects;
            const c1 = a.left <= b.left ? a : b;
            const c2 = a.left <= b.left ? b : a;
            let sx: number;
            let sy: number;
            let ex: number;
            let ey: number;
            let cx: number;
            let cy: number;
            if (c2.left >= c1.right - 24) {
              // Horizontal pair: arc gently from c1 right anchor to c2 left edge
              sx = c1.right;
              sy = c1.top + c1.height / 2;
              ex = c2.left - 8;
              ey = c2.top + c2.height / 2;
              cx = (sx + ex) / 2;
              cy = Math.min(sy, ey) - 24;
            } else {
              // Vertical pair: arc gently from top card bottom anchor to lower card top edge
              const upper = a.top <= b.top ? a : b;
              const lower = a.top <= b.top ? b : a;
              sx = upper.left + upper.width / 2;
              sy = upper.bottom;
              ex = lower.left + lower.width / 2;
              ey = lower.top - 8;
              cx = Math.max(sx, ex) + 26;
              cy = (sy + ey) / 2;
            }
            const nextD = `M ${Math.round(sx)} ${Math.round(sy)} Q ${Math.round(cx)} ${Math.round(cy)} ${Math.round(ex)} ${Math.round(ey)}`;
            setConnectArc((prev) =>
              prev && prev.d === nextD ? prev : { d: nextD, sx: Math.round(sx), sy: Math.round(sy) }
            );
          }
        } else if (cardRects.length === 1) {
          setSpotlight(padRect(cardRects[0], 10, vw, vh));
          setConnectArc(null);
        }
      } else if (step === 'pick_relation') {
        setConnectArc(null);
        if (relPopover) {
          setSpotlight(padRect(relPopover.getBoundingClientRect(), 2, vw, vh));
        }
      } else if (step === 'auto_adding') {
        setConnectArc(null);
        if (canvasRect) {
          setSpotlight(padRect(canvasRect, -8, vw, vh));
        }
      } else if (step === 'click_ai_link') {
        setConnectArc(null);
        const btn = findVisibleButtonByText('AI 关联');
        if (btn) {
          setSpotlight(padRect(btn.getBoundingClientRect(), 2, vw, vh));
        }
      } else if (step === 'click_generate') {
        setConnectArc(null);
        const btn = findVisibleButtonByText('生成文章');
        if (btn) {
          setSpotlight(padRect(btn.getBoundingClientRect(), 2, vw, vh));
        }
      }
    };

    computeSpotlight();

    const onResize = () => window.requestAnimationFrame(computeSpotlight);
    window.addEventListener('resize', onResize);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => window.requestAnimationFrame(computeSpotlight));
      const mainEl = document.querySelector('main');
      if (mainEl) ro.observe(mainEl);
      ro.observe(document.body);
    }

    const timer = window.setInterval(computeSpotlight, 90);
    return () => {
      window.removeEventListener('resize', onResize);
      ro?.disconnect();
      window.clearInterval(timer);
    };
  }, [active, step, mainCaps.length, mainLinks.length, hasArticle, state.aiBusyKind, onDismiss]);

  if (!active || !spotlight) return null;

  const { vw, vh } = viewport;
  const topH = Math.max(0, spotlight.top);
  const bottomTop = Math.min(vh, spotlight.top + spotlight.height);
  const bottomH = Math.max(0, vh - bottomTop);
  const leftW = Math.max(0, spotlight.left);
  const rightLeft = Math.min(vw, spotlight.left + spotlight.width);
  const rightW = Math.max(0, vw - rightLeft);

  const stepMeta: Record<
    GuideStep,
    { num: string; text: string; preferred: 'bottom' | 'right' | 'top' | 'left' }
  > = {
    dblclick_canvas: {
      num: '1 / 6',
      text: '双击高亮画布空白处，新建第二张灵感卡片',
      preferred: 'bottom',
    },
    editor_typing: {
      num: '2 / 6',
      text: typingPhase === 'loading' ? '正在唤起灵感胶囊…' : '正在自动填入灵感文本…',
      preferred: 'bottom',
    },
    editor_save: {
      num: '2 / 6',
      text: '点击「保存」把卡片贴上画布',
      preferred: 'bottom',
    },
    connect_cards: {
      num: '3 / 6',
      text: '按住卡片边缘圆点，拖到另一张卡片完成连线',
      preferred: 'bottom',
    },
    pick_relation: {
      num: '3 / 6',
      text: '点选关联词或输入自定义内容，再点击「确定」',
      preferred: 'bottom',
    },
    auto_adding: {
      num: '4 / 6',
      text: '正在为你自动补充其余两张灵感卡片…',
      preferred: 'top',
    },
    click_ai_link: {
      num: '5 / 6',
      text: '点击「AI 关联」，自动建立其余卡片的逻辑关系',
      preferred: 'bottom',
    },
    click_generate: {
      num: '6 / 6',
      text: '点击「生成文章」，将逻辑图谱写成完整文章',
      preferred: 'bottom',
    },
  };

  const meta = stepMeta[step];
  const tipPos = computeTooltipPosition(spotlight, vw, vh, tipSize.w, tipSize.h, meta.preferred);
  const dimBg = 'rgba(15, 23, 42, 0.42)';

  const frameRadiusClass =
    step === 'dblclick_canvas' || step === 'editor_save' || step === 'click_ai_link' || step === 'click_generate'
      ? 'rounded-xl'
      : 'rounded-2xl';

  // During Web Demo result-reveal beats or active AI choreography, step the dim mask back so the canvas shines unobstructed
  const revealPaused = demoMotion && (beatActive || Boolean(state.aiBusyKind));

  return (
    <>
      {/* 4-Panel Semi-Transparent Dim Backdrop: dims surroundings while leaving target 100% open & clickable */}
      <div
        aria-hidden="true"
        className={`fixed left-0 top-0 z-40 ${demoMotion ? 'transition-opacity duration-200' : ''} ${revealPaused ? 'pointer-events-none opacity-0' : 'opacity-100'}`}
        style={{ width: vw, height: topH, backgroundColor: dimBg }}
      />
      <div
        aria-hidden="true"
        className={`fixed left-0 z-40 ${demoMotion ? 'transition-opacity duration-200' : ''} ${revealPaused ? 'pointer-events-none opacity-0' : 'opacity-100'}`}
        style={{ top: bottomTop, width: vw, height: bottomH, backgroundColor: dimBg }}
      />
      <div
        aria-hidden="true"
        className={`fixed left-0 z-40 ${demoMotion ? 'transition-opacity duration-200' : ''} ${revealPaused ? 'pointer-events-none opacity-0' : 'opacity-100'}`}
        style={{ top: topH, width: leftW, height: spotlight.height, backgroundColor: dimBg }}
      />
      <div
        aria-hidden="true"
        className={`fixed z-40 ${demoMotion ? 'transition-opacity duration-200' : ''} ${revealPaused ? 'pointer-events-none opacity-0' : 'opacity-100'}`}
        style={{
          top: topH,
          left: rightLeft,
          width: rightW,
          height: spotlight.height,
          backgroundColor: dimBg,
        }}
      />

      {/* Web Demo Step 4: Non-blocking flowing dashed Bezier arc cue from Card #1 anchor toward Card #2 */}
      {demoMotion && !revealPaused && step === 'connect_cards' && connectArc && (
        <svg
          aria-hidden="true"
          width={vw}
          height={vh}
          className="pointer-events-none fixed inset-0 z-40 overflow-visible"
        >
          <defs>
            <marker
              id="guide-arc-arrow"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6.5"
              markerHeight="6.5"
              orient="auto"
            >
              <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--accent)" />
            </marker>
          </defs>
          <circle
            cx={connectArc.sx}
            cy={connectArc.sy}
            r={8}
            fill="none"
            stroke="var(--accent)"
            strokeWidth={2}
            className="demo-arc-anchor-pulse"
          />
          <path
            d={connectArc.d}
            fill="none"
            stroke="var(--accent)"
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeDasharray="6 6"
            markerEnd="url(#guide-arc-arrow)"
            className="demo-arc-flow"
          />
        </svg>
      )}

      {/* Crisp Non-Blocking Highlight Frame tightly hugging Target Cutout */}
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed z-40 ${frameRadiusClass} ${demoMotion ? 'transition-opacity duration-200' : ''} ${revealPaused ? 'opacity-0' : 'opacity-100'}`}
        style={{
          top: spotlight.top,
          left: spotlight.left,
          width: spotlight.width,
          height: spotlight.height,
          border: '2px solid var(--accent)',
          boxShadow: '0 0 0 2px rgba(15, 118, 110, 0.16)',
        }}
      >
        {step === 'dblclick_canvas' && (
          <div className="pointer-events-none relative h-full w-full">
            <span
              className="guide-ripple-ring absolute left-1/2 top-1/2 h-9 w-24 rounded-xl border-2"
              style={{ borderColor: 'var(--accent)' }}
            />
            <span
              className="guide-ripple-ring absolute left-1/2 top-1/2 h-9 w-24 rounded-xl border-2"
              style={{ borderColor: 'var(--accent)', animationDelay: '0.45s' }}
            />
            <span
              className="absolute inset-[2px] inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[9px] text-xs font-medium shadow-sm"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
            >
              <MousePointerClick className="h-3.5 w-3.5" />
              双击这里
            </span>
          </div>
        )}
      </div>

      {/* Floating Tooltip Bubble dynamically anchored next to target (never covers or blocks clicks) */}
      {!revealPaused && (
        <div
          key={demoMotion ? step : 'static'}
          ref={tooltipRef}
          role="dialog"
          aria-label="新手引导提示"
          className={`fixed z-50 w-[268px] max-w-[calc(100vw-24px)] rounded-xl border px-3.5 py-3 shadow-lg ${demoMotion ? 'demo-guide-tooltip-in' : ''}`}
          style={{
            top: tipPos.top,
            left: tipPos.left,
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-strong)',
            color: 'var(--text-primary)',
          }}
        >
          <div className="flex items-start gap-2">
            {(step === 'editor_typing' || step === 'auto_adding') && (
              <Loader2
                className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin"
                style={{ color: 'var(--accent)' }}
              />
            )}
            <p className="text-[13px] font-medium leading-snug">{meta.text}</p>
          </div>

          <div className="mt-2.5 flex items-center justify-between text-[11px]">
            <span className="font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
              {meta.num}
            </span>
            <button
              type="button"
              onClick={onDismiss}
              className="cursor-pointer transition-opacity hover:opacity-75"
              style={{ color: 'var(--text-muted)' }}
            >
              跳过指引
            </button>
          </div>
        </div>
      )}
    </>
  );
};
