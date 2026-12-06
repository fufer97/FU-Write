import React, { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  FolderOpen,
  GripVertical,
  Loader2,
  Moon,
  Plus,
  RotateCcw,
  Sun,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { FuWriteStore } from '../store/useFuWriteStore';
import type { LLMProfile } from '../types/domain';
import { parseAppError } from '../lib/ipc';
import type { ConfirmOptions } from './ConfirmDialog';
import { CopilotSprite } from './CopilotSprite';
import { playSound } from '../utils/sound';

type SettingsTab = 'model' | 'relwords' | 'tags' | 'general';

/** Compact iOS-style switch used by the 2 canvas/article behaviour settings */
const SwitchRow: React.FC<{
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}> = ({ label, checked, onChange }) => (
  <div className="flex items-center justify-between">
    <span className="text-[13px]" style={{ color: 'var(--text-primary)' }}>
      {label}
    </span>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="relative h-5 w-9 shrink-0 cursor-pointer rounded-full transition-colors"
      style={{ backgroundColor: checked ? 'var(--accent)' : 'var(--border-strong)' }}
    >
      <span
        className="absolute top-0.5 h-4 w-4 rounded-full bg-white transition-[left]"
        style={{ left: checked ? 18 : 2 }}
      />
    </button>
  </div>
);

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  store: FuWriteStore;
  onRequestConfirm: (opts: ConfirmOptions) => void;
  onReplayOnboarding?: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  store,
  onRequestConfirm,
  onReplayOnboarding,
}) => {
  const [tab, setTab] = useState<SettingsTab>('model');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [addingCustom, setAddingCustom] = useState(false);

  // Accordion card edit form state
  const [draftName, setDraftName] = useState('');
  const [draftUrl, setDraftUrl] = useState('');
  const [draftModel, setDraftModel] = useState('');
  const [draftKey, setDraftKey] = useState('');
  const [cardBusyId, setCardBusyId] = useState<string | null>(null);
  const [cardError, setCardError] = useState<string | null>(null);

  // RelWord tab state
  const [newWord, setNewWord] = useState('');
  const [wordError, setWordError] = useState<string | null>(null);
  const [dragWordId, setDragWordId] = useState<string | null>(null);

  // License expand state
  const [licenseOpen, setLicenseOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const openCardEditor = (p: LLMProfile) => {
    setAddingCustom(false);
    setCardError(null);
    if (expandedId === p.profile_id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(p.profile_id);
    setDraftName(p.provider_name);
    setDraftUrl(p.base_url);
    setDraftModel(p.model_name);
    setDraftKey('');
  };

  const startNewCustomCard = () => {
    setExpandedId(null);
    setAddingCustom(true);
    setCardError(null);
    setDraftName('');
    setDraftUrl('https://');
    setDraftModel('');
    setDraftKey('');
  };

  const handleSaveCard = async (p?: LLMProfile) => {
    setCardBusyId(p?.profile_id ?? 'new');
    setCardError(null);
    try {
      const saved = await store.saveLlmProfile({
        profile_id: p?.profile_id ?? null,
        preset_key: p?.preset_key ?? null,
        provider_name: draftName.trim(),
        base_url: draftUrl.trim(),
        model_name: draftModel.trim(),
        api_key: draftKey.trim() || null,
        activate: p ? p.is_active : true,
      });
      setDraftKey('');
      setAddingCustom(false);
      setExpandedId(saved.profile_id);
      playSound('confirm', store.state.appPref.sound_enabled);
      store.pushToast('已保存', { tone: 'success' });
    } catch (e) {
      setCardError(parseAppError(e).message);
      playSound('shake', store.state.appPref.sound_enabled);
    } finally {
      setCardBusyId(null);
    }
  };

  const handleTestCard = async (p: LLMProfile) => {
    setCardBusyId(p.profile_id);
    setCardError(null);
    try {
      // Save edits first if user typed a new key/url/model
      if (
        draftName.trim() !== p.provider_name ||
        draftUrl.trim() !== p.base_url ||
        draftModel.trim() !== p.model_name ||
        draftKey.trim().length > 0
      ) {
        await store.saveLlmProfile({
          profile_id: p.profile_id,
          preset_key: p.preset_key,
          provider_name: draftName.trim() || p.provider_name,
          base_url: draftUrl.trim() || p.base_url,
          model_name: draftModel.trim() || p.model_name,
          api_key: draftKey.trim() || null,
          activate: p.is_active,
        });
        setDraftKey('');
      }
      const out = await store.testLlmProfile({ profile_id: p.profile_id });
      if (out.result.conn_status === 'CONNECTED') {
        playSound('confirm', store.state.appPref.sound_enabled);
        store.pushToast(out.result.message, { tone: 'success' });
      } else {
        setCardError(out.result.message);
        playSound('shake', store.state.appPref.sound_enabled);
      }
    } catch (e) {
      setCardError(parseAppError(e).message);
      playSound('shake', store.state.appPref.sound_enabled);
    } finally {
      setCardBusyId(null);
    }
  };

  const handleAddWord = async (e: React.FormEvent) => {
    e.preventDefault();
    setWordError(null);
    try {
      await store.addRelWord(newWord);
      setNewWord('');
    } catch (err) {
      setWordError(parseAppError(err).message);
      playSound('shake', store.state.appPref.sound_enabled);
    }
  };

  const handleWordDrop = (targetWordId: string) => {
    if (!dragWordId || dragWordId === targetWordId) return;
    const list = [...store.state.relWords];
    const fromIdx = list.findIndex((w) => w.word_id === dragWordId);
    const toIdx = list.findIndex((w) => w.word_id === targetWordId);
    if (fromIdx < 0 || toIdx < 0) return;
    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);
    setDragWordId(null);
    void store.reorderRelWords(list.map((w) => w.word_id));
  };

  const statusDotColor = (status: LLMProfile['conn_status']) => {
    switch (status) {
      case 'CONNECTED':
        return 'var(--success)';
      case 'AUTH_FAILED':
      case 'UNREACHABLE':
        return 'var(--danger)';
      case 'CONFIGURED_UNTESTED':
        return 'var(--warning)';
      default:
        return 'var(--text-muted)';
    }
  };

  const statusText = (p: LLMProfile) => {
    switch (p.conn_status) {
      case 'CONNECTED':
        return p.last_latency_ms ? `${p.last_latency_ms}ms` : '已连通';
      case 'AUTH_FAILED':
        return '鉴权失败';
      case 'UNREACHABLE':
        return '不可达';
      case 'CONFIGURED_UNTESTED':
        return '待测试';
      default:
        return '未配置';
    }
  };

  const pref = store.state.appPref;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/30 backdrop-blur-[3px]"
      onMouseDown={onClose}
    >
      <div
        className="anim-pop-in flex max-h-[82vh] w-[520px] flex-col overflow-hidden rounded-[20px] border"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
          boxShadow: 'var(--shadow-float)',
        }}
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="设置"
      >
        {/* Top bar with 3 segmented tabs */}
        <div
          className="flex items-center justify-between border-b px-5 py-3.5"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <div className="flex items-center gap-1 rounded-xl p-1" style={{ backgroundColor: 'var(--bg-input)' }}>
            {(
              [
                ['model', '模型'],
                ['relwords', '关系词'],
                ['tags', '标签管理'],
                ['general', '通用'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTab(k)}
                className="cursor-pointer whitespace-nowrap shrink-0 rounded-lg px-3.5 py-1 text-[12.5px] font-medium transition-colors"
                style={{
                  backgroundColor: tab === k ? 'var(--bg-surface)' : 'transparent',
                  color: tab === k ? 'var(--text-primary)' : 'var(--text-secondary)',
                  boxShadow: tab === k ? 'var(--shadow-card)' : 'none',
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭设置"
            className="cursor-pointer rounded-lg p-1.5 hover:bg-[var(--bg-surface-hover)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Content body */}
        <div className="flex-1 overflow-y-auto p-5">
          {tab === 'model' && (
            <div className="space-y-2.5">
              {store.state.llmProfiles.map((p) => {
                const isExpanded = expandedId === p.profile_id;
                const isBusy = cardBusyId === p.profile_id;
                return (
                  <div
                    key={p.profile_id}
                    className="overflow-hidden rounded-[14px] border transition-colors"
                    style={{
                      borderColor: p.is_active ? 'var(--accent)' : 'var(--border-hairline)',
                      backgroundColor: 'var(--bg-canvas)',
                    }}
                  >
                    {/* Collapsed single-row header */}
                    <div
                      className="flex cursor-pointer items-center justify-between gap-2 px-3.5 py-2.5"
                      onClick={() => openCardEditor(p)}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: statusDotColor(p.conn_status) }}
                        />
                        <span className="truncate text-[13px] font-medium" style={{ color: 'var(--text-primary)' }}>
                          {p.provider_name}
                        </span>
                        <span className="truncate text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                          {p.model_name}
                        </span>
                      </div>

                      <div className="flex shrink-0 items-center gap-2.5">
                        <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          {statusText(p)}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!p.is_active) void store.activateLlmProfile(p.profile_id);
                          }}
                          className="flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors"
                          style={{
                            backgroundColor: p.is_active ? 'var(--accent)' : 'var(--bg-surface)',
                            color: p.is_active ? 'var(--text-on-accent)' : 'var(--text-secondary)',
                            border: p.is_active ? 'none' : '1px solid var(--border-strong)',
                          }}
                        >
                          {p.is_active && <Check size={11} />}
                          {p.is_active ? '当前使用' : '切换使用'}
                        </button>
                      </div>
                    </div>

                    {/* Expanded edit body */}
                    {isExpanded && (
                      <div
                        className="space-y-2.5 border-t px-3.5 py-3"
                        style={{ borderColor: 'var(--border-hairline)', backgroundColor: 'var(--bg-surface)' }}
                      >
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={draftName}
                            onChange={(e) => setDraftName(e.target.value)}
                            placeholder="服务商名称"
                            className="selectable-text rounded-[10px] px-2.5 py-1.5 text-[12px]"
                            style={{ backgroundColor: 'var(--bg-input)', color: 'var(--text-primary)' }}
                          />
                          <input
                            type="text"
                            value={draftModel}
                            onChange={(e) => setDraftModel(e.target.value)}
                            placeholder="模型名称"
                            className="selectable-text rounded-[10px] px-2.5 py-1.5 text-[12px]"
                            style={{ backgroundColor: 'var(--bg-input)', color: 'var(--text-primary)' }}
                          />
                        </div>
                        <input
                          type="text"
                          value={draftUrl}
                          onChange={(e) => setDraftUrl(e.target.value)}
                          placeholder="接口地址（https://...）"
                          className="selectable-text w-full rounded-[10px] px-2.5 py-1.5 text-[12px]"
                          style={{ backgroundColor: 'var(--bg-input)', color: 'var(--text-primary)' }}
                        />
                        <input
                          type="password"
                          value={draftKey}
                          onChange={(e) => setDraftKey(e.target.value)}
                          placeholder={p.api_key_masked ? `已保存 ${p.api_key_masked}（留空保持不变）` : '输入 API Key'}
                          className="selectable-text w-full rounded-[10px] px-2.5 py-1.5 text-[12px]"
                          style={{ backgroundColor: 'var(--bg-input)', color: 'var(--text-primary)' }}
                        />

                        {cardError && (
                          <p className="text-[11.5px]" style={{ color: 'var(--danger)' }}>
                            {cardError}
                          </p>
                        )}

                        <div className="flex items-center justify-between pt-1">
                          <div className="flex items-center gap-1.5">
                            {p.api_key_masked && (
                              <button
                                type="button"
                                onClick={() => void store.clearLlmProfileKey(p.profile_id)}
                                className="cursor-pointer whitespace-nowrap shrink-0 rounded-lg px-2 py-1 text-[11.5px] hover:bg-[var(--bg-surface-hover)]"
                                style={{ color: 'var(--text-secondary)' }}
                              >
                                清空密钥
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                onRequestConfirm({
                                  title: '删除模型卡片',
                                  content: `将移除「${p.provider_name}」配置并清除本机加密保存的密钥。`,
                                  confirmLabel: '删除',
                                  danger: true,
                                  onConfirm: () => {
                                    setExpandedId(null);
                                    void store.deleteLlmProfile(p.profile_id);
                                  },
                                })
                              }
                              className="cursor-pointer whitespace-nowrap shrink-0 rounded-lg px-2 py-1 text-[11.5px] hover:bg-[var(--danger-soft)]"
                              style={{ color: 'var(--danger)' }}
                            >
                              删除卡片
                            </button>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleTestCard(p)}
                              className="flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-lg border px-2.5 py-1 text-[11.5px] hover:bg-[var(--bg-surface-hover)] disabled:opacity-60"
                              style={{ borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
                            >
                              {isBusy && <Loader2 size={12} className="animate-spin" />}
                              测连通
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleSaveCard(p)}
                              className="cursor-pointer whitespace-nowrap shrink-0 rounded-lg px-3 py-1 text-[11.5px] font-medium disabled:opacity-60"
                              style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
                            >
                              保存
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* New custom card inline form */}
              {addingCustom && (
                <div
                  className="space-y-2.5 rounded-[14px] border p-3.5"
                  style={{ borderColor: 'var(--accent)', backgroundColor: 'var(--bg-canvas)' }}
                >
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                      placeholder="服务商名称"
                      className="selectable-text rounded-[10px] px-2.5 py-1.5 text-[12px]"
                      style={{ backgroundColor: 'var(--bg-input)', color: 'var(--text-primary)' }}
                    />
                    <input
                      type="text"
                      value={draftModel}
                      onChange={(e) => setDraftModel(e.target.value)}
                      placeholder="模型名称"
                      className="selectable-text rounded-[10px] px-2.5 py-1.5 text-[12px]"
                      style={{ backgroundColor: 'var(--bg-input)', color: 'var(--text-primary)' }}
                    />
                  </div>
                  <input
                    type="text"
                    value={draftUrl}
                    onChange={(e) => setDraftUrl(e.target.value)}
                    placeholder="接口地址（https://...）"
                    className="selectable-text w-full rounded-[10px] px-2.5 py-1.5 text-[12px]"
                    style={{ backgroundColor: 'var(--bg-input)', color: 'var(--text-primary)' }}
                  />
                  <input
                    type="password"
                    value={draftKey}
                    onChange={(e) => setDraftKey(e.target.value)}
                    placeholder="API Key"
                    className="selectable-text w-full rounded-[10px] px-2.5 py-1.5 text-[12px]"
                    style={{ backgroundColor: 'var(--bg-input)', color: 'var(--text-primary)' }}
                  />
                  {cardError && (
                    <p className="text-[11.5px]" style={{ color: 'var(--danger)' }}>
                      {cardError}
                    </p>
                  )}
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setAddingCustom(false)}
                      className="cursor-pointer whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1 text-[11.5px]"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSaveCard()}
                      className="cursor-pointer whitespace-nowrap shrink-0 rounded-lg px-3 py-1 text-[11.5px] font-medium"
                      style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
                    >
                      保存并启用
                    </button>
                  </div>
                </div>
              )}

              {/* Footer actions */}
              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={startNewCustomCard}
                  className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border px-3 py-1.5 text-[12px] hover:bg-[var(--bg-surface-hover)]"
                  style={{ borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
                >
                  <Plus size={13} />
                  新增卡片
                </button>
                <button
                  type="button"
                  onClick={() => void store.restoreDefaultLlmPresets()}
                  className="flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1.5 text-[12px] hover:bg-[var(--bg-surface-hover)]"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <RotateCcw size={12} />
                  恢复默认预设
                </button>
              </div>
            </div>
          )}

          {tab === 'relwords' && (
            <div className="space-y-3">
              <form onSubmit={handleAddWord} className="flex gap-2">
                <input
                  type="text"
                  value={newWord}
                  onChange={(e) => setNewWord(e.target.value)}
                  placeholder="输入新关系词（1~12 字），回车添加"
                  maxLength={14}
                  className="selectable-text flex-1 rounded-[12px] px-3 py-2 text-[12.5px]"
                  style={{ backgroundColor: 'var(--bg-input)', color: 'var(--text-primary)' }}
                />
                <button
                  type="submit"
                  className="cursor-pointer whitespace-nowrap shrink-0 rounded-[12px] px-3.5 py-2 text-[12px] font-medium"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
                >
                  添加
                </button>
              </form>
              {wordError && (
                <p className="text-[11.5px]" style={{ color: 'var(--danger)' }}>
                  {wordError}
                </p>
              )}

              <div className="space-y-1.5">
                {store.state.relWords.map((w) => (
                  <div
                    key={w.word_id}
                    draggable
                    onDragStart={() => setDragWordId(w.word_id)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => handleWordDrop(w.word_id)}
                    className="flex items-center justify-between rounded-[10px] border px-3 py-2"
                    style={{
                      borderColor: 'var(--border-hairline)',
                      backgroundColor: 'var(--bg-canvas)',
                    }}
                  >
                    <div className="flex items-center gap-2">
                      <GripVertical size={14} className="cursor-grab opacity-45" />
                      <span className="text-[12.5px]" style={{ color: 'var(--text-primary)' }}>
                        {w.label}
                      </span>
                    </div>
                    {store.state.relWords.length > 1 && (
                      <button
                        type="button"
                        onClick={() => void store.deleteRelWord(w.word_id)}
                        aria-label={`删除 ${w.label}`}
                        className="cursor-pointer rounded-md p-1 opacity-60 hover:bg-[var(--danger-soft)] hover:opacity-100"
                        style={{ color: 'var(--danger)' }}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between pt-2">
                <span className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                  {store.state.relWords.length} / 30
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onRequestConfirm({
                      title: '恢复默认关系词',
                      content: '将替换为内置的 6 个默认关系词。',
                      confirmLabel: '恢复默认',
                      onConfirm: () => void store.resetDefaultRelWords(),
                    })
                  }
                  className="flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1.5 text-[12px] hover:bg-[var(--bg-surface-hover)]"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <RotateCcw size={12} />
                  恢复默认 6 词
                </button>
              </div>
            </div>
          )}

          {tab === 'tags' && (
            <div className="space-y-1.5">
              {store.state.tags.length === 0 && (
                <p className="py-6 text-center text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
                  暂无标签
                </p>
              )}
              {store.state.tags.map((tg) => {
                const usedBy = store.state.capsules.filter(
                  (c) => c.status === 'ACTIVE' && c.tag_ids.includes(tg.tag_id)
                ).length;
                return (
                  <div
                    key={tg.tag_id}
                    className="flex items-center justify-between rounded-[12px] border px-3 py-2"
                    style={{ borderColor: 'var(--border-hairline)', backgroundColor: 'var(--bg-canvas)' }}
                  >
                    <span className="flex items-center gap-2 text-[13px]" style={{ color: 'var(--text-primary)' }}>
                      {tg.name}
                      <span className="text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                        {usedBy} 张卡片
                      </span>
                    </span>
                    <button
                      type="button"
                      aria-label={`删除标签 ${tg.name}`}
                      onClick={() =>
                        onRequestConfirm({
                          title: `删除标签「${tg.name}」`,
                          content: `仅从 ${usedBy} 张卡片上移除该标签，卡片本身不会被删除。`,
                          confirmLabel: '删除标签',
                          onConfirm: () => void store.deleteTag(tg.tag_id),
                        })
                      }
                      className="cursor-pointer rounded-lg p-1.5 hover:bg-[var(--bg-surface-hover)]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'general' && (
            <div className="space-y-4">
              {/* Canvas / article behaviour */}
              <SwitchRow
                label="自动调整画布比例"
                checked={pref.auto_fit_canvas}
                onChange={(next) => void store.updatePref({ auto_fit_canvas: next })}
              />
              <SwitchRow
                label="成文区自动展开"
                checked={pref.auto_expand_article}
                onChange={(next) => void store.updatePref({ auto_expand_article: next })}
              />

              {onReplayOnboarding && (
                <div className="flex items-center justify-between">
                  <span className="text-[13px]" style={{ color: 'var(--text-primary)' }}>
                    新手引导
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onReplayOnboarding();
                    }}
                    className="flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-lg border px-2.5 py-1 text-[12px] hover:bg-[var(--bg-surface-hover)]"
                    style={{ borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
                  >
                    <RotateCcw size={12} />
                    重新体验
                  </button>
                </div>
              )}
              {/* Theme mode */}
              <div className="flex items-center justify-between">
                <span className="text-[13px]" style={{ color: 'var(--text-primary)' }}>
                  外观
                </span>
                <div className="flex gap-1 rounded-xl p-1" style={{ backgroundColor: 'var(--bg-input)' }}>
                  <button
                    type="button"
                    onClick={() => void store.setThemeMode('light')}
                    className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg px-3 py-1 text-[12px]"
                    style={{
                      backgroundColor: pref.theme_mode === 'light' ? 'var(--bg-surface)' : 'transparent',
                      color: pref.theme_mode === 'light' ? 'var(--text-primary)' : 'var(--text-secondary)',
                      boxShadow: pref.theme_mode === 'light' ? 'var(--shadow-card)' : 'none',
                    }}
                  >
                    <Sun size={13} />
                    浅色
                  </button>
                  <button
                    type="button"
                    onClick={() => void store.setThemeMode('dark')}
                    className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg px-3 py-1 text-[12px]"
                    style={{
                      backgroundColor: pref.theme_mode === 'dark' ? 'var(--bg-surface)' : 'transparent',
                      color: pref.theme_mode === 'dark' ? 'var(--text-primary)' : 'var(--text-secondary)',
                      boxShadow: pref.theme_mode === 'dark' ? 'var(--shadow-card)' : 'none',
                    }}
                  >
                    <Moon size={13} />
                    暗色
                  </button>
                </div>
              </div>

              {/* Sound switch */}
              <div className="flex items-center justify-between">
                <span className="text-[13px]" style={{ color: 'var(--text-primary)' }}>
                  交互微音效
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const next = !pref.sound_enabled;
                    void store.updatePref({ sound_enabled: next });
                    if (next) playSound('tick', true);
                  }}
                  className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-full px-3 py-1 text-[12px] font-medium"
                  style={{
                    backgroundColor: pref.sound_enabled ? 'var(--accent-soft)' : 'var(--bg-input)',
                    color: pref.sound_enabled ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {pref.sound_enabled ? <Volume2 size={13} /> : <VolumeX size={13} />}
                  {pref.sound_enabled ? '已开启' : '已静音'}
                </button>
              </div>

              {/* Retention days & API timeout */}
              <div className="flex items-center justify-between">
                <span className="text-[13px]" style={{ color: 'var(--text-primary)' }}>
                  废纸篓保留天数
                </span>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={pref.trash_retention_days}
                  onChange={(e) =>
                    void store.updatePref({ trash_retention_days: Number(e.target.value) || 30 })
                  }
                  className="w-20 rounded-lg px-2.5 py-1 text-right text-[12.5px]"
                  style={{ backgroundColor: 'var(--bg-input)', color: 'var(--text-primary)' }}
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-[13px]" style={{ color: 'var(--text-primary)' }}>
                  请求超时（秒）
                </span>
                <input
                  type="number"
                  min={5}
                  max={120}
                  value={pref.api_timeout_sec}
                  onChange={(e) =>
                    void store.updatePref({ api_timeout_sec: Number(e.target.value) || 30 })
                  }
                  className="w-20 rounded-lg px-2.5 py-1 text-right text-[12.5px]"
                  style={{ backgroundColor: 'var(--bg-input)', color: 'var(--text-primary)' }}
                />
              </div>

              {/* Data dir + Open in Finder */}
              <div
                className="flex items-center justify-between gap-2 rounded-[12px] border px-3 py-2.5"
                style={{ borderColor: 'var(--border-hairline)', backgroundColor: 'var(--bg-canvas)' }}
              >
                <span className="selectable-text truncate text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
                  {pref.data_dir_path}
                </span>
                <button
                  type="button"
                  onClick={() => void store.openDataDir()}
                  className="flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-lg border px-2.5 py-1 text-[11.5px] hover:bg-[var(--bg-surface-hover)]"
                  style={{ borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
                >
                  <FolderOpen size={12} />
                  打开目录
                </button>
              </div>

              {/* Minimal MIT license notice */}
              <div className="border-t pt-3" style={{ borderColor: 'var(--border-hairline)' }}>
                <button
                  type="button"
                  onClick={() => setLicenseOpen((v) => !v)}
                  className="flex w-full cursor-pointer items-center justify-between text-[12px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <span className="flex items-center gap-1.5">
                    <CopilotSprite mood="idle" size={16} />
                    FuWrite · 开源致谢（MIT）
                  </span>
                  {licenseOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                </button>
                {licenseOpen && (
                  <p className="mt-2 rounded-lg p-2.5 text-[11px] leading-relaxed" style={{ backgroundColor: 'var(--bg-input)', color: 'var(--text-secondary)' }}>
                    中文自然写作与去 AI 口癖规则核融合自 MIT 开源项目 oil-oil/oil-tone（Copyright (c) 2026 oil-oil）、VibeHub 中文口癖避坑清单及 op7418/Humanizer-zh（MIT）。
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
