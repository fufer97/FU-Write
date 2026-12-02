import React, { useEffect, useRef, useState } from 'react';
import { Loader2, MousePointerClick } from 'lucide-react';
import type { useFuWriteStore } from '@fuwrite/store/useFuWriteStore';
import {
  DEMO_AUTO_CARDS,
  DEMO_CARD_2_TEXT,
  DEMO_MAIN_TOPIC_ID,
} from './bookSeed';

export const GITHUB_RELEASES_URL = 'https://github.com/fufer97/FU-Write/releases/latest';
export const GITHUB_REPO_URL = 'https://github.com/fufer97/FU-Write';

type StoreType = ReturnType<typeof useFuWriteStore>;

interface GuidedDirectorOverlayProps {
  store: StoreType;
  active: boolean;
  onDismiss: () => void;
}

interface RectBox {
  top: number;
  left: number;
  width: number;
  height: number;
}

type GuideStep =
  | 'dblclick_canvas' // Step 1+2: 1 card on canvas -> prompt double-click canvas
  | 'editor_typing' // Step 3a: CapsuleEditorCard opened -> loading + typewriter fill
  | 'editor_save' // Step 3b: Typewriter finished -> highlight Save button
  | 'connect_cards' // Step 4a: 2nd card saved -> prompt drag link between cards
  | 'pick_relation' // Step 4b: Link dropped -> RelationWordPopover open -> pick relation
  | 'auto_adding' // Step 5: Auto-insert remaining 2 cards
  | 'click_ai_link' // Step 6: Highlight AI 关联 button
  | 'click_generate'; // Step 7: Highlight 生成文章 button -> article ready -> guide ends

