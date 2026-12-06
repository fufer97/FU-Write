import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Tag as TagIcon, X } from 'lucide-react';
import type { Capsule, Tag } from '../types/domain';
import { playSound } from '../utils/sound';

export interface CapsuleEditorCardHandle {
  /** Blank-area click handler: empty (no content & no tags) -> discard/cancel; has content or tags -> save */
  handleBlankClick: () => void;
}

interface CapsuleEditorCardProps {
  initialContent?: string;
  initialTags?: string[];
  allTags: Tag[];
  allCapsules: Capsule[];
  soundEnabled: boolean;
  onSave: (content: string, tags: string[]) => Promise<void>;
  onCancel: () => void;
  style?: React.CSSProperties;
}

/**
 * F002 / F003 Concentric Rounded Capsule Editor Card (outer 20px, inner 12px, zero square focus ring).
 */
export const CapsuleEditorCard = forwardRef<CapsuleEditorCardHandle, CapsuleEditorCardProps>(
  (
    {
      initialContent = '',
      initialTags = [],
      allTags,
      allCapsules,
      soundEnabled,
      onSave,
      onCancel,
      style,
    },
    ref
  ) => {
    const [content, setContent] = useState(initialContent);
    const [selectedTags, setSelectedTags] = useState<string[]>(initialTags);
    const [tagDraft, setTagDraft] = useState('');
    const [shaking, setShaking] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);

    const textareaRef = useRef<HTMLTextAreaElement>(null);

    useEffect(() => {
      window.setTimeout(() => textareaRef.current?.focus(), 20);
    }, []);

    const tagSuggestions = useMemo(() => {
      const counts = new Map<string, number>();
      for (const c of allCapsules) {
        for (const tid of c.tag_ids) {
          counts.set(tid, (counts.get(tid) ?? 0) + 1);
        }
      }
      const q = tagDraft.trim().toLowerCase();
      return allTags
        .filter((t) => !selectedTags.includes(t.name))
        .filter((t) => (!q ? true : t.name.toLowerCase().includes(q)))
        .sort((a, b) => (counts.get(b.tag_id) ?? 0) - (counts.get(a.tag_id) ?? 0))
        .slice(0, 5);
    }, [allCapsules, allTags, selectedTags, tagDraft]);

    const triggerShake = (msg: string) => {
      setErrorMsg(msg);
      setShaking(true);
      playSound('shake', soundEnabled);
      window.setTimeout(() => setShaking(false), 280);
    };

    const addTag = (raw: string) => {
      const name = raw.trim();
      if (!name || selectedTags.includes(name)) return;
      if (selectedTags.length >= 10) {
        triggerShake('最多添加 10 个标签');
        return;
      }
      setSelectedTags((prev) => [...prev, name]);
      setTagDraft('');
      setErrorMsg(null);
    };

    const handleSubmit = async (extraTagDraft?: string) => {
      const pendingTag = (extraTagDraft ?? tagDraft).trim();
      const finalTags =
        pendingTag && !selectedTags.includes(pendingTag) && selectedTags.length < 10
          ? [...selectedTags, pendingTag]
          : selectedTags;

      const trimmed = content.trim();
      if (!trimmed) {
        triggerShake('内容不能为空');
        textareaRef.current?.focus();
        return;
      }
      if ([...trimmed].length > 5000) {
        triggerShake('单条灵感最多 5000 字');
        return;
      }
      setSaving(true);
      try {
        await onSave(trimmed, finalTags);
      } catch (e) {
        const msg =
          e && typeof e === 'object' && 'message' in e
            ? String((e as { message: string }).message)
            : '保存失败';
        triggerShake(msg);
      } finally {
        setSaving(false);
      }
    };

    useImperativeHandle(
      ref,
      () => ({
        handleBlankClick: () => {
          if (saving) return;
          const hasAnyInput =
            content.trim().length > 0 ||
            selectedTags.length > 0 ||
            tagDraft.trim().length > 0;
          if (!hasAnyInput) {
            onCancel();
          } else {
            void handleSubmit();
          }
        },
      }),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [content, selectedTags, tagDraft, saving, onCancel]
    );

    return (
      <div
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
          boxShadow: 'var(--shadow-float)',
          ...style,
        }}
        className={`capsule-focus-shell anim-pop-in w-[288px] rounded-[20px] border p-3 ${shaking ? 'anim-shake' : ''}`}
        onMouseDown={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        {/* Inner concentric tag slot (12px) */}
        <div
          className="mb-1.5 flex flex-wrap items-center gap-1 rounded-[12px] px-2.5 py-1.5"
          style={{ backgroundColor: 'var(--bg-input)' }}
        >
          {selectedTags.map((tg) => (
            <span
              key={tg}
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px]"
              style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-secondary)' }}
            >
              <TagIcon size={9.5} className="shrink-0 opacity-65" />
              <span>{tg}</span>
              <button
                type="button"
                onClick={() => setSelectedTags((prev) => prev.filter((x) => x !== tg))}
                className="cursor-pointer opacity-60 hover:opacity-100"
              >
                <X size={10} />
              </button>
            </span>
          ))}
          <input
            type="text"
            value={tagDraft}
            onChange={(e) => setTagDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && tagDraft.trim()) {
                e.preventDefault();
                addTag(tagDraft);
              } else if (e.key === 'Backspace' && !tagDraft && selectedTags.length > 0) {
                setSelectedTags((prev) => prev.slice(0, -1));
              } else if (e.key === 'Escape') {
                onCancel();
              }
            }}
            placeholder={selectedTags.length === 0 ? '标签' : ''}
            className="no-focus-ring selectable-text min-w-[60px] flex-1 bg-transparent text-[11.5px] outline-none"
            style={{ color: 'var(--text-primary)' }}
          />
        </div>

        {tagSuggestions.length > 0 && (
          <div className="mb-1.5 flex flex-wrap gap-1">
            {tagSuggestions.map((s) => (
              <button
                key={s.tag_id}
                type="button"
                onClick={() => addTag(s.name)}
                className="cursor-pointer whitespace-nowrap shrink-0 rounded-md border px-1.5 py-0.5 text-[10.5px] hover:bg-[var(--bg-surface-hover)]"
                style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-muted)' }}
              >
                + {s.name}
              </button>
            ))}
          </div>
        )}

        {/* Inner concentric textarea slot (12px) */}
        <div className="rounded-[12px] px-2.5 py-2" style={{ backgroundColor: 'var(--bg-input)' }}>
          <textarea
            ref={textareaRef}
            rows={4}
            value={content}
            onChange={(e) => {
              setContent(e.target.value);
              if (errorMsg) setErrorMsg(null);
            }}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                void handleSubmit();
              } else if (e.key === 'Escape') {
                onCancel();
              }
            }}
            placeholder="写下这条灵感…"
            className="no-focus-ring selectable-text w-full resize-none bg-transparent text-[13px] leading-relaxed outline-none"
            style={{ color: 'var(--text-primary)' }}
          />
        </div>

        <div className="mt-2 flex items-center justify-between gap-2">
          <span
            className="text-[11px]"
            style={{ color: errorMsg ? 'var(--danger)' : 'var(--text-muted)' }}
          >
            {errorMsg ?? ''}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onCancel}
              className="cursor-pointer whitespace-nowrap shrink-0 rounded-lg px-2 py-1 text-[11.5px] hover:bg-[var(--bg-surface-hover)]"
              style={{ color: 'var(--text-secondary)' }}
            >
              取消
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSubmit()}
              className="cursor-pointer whitespace-nowrap shrink-0 rounded-lg px-3 py-1 text-[11.5px] font-medium disabled:opacity-60"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
            >
              保存 ⌘↩
            </button>
          </div>
        </div>
      </div>
    );
  }
);

CapsuleEditorCard.displayName = 'CapsuleEditorCard';
