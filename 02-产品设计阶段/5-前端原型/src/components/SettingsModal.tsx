import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, FolderOpen, GripVertical, X } from 'lucide-react';
import type { AppStore } from '../store/useAppStore';
import { CopilotSprite } from './CopilotSprite';

interface InPlaceByokOverlayProps {
  store: AppStore;
}

/**
 * In-place 3-line BYOK modal (380x240) when user clicks any AI action while UNCONFIGURED (OP-01).
 * Zero subtitles, zero explanatory prose — fills 3 lines, tests connection, celebrates & resumes pending action.
 */
export const InPlaceByokOverlay: React.FC<InPlaceByokOverlayProps> = ({ store }) => {
  const [baseUrl, setBaseUrl] = useState('https://api.deepseek.com/v1');
  const [modelName, setModelName] = useState('deepseek-chat');
  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [celebrating, setCelebrating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [shaking, setShaking] = useState(false);

  if (!store.byokOverlayOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (testing) return;
    setErrorMsg(null);
    setTesting(true);
    const keyToUse = apiKey.trim() || 'sk-demo-quickstart-7a9f';
    const res = await store.saveAndTestByok(baseUrl, modelName, keyToUse, true);
    setTesting(false);
    if (!res.ok) {
      setErrorMsg(res.error ?? '连接失败');
      setShaking(true);
      window.setTimeout(() => setShaking(false), 300);
      return;
    }
    setCelebrating(true);
    window.setTimeout(() => setCelebrating(false), 400);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-[2px]"
      onClick={store.cancelByokPending}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className={`glass-surface anim-pop-in flex w-[380px] flex-col rounded-2xl border p-4 ${shaking ? 'anim-shake' : ''}`}
        style={{ borderColor: 'var(--border-strong)', boxShadow: 'var(--shadow-float)' }}
      >
        <div className="mb-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CopilotSprite mood={celebrating ? 'celebrate' : testing ? 'thinking' : 'idle'} size={20} />
            <span className="text-[14px] font-medium">连接模型</span>
          </div>
          <button
            type="button"
            onClick={store.cancelByokPending}
            className="cursor-pointer rounded p-1 hover:bg-[var(--bg-surface-hover)]"
            style={{ color: 'var(--text-muted)' }}
            aria-label="关闭"
          >
            <X size={14} />
          </button>
        </div>

        <div className="flex flex-col gap-2.5 text-[12.5px]">
          <label className="flex items-center gap-3">
            <span className="w-10 shrink-0" style={{ color: 'var(--text-secondary)' }}>
              地址
            </span>
            <input
              type="text"
              autoFocus
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://api.deepseek.com/v1"
              className="flex-1 rounded-lg border px-2.5 py-1.5 outline-none"
              style={{
                backgroundColor: 'var(--bg-input)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            />
          </label>

          <label className="flex items-center gap-3">
            <span className="w-10 shrink-0" style={{ color: 'var(--text-secondary)' }}>
              模型
            </span>
            <input
              type="text"
              value={modelName}
              onChange={(e) => setModelName(e.target.value)}
              placeholder="deepseek-chat"
              className="flex-1 rounded-lg border px-2.5 py-1.5 outline-none"
              style={{
                backgroundColor: 'var(--bg-input)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            />
          </label>

          <label className="flex items-center gap-3">
            <span className="w-10 shrink-0" style={{ color: 'var(--text-secondary)' }}>
              密钥
            </span>
            <div
              className="flex flex-1 items-center rounded-lg border px-2.5 py-1.5"
              style={{ backgroundColor: 'var(--bg-input)', borderColor: 'var(--border-hairline)' }}
            >
              <input
                type={showKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="sk-..."
                className="flex-1 bg-transparent outline-none"
                style={{ color: 'var(--text-primary)' }}
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                className="cursor-pointer pl-1"
                style={{ color: 'var(--text-muted)' }}
                aria-label="切换密钥可见性"
              >
                {showKey ? <EyeOff size={13} /> : <Eye size={13} />}
              </button>
            </div>
          </label>
        </div>

        {errorMsg && (
          <p className="mt-2 text-[11.5px]" style={{ color: 'var(--danger)' }}>
            {errorMsg}
          </p>
        )}

        <div className="mt-4 flex items-center justify-between">
          <button
            type="button"
            onClick={store.cancelByokPending}
            className="cursor-pointer rounded-lg px-3 py-1.5 text-[12.5px] hover:bg-[var(--bg-surface-hover)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            取消
          </button>
          <button
            type="submit"
            disabled={testing}
            className="cursor-pointer rounded-lg px-4 py-1.5 text-[12.5px] font-medium transition-transform active:scale-95 disabled:opacity-65"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
          >
            {testing ? '连接中…' : '保存并继续'}
          </button>
        </div>
      </form>
    </div>
  );
};

interface SettingsModalProps {
  store: AppStore;
  open: boolean;
  onClose: () => void;
  onRequestConfirm: (opts: { title: string; content: string; confirmLabel: string; danger?: boolean; onConfirm: () => void }) => void;
}

type SettingsTab = 'model' | 'relwords' | 'general';

export const SettingsModal: React.FC<SettingsModalProps> = ({
  store,
  open,
  onClose,
  onRequestConfirm,
}) => {
  const [tab, setTab] = useState<SettingsTab>('model');

  // Tab 1: Model form
  const [baseUrl, setBaseUrl] = useState('');
  const [modelName, setModelName] = useState('');
  const [keyInput, setKeyInput] = useState('');
  const [keyDirty, setKeyDirty] = useState(false);
  const [testing, setTesting] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  // Tab 2: RelWords
  const [newWord, setNewWord] = useState('');
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  useEffect(() => {
    if (open) {
      setBaseUrl(store.state.llmConfig.base_url);
      setModelName(store.state.llmConfig.model_name);
      setKeyInput(store.state.llmConfig.api_key_masked);
      setKeyDirty(false);
      setErrMsg(null);
    }
  }, [open, store.state.llmConfig]);

  if (!open) return null;

  const cfg = store.state.llmConfig;
  const statusText =
    cfg.conn_status === 'CONNECTED'
      ? `已连通 · ${cfg.last_latency_ms ?? 420}ms`
      : cfg.conn_status === 'AUTH_FAILED'
        ? '鉴权失败'
        : cfg.conn_status === 'UNREACHABLE'
          ? '连接异常'
          : cfg.conn_status === 'CONFIGURED_UNTESTED'
            ? '已保存未测通'
            : '未配置';

  const statusMood =
    cfg.conn_status === 'CONNECTED'
      ? 'celebrate'
      : cfg.conn_status === 'UNCONFIGURED'
        ? 'offline'
        : 'curious';

  const handleTestOrSave = async (isSave: boolean) => {
    setTesting(true);
    setErrMsg(null);
    const res = await store.saveAndTestByok(
      baseUrl,
      modelName,
      keyDirty ? keyInput : '',
      false
    );
    setTesting(false);
    if (!res.ok) {
      setErrMsg(res.error ?? '连接异常');
    } else if (isSave) {
      store.pushToast('已保存配置', { ms: 2000 });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="glass-surface anim-pop-in flex h-[480px] w-[520px] flex-col rounded-2xl border p-5"
        style={{ borderColor: 'var(--border-strong)', boxShadow: 'var(--shadow-float)' }}
      >
        {/* Top macOS Segmented Tabs */}
        <div className="mb-5 flex items-center justify-between">
          <div
            className="grid grid-cols-3 rounded-lg p-0.5 text-[12.5px]"
            style={{ backgroundColor: 'var(--bg-input)' }}
          >
            {(
              [
                ['model', '模型'],
                ['relwords', '关系词'],
                ['general', '通用'],
              ] as Array<[SettingsTab, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className="cursor-pointer rounded-md px-4 py-1 font-medium transition-all"
                style={{
                  backgroundColor: tab === id ? 'var(--bg-surface)' : 'transparent',
                  color: tab === id ? 'var(--text-primary)' : 'var(--text-secondary)',
                  boxShadow: tab === id ? 'var(--shadow-card)' : undefined,
                }}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-md p-1 hover:bg-[var(--bg-surface-hover)]"
            style={{ color: 'var(--text-muted)' }}
            aria-label="关闭设置"
          >
            <X size={16} />
          </button>
        </div>

        {/* Tab 1: Model BYOK */}
        {tab === 'model' && (
          <div className="flex flex-1 flex-col justify-between">
            <div className="flex flex-col gap-4">
              <div
                className="flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-[12.5px]"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
              >
                <CopilotSprite mood={testing ? 'thinking' : statusMood} size={20} />
                <span style={{ color: 'var(--text-primary)' }}>{testing ? '测连通中…' : statusText}</span>
              </div>

              <div className="flex flex-col gap-3 text-[13px]">
                <label className="flex items-center gap-3">
                  <span className="w-12 shrink-0" style={{ color: 'var(--text-secondary)' }}>
                    地址
                  </span>
                  <input
                    type="text"
                    value={baseUrl}
                    onChange={(e) => setBaseUrl(e.target.value)}
                    placeholder="https://api.deepseek.com/v1"
                    className="flex-1 rounded-lg border px-3 py-2 outline-none"
                    style={{
                      backgroundColor: 'var(--bg-input)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </label>

                <label className="flex items-center gap-3">
                  <span className="w-12 shrink-0" style={{ color: 'var(--text-secondary)' }}>
                    模型
                  </span>
                  <input
                    type="text"
                    value={modelName}
                    onChange={(e) => setModelName(e.target.value)}
                    placeholder="deepseek-chat"
                    className="flex-1 rounded-lg border px-3 py-2 outline-none"
                    style={{
                      backgroundColor: 'var(--bg-input)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </label>

                <label className="flex items-center gap-3">
                  <span className="w-12 shrink-0" style={{ color: 'var(--text-secondary)' }}>
                    密钥
                  </span>
                  <input
                    type={keyDirty ? 'password' : 'text'}
                    value={keyInput}
                    onFocus={() => {
                      if (!keyDirty) {
                        setKeyInput('');
                        setKeyDirty(true);
                      }
                    }}
                    onChange={(e) => {
                      setKeyDirty(true);
                      setKeyInput(e.target.value);
                    }}
                    placeholder="sk-..."
                    className="flex-1 rounded-lg border px-3 py-2 outline-none"
                    style={{
                      backgroundColor: 'var(--bg-input)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </label>
              </div>

              {errMsg && (
                <p className="text-[12px]" style={{ color: 'var(--danger)' }}>
                  {errMsg}
                </p>
              )}
            </div>

            <div className="flex items-center justify-between border-t pt-4" style={{ borderColor: 'var(--border-hairline)' }}>
              {cfg.conn_status !== 'UNCONFIGURED' ? (
                <button
                  type="button"
                  onClick={() =>
                    onRequestConfirm({
                      title: '清空配置',
                      content: '将移除钥匙串中的密钥，仅保留本地功能',
                      confirmLabel: '清空',
                      danger: true,
                      onConfirm: () => {
                        store.clearByok();
                        setBaseUrl('');
                        setModelName('');
                        setKeyInput('');
                      },
                    })
                  }
                  className="cursor-pointer rounded-lg px-2.5 py-1.5 text-[12.5px] hover:bg-[var(--danger-soft)]"
                  style={{ color: 'var(--danger)' }}
                >
                  清空配置
                </button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={testing}
                  onClick={() => handleTestOrSave(false)}
                  className="cursor-pointer rounded-lg border px-3.5 py-1.5 text-[12.5px] hover:bg-[var(--bg-surface-hover)] disabled:opacity-50"
                  style={{ borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
                >
                  测连通
                </button>
                <button
                  type="button"
                  disabled={testing}
                  onClick={() => handleTestOrSave(true)}
                  className="cursor-pointer rounded-lg px-4 py-1.5 text-[12.5px] font-medium disabled:opacity-50"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
                >
                  保存
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Preset Relation Words (Drag-reorder flat list) */}
        {tab === 'relwords' && (
          <div className="flex flex-1 flex-col justify-between overflow-hidden">
            <div className="flex flex-1 flex-col gap-3 overflow-hidden">
              <input
                type="text"
                maxLength={12}
                value={newWord}
                onChange={(e) => setNewWord(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && newWord.trim()) {
                    if (store.addRelWord(newWord)) setNewWord('');
                  }
                }}
                placeholder="添加关系词，回车保存"
                className="rounded-xl border px-3 py-2 text-[13px] outline-none"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              />

              <div className="flex flex-1 flex-col gap-1.5 overflow-y-auto pr-1">
                {store.state.relWords.map((w, idx) => (
                  <div
                    key={w.word_id}
                    draggable
                    onDragStart={() => setDragIdx(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragIdx !== null) {
                        store.reorderRelWords(dragIdx, idx);
                        setDragIdx(null);
                      }
                    }}
                    className="group flex items-center justify-between rounded-xl border px-3 py-2 transition-colors hover:border-[var(--border-strong)]"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-hairline)',
                      opacity: dragIdx === idx ? 0.5 : 1,
                    }}
                  >
                    <div className="flex items-center gap-2.5 text-[13px]">
                      <GripVertical size={14} className="cursor-grab" style={{ color: 'var(--text-muted)' }} />
                      <span>{w.label}</span>
                    </div>
                    {store.state.relWords.length > 1 && (
                      <button
                        type="button"
                        onClick={() => store.deleteRelWord(w.word_id)}
                        className="cursor-pointer rounded p-1 opacity-0 transition-opacity hover:bg-[var(--danger-soft)] group-hover:opacity-100"
                        style={{ color: 'var(--danger)' }}
                        aria-label={`删除 ${w.label}`}
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-3 flex justify-end border-t pt-3" style={{ borderColor: 'var(--border-hairline)' }}>
              <button
                type="button"
                onClick={() =>
                  onRequestConfirm({
                    title: '恢复默认',
                    content: '将还原为初始 6 个关系词',
                    confirmLabel: '恢复默认',
                    onConfirm: store.resetRelWords,
                  })
                }
                className="cursor-pointer rounded-lg px-3 py-1.5 text-[12.5px] hover:bg-[var(--bg-surface-hover)]"
                style={{ color: 'var(--text-secondary)' }}
              >
                恢复默认
              </button>
            </div>
          </div>
        )}

        {/* Tab 3: General Preferences (Strictly 4 necessary rows) */}
        {tab === 'general' && (
          <div className="flex flex-col gap-3 text-[13px]">
            <div
              className="flex items-center justify-between rounded-xl border px-4 py-3"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
            >
              <span>轻音效</span>
              <button
                type="button"
                role="switch"
                aria-checked={store.state.pref.sound_enabled}
                onClick={() => store.updatePref({ sound_enabled: !store.state.pref.sound_enabled })}
                className="relative h-6 w-11 cursor-pointer rounded-full transition-colors"
                style={{
                  backgroundColor: store.state.pref.sound_enabled ? 'var(--accent)' : 'var(--border-strong)',
                }}
              >
                <span
                  className="absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform"
                  style={{
                    transform: store.state.pref.sound_enabled ? 'translateX(20px)' : 'translateX(0)',
                  }}
                />
              </button>
            </div>

            <div
              className="flex items-center justify-between rounded-xl border px-4 py-3"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
            >
              <span>废纸篓保留</span>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={store.state.pref.trash_retention_days}
                  onChange={(e) =>
                    store.updatePref({
                      trash_retention_days: Math.max(1, Math.min(365, Number(e.target.value) || 30)),
                    })
                  }
                  className="w-16 rounded-md border px-2 py-1 text-right tabular-nums outline-none"
                  style={{
                    backgroundColor: 'var(--bg-input)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                />
                <span style={{ color: 'var(--text-secondary)' }}>天</span>
              </div>
            </div>

            <div
              className="flex items-center justify-between rounded-xl border px-4 py-3"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
            >
              <span>请求超时</span>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={5}
                  max={120}
                  value={store.state.pref.api_timeout_sec}
                  onChange={(e) =>
                    store.updatePref({
                      api_timeout_sec: Math.max(5, Math.min(120, Number(e.target.value) || 30)),
                    })
                  }
                  className="w-16 rounded-md border px-2 py-1 text-right tabular-nums outline-none"
                  style={{
                    backgroundColor: 'var(--bg-input)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                />
                <span style={{ color: 'var(--text-secondary)' }}>秒</span>
              </div>
            </div>

            <div
              className="flex items-center justify-between gap-3 rounded-xl border px-4 py-3"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
            >
              <div className="min-w-0 flex-1">
                <span className="block">本地数据</span>
                <span className="block truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {store.state.pref.data_dir_path}
                </span>
              </div>
              <button
                type="button"
                onClick={() => store.pushToast('桌面端将打开 Finder 定位本地数据目录', { ms: 2400 })}
                className="flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[12px] hover:bg-[var(--bg-surface-hover)]"
                style={{ borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
              >
                <FolderOpen size={13} />
                <span>打开目录</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
