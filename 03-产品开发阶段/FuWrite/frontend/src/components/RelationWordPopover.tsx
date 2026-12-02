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
 * Automatically opens at link midpoint after manual link creation or via click/right-click.
 * Displays preset RelWords + custom 1~12 char input at bottom (does NOT pollute preset library).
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
  const [customDraft, setCustomDraft] = useState(link.is_custom_word ? link.relation_label : '');
  const [shaking, setShaking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const submitCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customDraft.trim();
    const len = [...trimmed].length;
    if (len < 1 || len > 12) {
      setErrorMsg('长度须为 1~12 字');
      setShaking(true);
      playSound('shake', soundEnabled);
      window.setTimeout(() => setShaking(false), 260);
      return;
    }
    try {
      await onSelect(trimmed, true);
      onClose();
    } catch {
      setShaking(true);
      playSound('shake', soundEnabled);
      window.setTimeout(() => setShaking(false), 260);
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
      className={`glass-surface anim-pop-in pointer-events-auto absolute z-40 w-[204px] -translate-x-1/2 translate-y-2 rounded-[14px] border p-2 ${shaking ? 'anim-shake' : ''}`}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex flex-wrap gap-1">
        <button
          type="button"
          onClick={async () => {
            await onSelect('', false);
            onClose();
          }}
          className="cursor-pointer whitespace-nowrap shrink-0 rounded-full px-2.5 py-1 text-[11.5px] transition-colors"
          style={{
            backgroundColor: link.relation_label === '' ? 'var(--accent)' : 'var(--bg-input)',
            color: link.relation_label === '' ? 'var(--text-on-accent)' : 'var(--text-primary)',
          }}
        >
          空
        </button>
        {relWords.map((w) => {
          const active = link.relation_label === w.label;
          return (
            <button
              key={w.word_id}
              type="button"
              onClick={async () => {
                await onSelect(w.label, false);
                onClose();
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

      <form onSubmit={submitCustom} className="mt-2 flex items-center gap-1 border-t pt-2" style={{ borderColor: 'var(--border-hairline)' }}>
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
          className="cursor-pointer whitespace-nowrap shrink-0 rounded-lg px-2 py-1 text-[11px] font-medium"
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
