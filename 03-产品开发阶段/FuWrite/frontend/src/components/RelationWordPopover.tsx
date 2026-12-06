import React, { useEffect, useRef, useState } from 'react';
import type { Link, RelWord } from '../types/domain';
import { playSound } from '../utils/sound';

interface RelationWordPopoverProps {
  link: Link;
  x: number;
  y: number;
  relWords: RelWord[];
  soundEnabled: boolean;
  onSelect: (label: string, isCustom: boolean) => Promise<void>;
  onClose: () => void;
}

/**
 * F003/F004 Relation Word Popover:
 * - Single-click any preset option above to select it immediately (no double-click needed)
 * - Typing into the custom input automatically hides preset options above (clearing brings them back)
 * - Single global「确定」button confirms either the custom input or the selected preset option
 */
export const RelationWordPopover: React.FC<RelationWordPopoverProps> = ({
  link,
  x,
  y,
  relWords,
  soundEnabled,
  onSelect,
  onClose,
}) => {
  const [selectedPreset, setSelectedPreset] = useState<string>(
    link.is_custom_word ? '' : link.relation_label
  );
  const [customDraft, setCustomDraft] = useState<string>(
    link.is_custom_word ? link.relation_label : ''
  );
  const [shaking, setShaking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const hasCustomInput = customDraft.length > 0;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    if (hasCustomInput) {
      const trimmed = customDraft.trim();
      const len = [...trimmed].length;
      if (len < 1 || len > 12) {
        setErrorMsg('长度须为 1~12 字');
        setShaking(true);
        playSound('shake', soundEnabled);
        window.setTimeout(() => setShaking(false), 260);
        return;
      }
      setSubmitting(true);
      try {
        await onSelect(trimmed, true);
        onClose();
      } catch {
        setShaking(true);
        playSound('shake', soundEnabled);
        window.setTimeout(() => setShaking(false), 260);
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Confirm currently selected preset option (including '' for 「空」)
    setSubmitting(true);
    try {
      await onSelect(selectedPreset, false);
      onClose();
    } catch {
      setShaking(true);
      playSound('shake', soundEnabled);
      window.setTimeout(() => setShaking(false), 260);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      style={{
        left: x,
        top: y,
        borderColor: 'var(--border-strong)',
        boxShadow: 'var(--shadow-float)',
      }}
      className={`glass-surface anim-pop-in pointer-events-auto absolute z-40 w-[212px] -translate-x-1/2 translate-y-2 rounded-[14px] border p-2 ${shaking ? 'anim-shake' : ''}`}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Preset options: automatically hide when user types custom content */}
      {!hasCustomInput && (
        <div className="mb-2 flex flex-wrap gap-1 border-b pb-2" style={{ borderColor: 'var(--border-hairline)' }}>
          <button
            type="button"
            aria-pressed={selectedPreset === ''}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={() => {
              setSelectedPreset('');
              setErrorMsg(null);
            }}
            className="cursor-pointer whitespace-nowrap shrink-0 rounded-full px-2.5 py-1 text-[11.5px] transition-colors"
            style={{
              backgroundColor: selectedPreset === '' ? 'var(--accent)' : 'var(--bg-input)',
              color: selectedPreset === '' ? 'var(--text-on-accent)' : 'var(--text-primary)',
            }}
          >
            空
          </button>
          {relWords.map((w) => {
            const active = selectedPreset === w.label;
            return (
              <button
                key={w.word_id}
                type="button"
                aria-pressed={active}
                onMouseDown={(e) => e.stopPropagation()}
                onClick={() => {
                  setSelectedPreset(w.label);
                  setErrorMsg(null);
                }}
                className="cursor-pointer whitespace-nowrap shrink-0 rounded-full px-2.5 py-1 text-[11.5px] transition-colors"
                style={{
                  backgroundColor: active ? 'var(--accent)' : 'var(--bg-input)',
                  color: active ? 'var(--text-on-accent)' : 'var(--text-primary)',
                }}
              >
                {w.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Custom input + single global 「确定」 confirm button */}
      <form onSubmit={handleConfirm} className="flex items-center gap-1">
        <input
          ref={inputRef}
          type="text"
          value={customDraft}
          onChange={(e) => {
            setCustomDraft(e.target.value);
            if (errorMsg) setErrorMsg(null);
          }}
          placeholder="自定义（1~12 字）"
          className="no-focus-ring selectable-text min-w-0 flex-1 rounded-lg px-2 py-1 text-[11.5px] outline-none"
          style={{ backgroundColor: 'var(--bg-input)', color: 'var(--text-primary)' }}
        />
        <button
          type="submit"
          disabled={submitting}
          onMouseDown={(e) => e.stopPropagation()}
          className="cursor-pointer whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-medium disabled:opacity-60"
          style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
        >
          确定
        </button>
      </form>
      {errorMsg && (
        <p className="mt-1 text-[10.5px]" style={{ color: 'var(--danger)' }}>
          {errorMsg}
        </p>
      )}
    </div>
  );
};
