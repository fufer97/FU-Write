import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Tag as TagIcon, X } from 'lucide-react';
import { listen } from '@tauri-apps/api/event';
import { ipc, isTauriRuntime, parseAppError } from '../lib/ipc';
import type { AppPref, Capsule, Tag, Topic } from '../types/domain';
import { INBOX_TOPIC_ID } from '../store/useFuWriteStore';
import { playSound } from '../utils/sound';

/**
 * F002 AC-F002-001: Standalone borderless top-center macOS Quick Capture window.
 * Keeps form draft when hidden on blur/Esc, validates empty/5000 chars/10 tags,
 * saves cleanly to selected active topic or TP-INBOX ("暂无主题") with 0 network requests.
 */
export const QuickCaptureApp: React.FC = () => {
  const [topics, setTopics] = useState<Topic[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [capsules, setCapsules] = useState<Capsule[]>([]);
  const [soundEnabled, setSoundEnabled] = useState(true);

  const [targetTopicId, setTargetTopicId] = useState(INBOX_TOPIC_ID);
  const [tagDraft, setTagDraft] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [content, setContent] = useState('');
  const [shaking, setShaking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const refreshMeta = () => {
    ipc
      .bootstrapApp()
      .then((payload) => {
        document.documentElement.setAttribute('data-theme', payload.app_pref.theme_mode);
        setTopics(payload.topics);
        setTags(payload.tags);
        setCapsules(payload.capsules);
        setSoundEnabled(payload.app_pref.sound_enabled);
      })
      .catch(() => {});
  };

  useEffect(() => {
    refreshMeta();
    window.setTimeout(() => textareaRef.current?.focus(), 40);
    if (!isTauriRuntime()) return;
    let unsub: (() => void) | null = null;
    listen<AppPref>('fuwrite://pref-changed', (ev) => {
      document.documentElement.setAttribute('data-theme', ev.payload.theme_mode);
      setSoundEnabled(ev.payload.sound_enabled);
    }).then((u) => {
      unsub = u;
    });
    const onFocus = () => {
      refreshMeta();
      textareaRef.current?.focus();
    };
    window.addEventListener('focus', onFocus);
    return () => {
      unsub?.();
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  const activeTopics = useMemo(
    () =>
      topics
        .filter((t) => !t.is_inbox && t.status === 'ACTIVE')
        .sort((a, b) => a.sort_order - b.sort_order),
    [topics]
  );

  const tagSuggestions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of capsules) {
      for (const tid of c.tag_ids) {
        counts.set(tid, (counts.get(tid) ?? 0) + 1);
      }
    }
    const q = tagDraft.trim().toLowerCase();
    return tags
      .filter((t) => !selectedTags.includes(t.name))
      .filter((t) => (!q ? true : t.name.toLowerCase().includes(q)))
      .sort((a, b) => (counts.get(b.tag_id) ?? 0) - (counts.get(a.tag_id) ?? 0))
      .slice(0, 5);
  }, [capsules, tags, selectedTags, tagDraft]);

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
      triggerShake('单条灵感最多 10 个标签');
      return;
    }
    setSelectedTags((prev) => [...prev, name]);
    setTagDraft('');
    setErrorMsg(null);
  };

  const handleSave = async () => {
    const trimmed = content.trim();
    if (!trimmed) {
      triggerShake('请输入灵感内容');
      textareaRef.current?.focus();
      return;
    }
    if ([...trimmed].length > 5000) {
      triggerShake('正文不能超过 5000 字');
      return;
    }
    try {
      await ipc.createCapsule({
        topic_id: targetTopicId,
        raw_content: trimmed,
        tag_names: selectedTags,
        source_type: 'MENUBAR',
        from_quick_capture: true,
      });
      setContent('');
      setSelectedTags([]);
      setTagDraft('');
      setErrorMsg(null);
    } catch (e) {
      triggerShake(parseAppError(e).message);
    }
  };

  return (
    <div className="flex h-full w-full items-center justify-center bg-transparent p-1.5">
      <div
        className={`capsule-focus-shell flex h-full w-full flex-col rounded-[20px] border p-3.5 ${shaking ? 'anim-shake' : ''}`}
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
          boxShadow: 'var(--shadow-float)',
        }}
      >
        {/* Row 1: Topic selector */}
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="relative flex-1">
            <select
              value={targetTopicId}
              onChange={(e) => setTargetTopicId(e.target.value)}
              aria-label="归属主题"
              className="no-focus-ring w-full cursor-pointer appearance-none rounded-[10px] py-1.5 pr-7 pl-2.5 text-[12px]"
              style={{ backgroundColor: 'var(--bg-input)', color: 'var(--text-primary)' }}
            >
              <option value={INBOX_TOPIC_ID}>暂无主题（自由暂存区）</option>
              {activeTopics.map((t) => (
                <option key={t.topic_id} value={t.topic_id}>
                  {t.title}
                </option>
              ))}
            </select>
            <ChevronDown
              size={13}
              className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 opacity-50"
            />
          </div>
          <button
            type="button"
            onClick={() => void ipc.hideQuickCaptureWindow()}
            aria-label="收起速记窗"
            className="cursor-pointer rounded-lg p-1 hover:bg-[var(--bg-surface-hover)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={14} />
          </button>
        </div>

        {/* Row 2: Concentric tag bar */}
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
                void ipc.hideQuickCaptureWindow();
              }
            }}
            placeholder={selectedTags.length === 0 ? '标签（回车确认）' : ''}
            className="no-focus-ring selectable-text min-w-[70px] flex-1 bg-transparent text-[11.5px] outline-none"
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

        {/* Row 3: Concentric textarea */}
        <div
          className="flex flex-1 rounded-[12px] px-2.5 py-2"
          style={{ backgroundColor: 'var(--bg-input)' }}
        >
          <textarea
            ref={textareaRef}
            value={content}
            onChange={(e) => {
              setContent(e.target.value);
              if (errorMsg) setErrorMsg(null);
            }}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                void handleSave();
              } else if (e.key === 'Escape') {
                void ipc.hideQuickCaptureWindow();
              }
            }}
            placeholder="记下此刻的想法…"
            className="no-focus-ring selectable-text flex-1 resize-none bg-transparent text-[13px] leading-relaxed outline-none"
            style={{ color: 'var(--text-primary)' }}
          />
        </div>

        {/* Row 4: Footer */}
        <div className="mt-2 flex items-center justify-between">
          <span className="text-[11px]" style={{ color: errorMsg ? 'var(--danger)' : 'var(--text-muted)' }}>
            {errorMsg ?? ''}
          </span>
          <button
            type="button"
            onClick={() => void handleSave()}
            className="cursor-pointer whitespace-nowrap shrink-0 rounded-lg px-3.5 py-1.5 text-[12px] font-medium transition-transform active:scale-95"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
          >
            保存 <span className="ml-1 opacity-75">⌘↩</span>
          </button>
        </div>
      </div>
    </div>
  );
};
