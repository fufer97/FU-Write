import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Moon, RotateCcw, Sun, X, ChevronDown, Feather } from 'lucide-react';
import type { AppStore } from '../store/useAppStore';
import type { DemoPreset } from '../types/domain';
import { playSound } from '../utils/sound';

interface MacMenuBarProps {
  store: AppStore;
  onFocusMain: () => void;
}

/**
 * 28px simulated macOS top Menu Bar:
 * - Left: Prototype reviewer controls (Light/Dark toggle & 4 Demo Preset stages) kept strictly outside main window.
 * - Right: Native App status bar icon -> dropdown (输入灵感 / 打开主窗口 / 退出) -> 360x260 quick-capture popover.
 */
export const MacMenuBar: React.FC<MacMenuBarProps> = ({ store, onFocusMain }) => {
  const [presetMenuOpen, setPresetMenuOpen] = useState(false);
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  const [quickCaptureOpen, setQuickCaptureOpen] = useState(false);

  // Quick capture form state
  const [targetTopicId, setTargetTopicId] = useState('TP-INBOX');
  const [tagDraft, setTagDraft] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [content, setContent] = useState('');
  const [shaking, setShaking] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const menuWrapRef = useRef<HTMLDivElement>(null);

  const activeTopics = useMemo(
    () => store.state.topics.filter((t) => t.status === 'ACTIVE' && !t.is_inbox),
    [store.state.topics]
  );

  // Sort existing tags by frequency for quick autocomplete
  const tagSuggestions = useMemo(() => {
    const counts = new Map<string, number>();
    store.state.capsules
      .filter((c) => c.status === 'ACTIVE')
      .forEach((c) => c.tag_ids.forEach((id) => counts.set(id, (counts.get(id) ?? 0) + 1)));
    const q = tagDraft.trim().toLowerCase();
    return store.state.tags
      .filter((t) => !selectedTags.includes(t.name) && (!q || t.name.toLowerCase().includes(q)))
      .sort((a, b) => (counts.get(b.tag_id) ?? 0) - (counts.get(a.tag_id) ?? 0))
      .slice(0, 5);
  }, [selectedTags, store.state.capsules, store.state.tags, tagDraft]);

  useEffect(() => {
    if (quickCaptureOpen) {
      window.setTimeout(() => textareaRef.current?.focus(), 40);
    }
  }, [quickCaptureOpen]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        setPresetMenuOpen(false);
        setStatusMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const addTag = (raw: string) => {
    const clean = raw.trim().slice(0, 20);
    if (!clean || selectedTags.length >= 10 || selectedTags.includes(clean)) {
      setTagDraft('');
      return;
    }
    setSelectedTags((prev) => [...prev, clean]);
    setTagDraft('');
  };

  const handleSave = () => {
    if (!content.trim()) {
      setShaking(true);
      playSound('shake', store.state.pref.sound_enabled);
      window.setTimeout(() => setShaking(false), 300);
      textareaRef.current?.focus();
      return;
    }
    const finalTags = tagDraft.trim() ? [...selectedTags, tagDraft.trim()] : selectedTags;
    store.createCapsule({
      topicId: targetTopicId,
      content,
      tagNames: finalTags,
      sourceType: 'MENUBAR',
    });
    setContent('');
    setSelectedTags([]);
    setTagDraft('');
    setQuickCaptureOpen(false);
    const destName =
      targetTopicId === 'TP-INBOX'
        ? '自由暂存区'
        : (activeTopics.find((t) => t.topic_id === targetTopicId)?.title ?? '主题');
    store.pushToast(`已保存至「${destName}」`, { ms: 2200 });
  };

  const presets: Array<{ id: DemoPreset; label: string }> = [
    { id: 'stage_capture', label: '阶段一：素材捕获与暂存区' },
    { id: 'stage_canvas', label: '阶段二：画布整理与 AI 关联' },
    { id: 'stage_article', label: '阶段三：已成文双色与缓存' },
    { id: 'cold_unconfigured', label: '冷启动：首次未配 Key' },
  ];

  const clock = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });

  return (
    <header
      ref={menuWrapRef}
      className="relative z-40 flex h-7 shrink-0 items-center justify-between border-b px-3 text-[12px]"
      style={{
        backgroundColor: 'var(--bg-menubar)',
        borderColor: 'var(--border-hairline)',
        backdropFilter: 'blur(16px)',
      }}
    >
      {/* Left: App title + subtle prototype stage/theme controls */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1.5 font-medium" style={{ color: 'var(--text-primary)' }}>
          <Feather size={13} strokeWidth={1.7} style={{ color: 'var(--accent)' }} />
          <span>FuWrite</span>
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setPresetMenuOpen((v) => !v);
              setStatusMenuOpen(false);
            }}
            className="flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[11px] transition-colors hover:bg-[var(--bg-surface-hover)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            <span>演示态</span>
            <ChevronDown size={11} />
          </button>

          {presetMenuOpen && (
            <div
              className="glass-surface anim-pop-in absolute left-0 top-7 w-56 rounded-lg border p-1"
              style={{ borderColor: 'var(--border-strong)', boxShadow: 'var(--shadow-float)' }}
            >
              {presets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    store.loadPreset(p.id);
                    setPresetMenuOpen(false);
                  }}
                  className="flex w-full cursor-pointer items-center rounded-md px-2.5 py-1.5 text-left text-[12px] transition-colors hover:bg-[var(--bg-surface-hover)]"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {p.label}
                </button>
              ))}
              <div className="my-1 border-t" style={{ borderColor: 'var(--border-hairline)' }} />
              <button
                type="button"
                onClick={() => {
                  store.loadPreset('stage_canvas');
                  setPresetMenuOpen(false);
                }}
                className="flex w-full cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1.5 text-left text-[12px] transition-colors hover:bg-[var(--bg-surface-hover)]"
                style={{ color: 'var(--text-secondary)' }}
              >
                <RotateCcw size={12} />
                <span>重置演示数据</span>
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => store.setTheme(store.theme === 'light' ? 'dark' : 'light')}
          className="flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[11px] transition-colors hover:bg-[var(--bg-surface-hover)]"
          style={{ color: 'var(--text-secondary)' }}
          title="切换浅色极简 / 深邃石墨暗色"
        >
          {store.theme === 'light' ? <Moon size={11} /> : <Sun size={11} />}
          <span>{store.theme === 'light' ? '深色' : '浅色'}</span>
        </button>
      </div>

      {/* Right: macOS StatusBar App Icon + Clock */}
      <div className="relative flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => {
            setStatusMenuOpen((v) => !v);
            setPresetMenuOpen(false);
          }}
          className="flex cursor-pointer items-center justify-center rounded px-1.5 py-1 transition-colors hover:bg-[var(--bg-surface-hover)]"
          style={{
            backgroundColor: statusMenuOpen || quickCaptureOpen ? 'var(--accent-soft)' : undefined,
            color: statusMenuOpen || quickCaptureOpen ? 'var(--accent)' : 'var(--text-primary)',
          }}
          aria-label="输入灵感"
          title="输入灵感"
        >
          <Feather size={13} strokeWidth={1.8} />
        </button>

        <span className="text-[11px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>
          {clock}
        </span>

        {/* 3-item macOS StatusBar Dropdown */}
        {statusMenuOpen && (
          <div
            className="glass-surface anim-pop-in absolute right-8 top-7 w-36 rounded-lg border p-1"
            style={{ borderColor: 'var(--border-strong)', boxShadow: 'var(--shadow-float)' }}
          >
            <button
              type="button"
              onClick={() => {
                setStatusMenuOpen(false);
                setTargetTopicId('TP-INBOX');
                setQuickCaptureOpen(true);
              }}
              className="flex w-full cursor-pointer items-center rounded-md px-2.5 py-1.5 text-left text-[12px] font-medium transition-colors hover:bg-[var(--accent-soft)]"
              style={{ color: 'var(--text-primary)' }}
            >
              输入灵感
            </button>
            <button
              type="button"
              onClick={() => {
                setStatusMenuOpen(false);
                setQuickCaptureOpen(false);
                onFocusMain();
              }}
              className="flex w-full cursor-pointer items-center rounded-md px-2.5 py-1.5 text-left text-[12px] transition-colors hover:bg-[var(--bg-surface-hover)]"
              style={{ color: 'var(--text-primary)' }}
            >
              打开主窗口
            </button>
            <div className="my-1 border-t" style={{ borderColor: 'var(--border-hairline)' }} />
            <button
              type="button"
              onClick={() => {
                setStatusMenuOpen(false);
                store.pushToast('桌面端点击此处将退出应用', { ms: 2000 });
              }}
              className="flex w-full cursor-pointer items-center rounded-md px-2.5 py-1.5 text-left text-[12px] transition-colors hover:bg-[var(--bg-surface-hover)]"
              style={{ color: 'var(--text-secondary)' }}
            >
              退出
            </button>
          </div>
        )}

        {/* 360x260 Quick-Capture Floating Popover (Zero header noise, zero explanatory copy) */}
        {quickCaptureOpen && (
          <div
            className={`glass-surface anim-pop-in absolute right-2 top-8 flex w-[360px] flex-col rounded-xl border p-3 ${shaking ? 'anim-shake' : ''}`}
            style={{
              height: '264px',
              borderColor: 'var(--border-strong)',
              boxShadow: 'var(--shadow-float)',
            }}
          >
            {/* Row 1: Target topic selector */}
            <div className="mb-2 flex items-center justify-between gap-2">
              <select
                value={targetTopicId}
                onChange={(e) => setTargetTopicId(e.target.value)}
                aria-label="目标主题"
                className="flex-1 cursor-pointer rounded-md border px-2 py-1 text-[12px] outline-none"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="TP-INBOX">暂无主题（自由暂存区）</option>
                {activeTopics.map((t) => (
                  <option key={t.topic_id} value={t.topic_id}>
                    {t.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setQuickCaptureOpen(false)}
                className="cursor-pointer rounded p-1 transition-colors hover:bg-[var(--bg-surface-hover)]"
                style={{ color: 'var(--text-muted)' }}
                aria-label="关闭"
              >
                <X size={14} />
              </button>
            </div>

            {/* Row 2: TagInput (concentric rounded) */}
            <div
              className="mb-2 flex flex-wrap items-center gap-1.5 rounded-xl px-2.5 py-1.5"
              style={{ backgroundColor: 'var(--bg-input)' }}
            >
              {selectedTags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px]"
                  style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-secondary)' }}
                >
                  <span>{tag}</span>
                  <button
                    type="button"
                    onClick={() => setSelectedTags((prev) => prev.filter((t) => t !== tag))}
                    className="cursor-pointer hover:text-[var(--text-primary)]"
                    aria-label={`移除标签 ${tag}`}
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
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addTag(tagDraft);
                  }
                }}
                placeholder="加标签"
                className="no-focus-ring min-w-[68px] flex-1 bg-transparent py-0.5 text-[12px] outline-none"
                style={{ color: 'var(--text-primary)' }}
              />
            </div>

            {tagDraft.trim().length > 0 && tagSuggestions.length > 0 && (
              <div className="mb-1.5 flex flex-wrap gap-1">
                {tagSuggestions.map((s) => (
                  <button
                    key={s.tag_id}
                    type="button"
                    onClick={() => addTag(s.name)}
                    className="cursor-pointer rounded-full border px-2 py-0.5 text-[11px] transition-colors hover:bg-[var(--bg-surface-hover)]"
                    style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
                  >
                    + {s.name}
                  </button>
                ))}
              </div>
            )}

            {/* Row 3: Concentric Rounded Textarea */}
            <div className="flex flex-1 rounded-xl px-2.5 py-2" style={{ backgroundColor: 'var(--bg-input)' }}>
              <textarea
                ref={textareaRef}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    e.preventDefault();
                    handleSave();
                  } else if (e.key === 'Escape') {
                    setQuickCaptureOpen(false);
                  }
                }}
                placeholder="记下此刻的想法…"
                className="no-focus-ring selectable-text flex-1 resize-none bg-transparent text-[13px] leading-relaxed outline-none"
                style={{ color: 'var(--text-primary)' }}
              />
            </div>

            {/* Row 4: Right primary Save button */}
            <div className="mt-2 flex items-center justify-end">
              <button
                type="button"
                onClick={handleSave}
                className="cursor-pointer rounded-lg px-3.5 py-1.5 text-[12px] font-medium transition-transform active:scale-95"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
              >
                保存 <span className="ml-1 opacity-75">⌘↩</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </header>
  );
};
