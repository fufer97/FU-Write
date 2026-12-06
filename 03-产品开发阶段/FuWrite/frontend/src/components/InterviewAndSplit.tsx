import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Loader2, RefreshCw, Scissors, Send, Tag as TagIcon, X } from 'lucide-react';
import type {
  Capsule,
  GapMark,
  InterviewSession,
  SplitDraftItem,
  SplitPreview,
} from '../types/domain';
import { CANVAS_CARD_W } from './LinkLayer';
import { CopilotSprite } from './CopilotSprite';
import { playSound } from '../utils/sound';

// ---- GapMark Layer (w-max whitespace-nowrap shrink-0, never wraps) ----

interface GapMarkLayerProps {
  gaps: GapMark[];
  capsules: Capsule[];
  heightMap: Record<string, number>;
  readOnly: boolean;
  onStartInterviewFromGap: (gap: GapMark) => void;
  onDismissGap: (gapId: string) => void;
}

export const GapMarkLayer: React.FC<GapMarkLayerProps> = ({
  gaps,
  capsules,
  readOnly,
  onStartInterviewFromGap,
  onDismissGap,
}) => {
  if (gaps.length === 0) return null;
  const capMap = new Map(capsules.map((c) => [c.capsule_id, c]));

  return (
    <div className="pointer-events-none absolute top-0 left-0" style={{ zIndex: 18 }}>
      {gaps.map((gap) => {
        const first = capMap.get(gap.anchor_capsule_ids[0]);
        if (!first) return null;
        let x = first.pos_x + CANVAS_CARD_W / 2;
        let y = first.pos_y - 24;

        if (gap.anchor_type === 'BETWEEN_CAPSULES' && gap.anchor_capsule_ids.length >= 2) {
          const second = capMap.get(gap.anchor_capsule_ids[1]);
          if (second) {
            x = (first.pos_x + second.pos_x) / 2 + CANVAS_CARD_W / 2;
            y = (first.pos_y + second.pos_y) / 2 + 24;
          }
        }

        return (
          <div
            key={gap.gap_id}
            style={{
              left: x,
              top: y,
              backgroundColor: 'var(--ai-pill-bg)',
              borderColor: 'var(--ai-pill-border)',
              color: 'var(--ai-color)',
              boxShadow: 'var(--shadow-card)',
            }}
            onMouseDown={(e) => e.stopPropagation()}
            className="anim-pop-in group pointer-events-auto absolute flex w-max -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-full border px-2.5 py-1 text-[11.5px] font-medium"
          >
            <button
              type="button"
              disabled={readOnly}
              onClick={() => onStartInterviewFromGap(gap)}
              className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 disabled:cursor-default"
            >
              <CopilotSprite mood="curious" size={15} />
              <span>{gap.gap_summary}</span>
            </button>
            {!readOnly && (
              <button
                type="button"
                aria-label="忽略缺口"
                onClick={() => onDismissGap(gap.gap_id)}
                className="cursor-pointer rounded-full p-0.5 opacity-60 transition-opacity hover:opacity-100"
              >
                <X size={11} />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
};

// ---- Local Multi-turn Interview Bubble (308px, max 5 rounds, ask-only) ----

interface InterviewBubbleProps {
  session: InterviewSession;
  anchorCapsule?: Capsule;
  busy: boolean;
  soundEnabled: boolean;
  onSubmitAnswer: (answer: string) => Promise<void>;
  onSkipQuestion: () => Promise<void>;
  onClose: () => void;
}

export const InterviewBubble: React.FC<InterviewBubbleProps> = ({
  session,
  anchorCapsule,
  busy,
  soundEnabled,
  onSubmitAnswer,
  onSkipQuestion,
  onClose,
}) => {
  const [answer, setAnswer] = useState('');
  const [shaking, setShaking] = useState(false);

  const askingTurn = [...session.turns].reverse().find((t) => t.turn_status === 'ASKING');
  if (!askingTurn) return null;

  const left = anchorCapsule ? anchorCapsule.pos_x + CANVAS_CARD_W + 18 : 120;
  const top = anchorCapsule ? Math.max(24, anchorCapsule.pos_y - 10) : 120;

  const handleSend = async () => {
    const trimmed = answer.trim();
    if (!trimmed) {
      setShaking(true);
      playSound('shake', soundEnabled);
      window.setTimeout(() => setShaking(false), 260);
      return;
    }
    await onSubmitAnswer(trimmed);
    setAnswer('');
  };

  return (
    <div
      style={{
        left,
        top,
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--ai-pill-border)',
        boxShadow: 'var(--shadow-float)',
      }}
      onMouseDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      className={`capsule-focus-shell anim-pop-in pointer-events-auto absolute z-30 w-[308px] rounded-[20px] border p-3.5 ${shaking ? 'anim-shake' : ''}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <CopilotSprite mood={busy ? 'thinking' : 'curious'} size={18} />
          <span className="text-[11.5px] font-medium" style={{ color: 'var(--ai-color)' }}>
            第 {session.round_count} / 5 轮
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => void onSkipQuestion()}
            className="flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-lg px-2 py-0.5 text-[11px] hover:bg-[var(--bg-surface-hover)] disabled:opacity-50"
            style={{ color: 'var(--text-secondary)' }}
          >
            <RefreshCw size={11} />
            换一题
          </button>
          <button
            type="button"
            aria-label="关闭采访气泡"
            onClick={onClose}
            className="cursor-pointer rounded-lg p-1 hover:bg-[var(--bg-surface-hover)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={13} />
          </button>
        </div>
      </div>

      <p className="mt-2.5 text-[13px] leading-relaxed font-medium" style={{ color: 'var(--text-primary)' }}>
        {askingTurn.question_text}
      </p>

      <div className="mt-2.5 rounded-[12px] px-2.5 py-2" style={{ backgroundColor: 'var(--bg-input)' }}>
        <textarea
          rows={3}
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              e.preventDefault();
              void handleSend();
            } else if (e.key === 'Escape') {
              onClose();
            }
          }}
          placeholder="写下你的回答…"
          className="no-focus-ring selectable-text w-full resize-none bg-transparent text-[12.5px] leading-relaxed outline-none"
          style={{ color: 'var(--text-primary)' }}
        />
      </div>

      <div className="mt-2 flex justify-end">
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleSend()}
          className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 text-[11.5px] font-medium disabled:opacity-60"
          style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
        >
          {busy ? <Loader2 size={12} className="animate-spin" /> : <Send size={12} />}
          贴入画布 ⌘↩
        </button>
      </div>
    </div>
  );
};

// ---- Split Preview Modal (enforces >= 2 drafts, hides × at 2) ----

interface SplitPreviewModalProps {
  preview: SplitPreview | null;
  onConfirm: (parentCapsuleId: string, drafts: SplitDraftItem[]) => Promise<void>;
  onCancel: () => void;
}

export const SplitPreviewModal: React.FC<SplitPreviewModalProps> = ({
  preview,
  onConfirm,
  onCancel,
}) => {
  const [drafts, setDrafts] = useState<SplitDraftItem[]>([]);

  useEffect(() => {
    if (preview) setDrafts(preview.draft_items);
  }, [preview]);

  useEffect(() => {
    if (!preview) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [preview, onCancel]);

  if (!preview) return null;

  const updateText = (id: string, text: string) => {
    setDrafts((prev) => prev.map((d) => (d.id === id ? { ...d, suggested_text: text } : d)));
  };

  const removeDraft = (id: string) => {
    if (drafts.length <= 2) return;
    setDrafts((prev) => prev.filter((d) => d.id !== id));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[3px]"
      onMouseDown={onCancel}
    >
      <div
        className="anim-pop-in flex max-h-[80vh] w-[480px] flex-col overflow-hidden rounded-[20px] border"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
          boxShadow: 'var(--shadow-float)',
        }}
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="拆解长胶囊"
      >
        <div
          className="flex items-center justify-between border-b px-5 py-3.5"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <div className="flex items-center gap-2">
            <Scissors size={14} style={{ color: 'var(--accent)' }} />
            <span className="text-[13.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>
              拆解预览
            </span>
            <span className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
              {drafts.length} 条
            </span>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="关闭拆解预览"
            className="cursor-pointer rounded-lg p-1 hover:bg-[var(--bg-surface-hover)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={15} />
          </button>
        </div>

        <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
          {drafts.map((d, idx) => (
            <div
              key={d.id}
              className="rounded-[14px] border p-3"
              style={{ borderColor: 'var(--border-hairline)', backgroundColor: 'var(--bg-canvas)' }}
            >
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                  #{idx + 1}
                </span>
                {drafts.length > 2 && (
                  <button
                    type="button"
                    aria-label="移除该条草案"
                    onClick={() => removeDraft(d.id)}
                    className="cursor-pointer rounded p-0.5 opacity-60 hover:opacity-100"
                    style={{ color: 'var(--danger)' }}
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
              <textarea
                rows={2}
                value={d.suggested_text}
                onChange={(e) => updateText(d.id, e.target.value)}
                className="no-focus-ring selectable-text w-full resize-none rounded-[10px] p-2 text-[12.5px] leading-relaxed outline-none"
                style={{ backgroundColor: 'var(--bg-input)', color: 'var(--text-primary)' }}
              />
              {d.suggested_tags.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {d.suggested_tags.map((tg) => (
                    <span
                      key={tg}
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px]"
                      style={{ backgroundColor: 'var(--bg-tag)', color: 'var(--text-secondary)' }}
                    >
                      <TagIcon size={9.5} className="shrink-0 opacity-65" />
                      <span>{tg}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>

        <div
          className="flex items-center justify-end gap-2 border-t px-5 py-3"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <button
            type="button"
            onClick={onCancel}
            className="cursor-pointer whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 text-[12px] hover:bg-[var(--bg-surface-hover)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => void onConfirm(preview.parent_capsule_id, drafts)}
            className="cursor-pointer whitespace-nowrap shrink-0 rounded-lg px-3.5 py-1.5 text-[12px] font-medium"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
          >
            确认拆解
          </button>
        </div>
      </div>
    </div>
  );
};

// ---- Compact Folded Parent Origin Card (F007: preserves parent raw_content read-only without clutter) ----

interface FoldedOriginCardProps {
  capsule: Capsule;
  /** Current canvas zoom so screen-pixel drag deltas map to world coordinates */
  zoom?: number;
  readOnly?: boolean;
  /** Called once on mouse release with the final world position (persisted by the store) */
  onMoveEnd?: (x: number, y: number) => void;
}

/** The folded split remnant is a freely draggable card (never pinned to the canvas). */
export const FoldedOriginCard: React.FC<FoldedOriginCardProps> = ({
  capsule,
  zoom = 1,
  readOnly = false,
  onMoveEnd,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null);
  const movedRef = useRef(false);

  const x = dragPos?.x ?? capsule.pos_x;
  const y = dragPos?.y ?? capsule.pos_y;

  const handleMouseDown = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (readOnly || e.button !== 0) return;
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = capsule.pos_x;
    const origY = capsule.pos_y;
    const z = zoom || 1;
    movedRef.current = false;
    let lastX = origX;
    let lastY = origY;

    const onMove = (me: MouseEvent) => {
      const dx = (me.clientX - startX) / z;
      const dy = (me.clientY - startY) / z;
      if (!movedRef.current && Math.abs(dx) + Math.abs(dy) < 3) return;
      movedRef.current = true;
      lastX = Math.round(origX + dx);
      lastY = Math.round(origY + dy);
      setDragPos({ x: lastX, y: lastY });
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      if (movedRef.current) {
        onMoveEnd?.(lastX, lastY);
      }
      setDragPos(null);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <div
      style={{
        left: x,
        top: y,
        width: CANVAS_CARD_W,
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-hairline)',
        zIndex: dragPos ? 25 : undefined,
      }}
      onMouseDown={handleMouseDown}
      onDoubleClick={(e) => e.stopPropagation()}
      className={`pointer-events-auto absolute rounded-[14px] border border-dashed px-3 py-2 opacity-80 transition-opacity hover:opacity-100 ${
        readOnly ? 'cursor-default' : dragPos ? 'cursor-grabbing' : 'cursor-grab'
      }`}
    >
      <button
        type="button"
        onClick={() => {
          if (movedRef.current) {
            movedRef.current = false;
            return;
          }
          setExpanded((v) => !v);
        }}
        className="flex w-full items-center justify-between gap-2 text-[11.5px]"
        style={{ color: 'var(--text-muted)' }}
      >
        <span className="flex items-center gap-1 whitespace-nowrap">
          {expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          已拆解原件
        </span>
        <span className="truncate text-[10.5px] opacity-75">{capsule.char_count} 字</span>
      </button>
      {expanded && (
        <p
          className="selectable-text mt-2 border-t pt-2 text-[12px] leading-relaxed"
          style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
        >
          {capsule.raw_content}
        </p>
      )}
    </div>
  );
};