function findVisibleButtonByText(keyword: string): HTMLElement | null {
  const buttons = Array.from(document.querySelectorAll<HTMLElement>('button'));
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

/** Find all visible capsule card elements on LogicCanvas */
function findAllCanvasCardRects(): DOMRect[] {
  const cards = Array.from(document.querySelectorAll<HTMLElement>('main div.group')).filter((el) => {
    const hasAnchor = Boolean(el.querySelector('button[aria-label="向右连线"]'));
    if (!hasAnchor) return false;
    const r = el.getBoundingClientRect();
    return r.width > 80 && r.height > 40;
  });
  return cards.map((c) => c.getBoundingClientRect());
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

function computeTooltipPosition(
  rect: RectBox,
  vw: number,
  vh: number,
  preferred: 'bottom' | 'right' | 'top' | 'left' = 'bottom'
): { top: number; left: number } {
  const tipW = 272;
  const tipH = 92;
  const gap = 18;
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

  return {
    top: Math.max(margin, Math.min(vh - tipH - margin, rect.top + rect.height + gap)),
    left: Math.max(margin, Math.min(vw - tipW - margin, rect.left)),
  };
}

export const GuidedDirectorOverlay: React.FC<GuidedDirectorOverlayProps> = ({
  store,
  active,
  onDismiss,
}) => {
  const { state } = store;

  const [step, setStep] = useState<GuideStep>('dblclick_canvas');
  const [typingPhase, setTypingPhase] = useState<'idle' | 'loading' | 'typing' | 'done'>('idle');
  const [spotlight, setSpotlight] = useState<RectBox | null>(null);
  const [viewport, setViewport] = useState({ vw: window.innerWidth, vh: window.innerHeight });

  const autoAddStartedRef = useRef(false);
  const typingStartedRef = useRef(false);
  const relationPopoverSeenRef = useRef(false);
  const storeRef = useRef(store);
  storeRef.current = store;

  const mainCaps = state.capsules.filter(
    (c) => c.topic_id === DEMO_MAIN_TOPIC_ID && c.status === 'ACTIVE' && !c.is_folded_origin
  );
  const mainLinks = state.links.filter(
    (l) => l.topic_id === DEMO_MAIN_TOPIC_ID && l.confirm_status !== 'DISCONNECTED'
  );
  const mainDoc = state.articleDocs.find((d) => d.topic_id === DEMO_MAIN_TOPIC_ID);
  const hasArticle = Boolean(mainDoc && mainDoc.spans.length > 0);

  // Track viewport size
  useEffect(() => {
    const onResize = () => setViewport({ vw: window.innerWidth, vh: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Toggle permanent anchor visibility class during Step 4
  useEffect(() => {
    const show = active && step === 'connect_cards';
    document.body.classList.toggle('guide-show-anchors', show);
    return () => {
      document.body.classList.remove('guide-show-anchors');
    };
  }, [active, step]);

  // Step 3: Loading animation -> Typewriter effect when CapsuleEditorCard opens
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
      const chars = Array.from(DEMO_CARD_2_TEXT);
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
          setStep('editor_save');
        }
      }, 26);
    }, 420);

    return () => {
      cancelled = true;
      window.clearTimeout(startTimer);
      if (typeTimer) window.clearInterval(typeTimer);
    };
  }, [active, step]);

  // Step 5: Automatically insert remaining 2 cards (zero user input), then advance to Step 6
  useEffect(() => {
    if (!active || step !== 'auto_adding') return;
    if (autoAddStartedRef.current) return;
    autoAddStartedRef.current = true;

    let cancelled = false;
    const run = async () => {
      await new Promise((r) => window.setTimeout(r, 240));
      if (cancelled) return;
      for (const card of DEMO_AUTO_CARDS) {
        if (cancelled) return;
        await storeRef.current.createCapsule({
          topic_id: DEMO_MAIN_TOPIC_ID,
          raw_content: card.raw_content,
          tag_names: card.tag_names,
          source_type: 'CANVAS',
          pos_x: card.pos_x,
          pos_y: card.pos_y,
        });
        await new Promise((r) => window.setTimeout(r, 340));
      }
      if (cancelled) return;
      window.setTimeout(() => {
        document.querySelector<HTMLButtonElement>('button[aria-label="适配视图"]')?.click();
      }, 120);
      await new Promise((r) => window.setTimeout(r, 560));
      if (!cancelled) {
        setStep('click_ai_link');
      }
    };
    void run();

    return () => {
      cancelled = true;
    };
  }, [active, step]);

  // State-driven step transitions & pixel-exact live DOM spotlight tracking
  useEffect(() => {
    if (!active) {
      setSpotlight(null);
      return;
    }

    const tick = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const editorShell = document.querySelector<HTMLElement>('.capsule-focus-shell');
      const editorTextarea = editorShell?.querySelector<HTMLTextAreaElement>(
        'textarea[placeholder="写下这条灵感…"]'
      );
      const relPopover = findRelationPopover();

      // 1) Detect step transitions driven by real user actions
      if (step === 'dblclick_canvas') {
        if (mainCaps.length >= 2) {
          setStep('connect_cards');
          return;
        }
        if (editorTextarea) {
          typingStartedRef.current = false;
          setStep('editor_typing');
          return;
        }
      } else if (step === 'editor_save') {
        if (mainCaps.length >= 2) {
          setStep('connect_cards');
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
          setStep('auto_adding');
          return;
        }
      } else if (step === 'click_ai_link') {
        if (mainLinks.length >= 3 && !state.aiBusyKind) {
          window.setTimeout(() => {
            document.querySelector<HTMLButtonElement>('button[aria-label="适配视图"]')?.click();
          }, 120);
          setStep('click_generate');
          return;
        }
      } else if (step === 'click_generate') {
        if (hasArticle && !state.aiBusyKind) {
          onDismiss();
          return;
        }
      }

      // 2) Compute pixel-exact spotlight cutout rect (generous padding so zero edges clip)
      if (step === 'dblclick_canvas') {
        const cardRects = findAllCanvasCardRects();
        const card1Rect = cardRects[0];
        const mainEl = document.querySelector<HTMLElement>('main');
        const mainRect = mainEl?.getBoundingClientRect();
        if (card1Rect && mainRect) {
          const left = Math.min(card1Rect.right + 44, mainRect.right - 340);
          const top = Math.max(mainRect.top + 88, card1Rect.top - 8);
          setSpotlight({
            left: Math.max(mainRect.left + 20, Math.round(left)),
            top: Math.round(top),
            width: 300,
            height: 170,
          });
        } else if (mainRect) {
          setSpotlight({
            left: Math.round(mainRect.left + 380),
            top: Math.round(mainRect.top + 140),
            width: 300,
            height: 170,
          });
        }
      } else if (step === 'editor_typing') {
        if (editorShell) {
          setSpotlight(padRect(editorShell.getBoundingClientRect(), 14, vw, vh));
        }
      } else if (step === 'editor_save') {
        const saveBtn = findVisibleButtonByText('保存');
        if (saveBtn) {
          setSpotlight(padRect(saveBtn.getBoundingClientRect(), 10, vw, vh));
        }
      } else if (step === 'connect_cards') {
        const cardRects = findAllCanvasCardRects();
        if (cardRects.length >= 2) {
          const pad = 32;
          const left = Math.max(4, Math.floor(Math.min(...cardRects.map((r) => r.left)) - pad));
          const top = Math.max(4, Math.floor(Math.min(...cardRects.map((r) => r.top)) - pad));
          const right = Math.min(vw - 4, Math.ceil(Math.max(...cardRects.map((r) => r.right)) + pad));
          const bottom = Math.min(vh - 4, Math.ceil(Math.max(...cardRects.map((r) => r.bottom)) + pad));
          setSpotlight({ top, left, width: right - left, height: bottom - top });
        } else if (cardRects.length === 1) {
          setSpotlight(padRect(cardRects[0], 32, vw, vh));
        }
      } else if (step === 'pick_relation') {
        if (relPopover) {
          setSpotlight(padRect(relPopover.getBoundingClientRect(), 14, vw, vh));
        }
      } else if (step === 'auto_adding') {
        const mainEl = document.querySelector<HTMLElement>('main');
        const r = mainEl?.getBoundingClientRect();
        if (r) {
          setSpotlight({
            top: Math.round(r.top + 52),
            left: Math.round(r.left + 12),
            width: Math.max(300, Math.round(r.width - 260)),
            height: Math.max(240, Math.round(r.height - 64)),
          });
        }
      } else if (step === 'click_ai_link') {
        const btn = findVisibleButtonByText('AI 关联');
        if (btn) {
          setSpotlight(padRect(btn.getBoundingClientRect(), 10, vw, vh));
        }
      } else if (step === 'click_generate') {
        const btn = findVisibleButtonByText('生成文章');
        if (btn) {
          setSpotlight(padRect(btn.getBoundingClientRect(), 10, vw, vh));
        }
      }
    };

    tick();
    const timer = window.setInterval(tick, 90);
    return () => window.clearInterval(timer);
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
      text: '点选一个关联词，确认两张卡片的逻辑关系',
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
  const tipPos = computeTooltipPosition(spotlight, vw, vh, meta.preferred);
  const dimBg = 'rgba(15, 23, 42, 0.42)';

  return (
    <>
      {/* 4-Panel Semi-Transparent Backdrop (zero layout transition lag -> pixel-locked cutout!) */}
      <div
        aria-hidden="true"
        className="fixed left-0 top-0 z-40"
        style={{ width: vw, height: topH, backgroundColor: dimBg }}
      />
      <div
        aria-hidden="true"
        className="fixed left-0 z-40"
        style={{ top: bottomTop, width: vw, height: bottomH, backgroundColor: dimBg }}
      />
      <div
        aria-hidden="true"
        className="fixed left-0 z-40"
        style={{ top: topH, width: leftW, height: spotlight.height, backgroundColor: dimBg }}
      />
      <div
        aria-hidden="true"
        className="fixed z-40"
        style={{
          top: topH,
          left: rightLeft,
          width: rightW,
          height: spotlight.height,
          backgroundColor: dimBg,
        }}
      />

      {/* Crisp Non-Blocking Highlight Frame around Target Cutout */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed z-40 rounded-2xl"
        style={{
          top: spotlight.top,
          left: spotlight.left,
          width: spotlight.width,
          height: spotlight.height,
          border: '2px solid var(--accent)',
          boxShadow: '0 0 0 4px rgba(15, 118, 110, 0.16)',
        }}
      >
        {/* Step 2: Double-Click Animated Ripple Cue centered inside open canvas cutout */}
        {step === 'dblclick_canvas' && (
          <div className="pointer-events-none relative h-full w-full">
            <span
              className="guide-ripple-ring absolute left-1/2 top-1/2 h-10 w-10 rounded-full border-2"
              style={{ borderColor: 'var(--accent)' }}
            />
            <span
              className="guide-ripple-ring absolute left-1/2 top-1/2 h-10 w-10 rounded-full border-2"
              style={{ borderColor: 'var(--accent)', animationDelay: '0.45s' }}
            />
            <span
              className="absolute left-1/2 top-1/2 inline-flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium shadow-sm"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
            >
              <MousePointerClick className="h-3.5 w-3.5" />
              双击这里
            </span>
          </div>
        )}
      </div>

      {/* Floating Tooltip Bubble next to the target (never blocks target clicks) */}
      <div
        role="dialog"
        aria-label="新手引导提示"
        className="fixed z-50 w-[272px] rounded-xl border px-3.5 py-3 shadow-lg"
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
    </>
  );
};
