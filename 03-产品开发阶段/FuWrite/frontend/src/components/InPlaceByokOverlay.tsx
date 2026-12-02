import React, { useEffect, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import type { FuWriteStore } from '../store/useFuWriteStore';
import { parseAppError } from '../lib/ipc';
import { CopilotSprite } from './CopilotSprite';
import { playSound } from '../utils/sound';

const QUICK_PRESETS = [
  {
    key: 'deepseek',
    label: 'DeepSeek',
    base_url: 'https://api.deepseek.com/v1',
    model_name: 'deepseek-chat',
  },
  {
    key: 'mimo',
    label: 'MiMo',
    base_url: 'https://api.xiaomimimo.com/v1',
    model_name: 'mimo-v2-flash',
  },
  {
    key: 'glm',
    label: 'GLM',
    base_url: 'https://open.bigmodel.cn/api/paas/v4',
    model_name: 'glm-4-flash',
  },
  {
    key: 'custom',
    label: '自定义',
    base_url: '',
    model_name: '',
  },
] as const;

interface InPlaceByokOverlayProps {
  store: FuWriteStore;
}

/**
 * F001 AC-F001-004: Minimal 3-line concentric overlay with top quick-preset pills & single-slot PendingAITask resume.
 * Closing or Esc immediately clears the PendingAITask slot.
 */
export const InPlaceByokOverlay: React.FC<InPlaceByokOverlayProps> = ({ store }) => {
  const open = store.state.byokOverlayOpen;
  const activeProfile = store.activeLlmProfile;

  const [selectedPreset, setSelectedPreset] = useState<string>('deepseek');
  const [baseUrl, setBaseUrl] = useState('https://api.deepseek.com/v1');
  const [modelName, setModelName] = useState('deepseek-chat');
  const [apiKey, setApiKey] = useState('');
  const [testing, setTesting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [shaking, setShaking] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setApiKey('');
    if (activeProfile) {
      setSelectedPreset(activeProfile.preset_key ?? 'custom');
      setBaseUrl(activeProfile.base_url);
      setModelName(activeProfile.model_name);
    }
  }, [open, activeProfile]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        store.closeByokOverlay();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, store]);

  if (!open) return null;

  const triggerShake = (msg: string) => {
    setErrorMsg(msg);
    setShaking(true);
    playSound('shake', store.state.appPref.sound_enabled);
    window.setTimeout(() => setShaking(false), 280);
  };

  const handlePickPreset = (key: string) => {
    setSelectedPreset(key);
    setErrorMsg(null);
    const existing = store.state.llmProfiles.find((p) => p.preset_key === key);
    if (existing) {
      setBaseUrl(existing.base_url);
      setModelName(existing.model_name);
      return;
    }
    const preset = QUICK_PRESETS.find((p) => p.key === key);
    if (preset) {
      setBaseUrl(preset.base_url);
      setModelName(preset.model_name);
    }
  };

  const handleSaveAndResume = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!baseUrl.trim() || !modelName.trim() || !apiKey.trim()) {
      triggerShake('请填写完整接口地址、模型与 API Key');
      return;
    }
    setTesting(true);
    setErrorMsg(null);
    try {
      const presetObj = QUICK_PRESETS.find((p) => p.key === selectedPreset);
      const existingCard =
        selectedPreset !== 'custom'
          ? store.state.llmProfiles.find((p) => p.preset_key === selectedPreset)
          : undefined;

      const saved = await store.saveLlmProfile({
        profile_id: existingCard?.profile_id ?? null,
        preset_key: selectedPreset === 'custom' ? null : selectedPreset,
        provider_name: existingCard?.provider_name ?? presetObj?.label ?? '自定义',
        base_url: baseUrl.trim(),
        model_name: modelName.trim(),
        api_key: apiKey.trim(),
        activate: true,
      });

      const testOut = await store.testLlmProfile({ profile_id: saved.profile_id });
      if (testOut.result.conn_status !== 'CONNECTED') {
        triggerShake(testOut.result.message);
        return;
      }

      playSound('confirm', store.state.appPref.sound_enabled);
      await store.resumePendingAiTask();
    } catch (err) {
      triggerShake(parseAppError(err).message);
    } finally {
      setTesting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[3px]"
      onMouseDown={store.closeByokOverlay}
    >
      <form
        onSubmit={handleSaveAndResume}
        onMouseDown={(e) => e.stopPropagation()}
        className={`capsule-focus-shell anim-pop-in w-[420px] rounded-[20px] border p-4 ${shaking ? 'anim-shake' : ''}`}
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
          boxShadow: 'var(--shadow-float)',
        }}
        role="dialog"
        aria-modal="true"
        aria-label="配置模型接口"
      >
        {/* Header: sprite + title + close */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CopilotSprite mood={testing ? 'thinking' : 'curious'} size={20} />
            <span className="text-[13.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>
              配置模型
            </span>
          </div>
          <button
            type="button"
            onClick={store.closeByokOverlay}
            aria-label="关闭浮层"
            className="cursor-pointer rounded-lg p-1 hover:bg-[var(--bg-surface-hover)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={15} />
          </button>
        </div>

        {/* Quick preset pills: DeepSeek | MiMo | GLM | 自定义 */}
        <div className="mt-3 flex items-center gap-1.5">
          {QUICK_PRESETS.map((p) => {
            const active = selectedPreset === p.key;
            return (
              <button
                key={p.key}
                type="button"
                onClick={() => handlePickPreset(p.key)}
                className="cursor-pointer whitespace-nowrap shrink-0 rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-colors"
                style={{
                  backgroundColor: active ? 'var(--accent)' : 'var(--bg-input)',
                  color: active ? 'var(--text-on-accent)' : 'var(--text-secondary)',
                }}
              >
                {p.label}
              </button>
            );
          })}
        </div>

        {/* 3 minimal concentric rows */}
        <div className="mt-3 space-y-2">
          <div className="rounded-[12px] px-3 py-2" style={{ backgroundColor: 'var(--bg-input)' }}>
            <input
              type="text"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="接口地址（https://...）"
              aria-label="接口地址"
              className="no-focus-ring selectable-text w-full bg-transparent text-[12.5px] outline-none"
              style={{ color: 'var(--text-primary)' }}
            />
          </div>
          <div className="rounded-[12px] px-3 py-2" style={{ backgroundColor: 'var(--bg-input)' }}>
            <input
              type="text"
              value={modelName}
              onChange={(e) => setModelName(e.target.value)}
              placeholder="模型名称（如 deepseek-chat）"
              aria-label="模型名称"
              className="no-focus-ring selectable-text w-full bg-transparent text-[12.5px] outline-none"
              style={{ color: 'var(--text-primary)' }}
            />
          </div>
          <div className="rounded-[12px] px-3 py-2" style={{ backgroundColor: 'var(--bg-input)' }}>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="API Key（仅本机加密保存）"
              aria-label="API Key"
              autoFocus
              className="no-focus-ring selectable-text w-full bg-transparent text-[12.5px] outline-none"
              style={{ color: 'var(--text-primary)' }}
            />
          </div>
        </div>

        {errorMsg && (
          <p className="mt-2 text-[11.5px]" style={{ color: 'var(--danger)' }}>
            {errorMsg}
          </p>
        )}

        <div className="mt-3.5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={store.closeByokOverlay}
            className="cursor-pointer whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 text-[12px] hover:bg-[var(--bg-surface-hover)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            取消
          </button>
          <button
            type="submit"
            disabled={testing}
            className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg px-3.5 py-1.5 text-[12px] font-medium disabled:opacity-60"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
          >
            {testing && <Loader2 size={13} className="animate-spin" />}
            {store.state.pendingAiTask ? '测通并继续' : '保存并测连通'}
          </button>
        </div>
      </form>
    </div>
  );
};
