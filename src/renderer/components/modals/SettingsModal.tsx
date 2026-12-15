import React, { useState, useEffect } from 'react';
import { X, ShieldAlert, Terminal, RefreshCw, Save, Sun, Moon, Palette } from 'lucide-react';
import type { AppSettings, AppTheme, ShellPreference } from '@shared/domain-types';
import { useSettingsStore } from '../../stores/settings-store';

interface SettingsModalProps {
  onRestartAgent: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ onRestartAgent }) => {
  const { settings, settingsModalOpen, setSettingsModalOpen, updateSettings } = useSettingsStore();
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (settingsModalOpen) {
      setDraft(settings);
    }
  }, [settingsModalOpen, settings]);

  if (!settingsModalOpen) return null;

  const needsRestart =
    draft.piCliPath !== settings.piCliPath ||
    draft.shellPreference !== settings.shellPreference ||
    draft.customShellPath !== settings.customShellPath ||
    draft.hitlAlwaysApproveTools !== settings.hitlAlwaysApproveTools ||
    draft.hitlGuardDangerous !== settings.hitlGuardDangerous;

  const handleSave = async (restartAfter: boolean) => {
    setSaving(true);
    try {
      await updateSettings(draft);
      setSettingsModalOpen(false);
      if (restartAfter) {
        onRestartAgent();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 dark:bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-surface-1 border border-border-strong rounded-xl w-full max-w-lg shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-border-subtle">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">設定 (Pi Coding Agent GUI)</h2>
          <button
            onClick={() => setSettingsModalOpen(false)}
            className="p-1 rounded hover:bg-surface-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4 max-h-[70vh] overflow-y-auto text-xs select-text">
          {/* Appearance / Theme */}
          <section className="space-y-2.5">
            <h3 className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <Palette className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              外観・テーマ
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'dark', label: 'ダークテーマ', desc: '暗い環境向けの標準テーマ', icon: Moon },
                  { id: 'light', label: 'ライトテーマ', desc: '明るい環境向けのライト配色', icon: Sun }
                ] as Array<{ id: AppTheme; label: string; desc: string; icon: typeof Moon }>
              ).map(({ id, label, desc, icon: Icon }) => {
                const selected = draft.theme === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setDraft({ ...draft, theme: id })}
                    className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-left transition-colors ${
                      selected
                        ? 'bg-blue-600/10 dark:bg-blue-600/20 border-blue-500 text-slate-900 dark:text-slate-100'
                        : 'bg-surface-0 border-border-subtle hover:bg-surface-2 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        selected ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="font-medium">{label}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{desc}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Pi CLI & Shell */}
          <section className="space-y-2.5 pt-2 border-t border-border-subtle">
            <h3 className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <Terminal className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              実行環境・シェル設定
            </h3>
            <div>
              <label className="block text-slate-600 dark:text-slate-400 mb-1">
                Pi CLI パス（空欄で自動検出: ローカル/グローバル `@earendil-works/pi-coding-agent`）
              </label>
              <input
                type="text"
                value={draft.piCliPath}
                onChange={(e) => setDraft({ ...draft, piCliPath: e.target.value })}
                placeholder="自動検出"
                className="w-full bg-surface-0 border border-border-subtle rounded-md px-2.5 py-1.5 text-slate-900 dark:text-slate-100 font-mono focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-slate-600 dark:text-slate-400 mb-1">シェル環境 (Windows)</label>
              <select
                value={draft.shellPreference}
                onChange={(e) =>
                  setDraft({ ...draft, shellPreference: e.target.value as ShellPreference })
                }
                className="w-full bg-surface-0 border border-border-subtle rounded-md px-2.5 py-1.5 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
              >
                <option value="auto">Auto (Pi デフォルト)</option>
                <option value="powershell">Windows PowerShell (powershell.exe)</option>
                <option value="pwsh">PowerShell 7 (pwsh.exe)</option>
                <option value="cmd">Command Prompt (cmd.exe)</option>
                <option value="git-bash">Git Bash</option>
                <option value="custom">カスタムパス指定</option>
              </select>
            </div>

            {draft.shellPreference === 'custom' && (
              <div>
                <label className="block text-slate-600 dark:text-slate-400 mb-1">カスタムシェル実行ファイルパス</label>
                <input
                  type="text"
                  value={draft.customShellPath}
                  onChange={(e) => setDraft({ ...draft, customShellPath: e.target.value })}
                  placeholder="C:\Program Files\Git\bin\bash.exe"
                  className="w-full bg-surface-0 border border-border-subtle rounded-md px-2.5 py-1.5 text-slate-900 dark:text-slate-100 font-mono focus:outline-none focus:border-blue-500"
                />
              </div>
            )}
          </section>

          {/* HITL Security */}
          <section className="space-y-2.5 pt-2 border-t border-border-subtle">
            <h3 className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              ツール実行承認 (Human-in-the-loop ガード Extension)
            </h3>

            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.hitlGuardDangerous}
                onChange={(e) => setDraft({ ...draft, hitlGuardDangerous: e.target.checked })}
                className="mt-0.5 rounded border-border-strong bg-surface-0"
              />
              <div>
                <div className="text-slate-800 dark:text-slate-200 font-medium">
                  危険コマンド・ワークスペース外書き込みの承認を必須にする
                </div>
                <div className="text-slate-500 dark:text-slate-400">
                  `rm -rf`, `git reset --hard`, ワークスペース外への `write/edit` 実行前に承認ダイアログを表示します。
                </div>
              </div>
            </label>

            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.hitlAlwaysApproveTools}
                onChange={(e) => setDraft({ ...draft, hitlAlwaysApproveTools: e.target.checked })}
                className="mt-0.5 rounded border-border-strong bg-surface-0"
              />
              <div>
                <div className="text-slate-800 dark:text-slate-200 font-medium">
                  すべての bash / write / edit ツール実行前に承認を要求する
                </div>
                <div className="text-slate-500 dark:text-slate-400">
                  厳格なレビューモード。すべての変更・コマンド実行時に許可/拒否を確認します。
                </div>
              </div>
            </label>
          </section>

          {/* Agent behavior */}
          <section className="space-y-2.5 pt-2 border-t border-border-subtle">
            <h3 className="font-semibold text-slate-700 dark:text-slate-300">エージェント動作</h3>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.autoCompaction}
                onChange={(e) => setDraft({ ...draft, autoCompaction: e.target.checked })}
                className="rounded border-border-strong bg-surface-0"
              />
              <span className="text-slate-800 dark:text-slate-200">コンテキスト上限接近時に自動コンパクションを有効にする</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.autoRetry}
                onChange={(e) => setDraft({ ...draft, autoRetry: e.target.checked })}
                className="rounded border-border-strong bg-surface-0"
              />
              <span className="text-slate-800 dark:text-slate-200">一時的なAPIエラー時に自動リトライを有効にする</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.autoRestartOnCrash}
                onChange={(e) => setDraft({ ...draft, autoRestartOnCrash: e.target.checked })}
                className="rounded border-border-strong bg-surface-0"
              />
              <span className="text-slate-800 dark:text-slate-200">Pi プロセスの異常終了時に自動で再起動する</span>
            </label>
          </section>
        </div>

        <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-border-subtle bg-surface-0/60">
          <button
            onClick={() => setSettingsModalOpen(false)}
            className="px-3 py-1.5 rounded-md text-xs text-slate-700 dark:text-slate-300 hover:bg-surface-2"
          >
            キャンセル
          </button>
          {needsRestart ? (
            <button
              disabled={saving}
              onClick={() => void handleSave(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              保存して Agent 再起動
            </button>
          ) : (
            <button
              disabled={saving}
              onClick={() => void handleSave(false)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white"
            >
              <Save className="w-3.5 h-3.5" />
              保存
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
