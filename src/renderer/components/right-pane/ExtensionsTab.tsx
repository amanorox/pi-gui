import React, { useEffect, useState } from 'react';
import {
  Puzzle,
  Plus,
  RefreshCw,
  Trash2,
  Terminal,
  Server,
  Search
} from 'lucide-react';
import type { ExtensionItem } from '@shared/domain-types';
import { useInspectorStore } from '../../stores/inspector-store';
import { useSettingsStore } from '../../stores/settings-store';

interface ExtensionsTabProps {
  onRestartAgent: () => void;
}

export const ExtensionsTab: React.FC<ExtensionsTabProps> = ({ onRestartAgent }) => {
  const { extensions, setExtensions, logs, clearLogsLocal, pushToast } = useInspectorStore();
  const slashCommands = useSettingsStore((s) => s.slashCommands);

  const [subTab, setSubTab] = useState<'manage' | 'commands' | 'logs'>('manage');
  const [showAddForm, setShowAddForm] = useState(false);
  const [addType, setAddType] = useState<'mcp' | 'extension'>('mcp');
  const [scope, setScope] = useState<'global' | 'project'>('project');
  const [mcpName, setMcpName] = useState('');
  const [mcpTransport, setMcpTransport] = useState<'stdio' | 'http'>('stdio');
  const [mcpCommand, setMcpCommand] = useState('');
  const [mcpArgs, setMcpArgs] = useState('');
  const [mcpUrl, setMcpUrl] = useState('');
  const [extPath, setExtPath] = useState('');
  const [logFilter, setLogFilter] = useState('');

  const loadExtensions = async () => {
    const list = await window.piApi.listExtensions();
    setExtensions(list);
  };

  useEffect(() => {
    void loadExtensions();
  }, []);

  const handleToggle = async (item: ExtensionItem) => {
    const updated = await window.piApi.toggleExtension(item, !item.enabled);
    setExtensions(updated);
    pushToast('設定を更新しました。反映するには Agent を再起動してください。', 'info');
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (addType === 'mcp') {
        if (!mcpName.trim()) return;
        const updated = await window.piApi.addMcpServer({
          name: mcpName.trim(),
          scope,
          transport: mcpTransport,
          command: mcpTransport === 'stdio' ? mcpCommand.trim() : undefined,
          args:
            mcpTransport === 'stdio' && mcpArgs.trim()
              ? mcpArgs.trim().split(/\s+/)
              : undefined,
          url: mcpTransport === 'http' ? mcpUrl.trim() : undefined
        });
        setExtensions(updated);
        setMcpName('');
        setMcpCommand('');
        setMcpArgs('');
        setMcpUrl('');
      } else {
        if (!extPath.trim()) return;
        const updated = await window.piApi.addExtensionPath({
          pathOrSpec: extPath.trim(),
          scope
        });
        setExtensions(updated);
        setExtPath('');
      }
      setShowAddForm(false);
      pushToast('追加しました。反映するには Agent を再起動してください。', 'info');
    } catch (err) {
      pushToast(`追加に失敗: ${(err as Error).message}`, 'error');
    }
  };

  const handleClearLogs = async () => {
    await window.piApi.clearLogs();
    clearLogsLocal();
  };

  const filteredLogs = logFilter.trim()
    ? logs.filter(
        (l) =>
          l.message.toLowerCase().includes(logFilter.toLowerCase()) ||
          l.source.toLowerCase().includes(logFilter.toLowerCase()) ||
          (l.detail?.toLowerCase().includes(logFilter.toLowerCase()) ?? false)
      )
    : logs;

  return (
    <div className="flex flex-col h-full min-h-0 text-xs">
      {/* Sub-navigation */}
      <div className="px-2.5 py-1.5 border-b border-border-subtle flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1">
          {(['manage', 'commands', 'logs'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setSubTab(t)}
              className={`px-2 py-1 rounded text-[11px] font-medium ${
                subTab === t
                  ? 'bg-blue-600/15 dark:bg-blue-600/25 text-blue-700 dark:text-blue-300 border border-blue-500/40'
                  : 'text-slate-500 dark:text-slate-400 hover:bg-surface-2'
              }`}
            >
              {t === 'manage'
                ? `Extensions (${extensions.length})`
                : t === 'commands'
                  ? `Commands (${slashCommands.length})`
                  : `Logs (${logs.length})`}
            </button>
          ))}
        </div>

        <button
          onClick={onRestartAgent}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-surface-2 hover:bg-surface-3 text-[11px] text-slate-700 dark:text-slate-300"
          title="設定反映のため Agent を再起動"
        >
          <RefreshCw className="w-3 h-3" />
          Reload
        </button>
      </div>

      {/* Manage Extensions & MCP */}
      {subTab === 'manage' && (
        <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5 select-text">
          <div className="flex items-center justify-between">
            <span className="text-slate-500 dark:text-slate-400">settings.json / mcp.json</span>
            <button
              onClick={() => setShowAddForm((v) => !v)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-blue-600/15 dark:bg-blue-600/20 hover:bg-blue-600/25 dark:hover:bg-blue-600/35 border border-blue-500/40 text-blue-700 dark:text-blue-300 text-[11px]"
            >
              <Plus className="w-3 h-3" />
              追加
            </button>
          </div>

          {showAddForm && (
            <form
              onSubmit={(e) => void handleAddSubmit(e)}
              className="p-3 rounded-lg bg-surface-0 border border-border-strong space-y-2"
            >
              <div className="flex items-center gap-2">
                <select
                  value={addType}
                  onChange={(e) => setAddType(e.target.value as 'mcp' | 'extension')}
                  className="bg-surface-1 border border-border-subtle rounded px-2 py-1 text-slate-900 dark:text-slate-100"
                >
                  <option value="mcp">MCP サーバー</option>
                  <option value="extension">Extension パス</option>
                </select>
                <select
                  value={scope}
                  onChange={(e) => setScope(e.target.value as 'global' | 'project')}
                  className="bg-surface-1 border border-border-subtle rounded px-2 py-1 text-slate-900 dark:text-slate-100"
                >
                  <option value="project">Project (.pi/)</option>
                  <option value="global">Global (~/.pi/agent/)</option>
                </select>
              </div>

              {addType === 'mcp' ? (
                <>
                  <input
                    required
                    value={mcpName}
                    onChange={(e) => setMcpName(e.target.value)}
                    placeholder="サーバー名 (例: github)"
                    className="w-full bg-surface-1 border border-border-subtle rounded px-2 py-1 text-slate-900 dark:text-slate-100"
                  />
                  <select
                    value={mcpTransport}
                    onChange={(e) => setMcpTransport(e.target.value as 'stdio' | 'http')}
                    className="w-full bg-surface-1 border border-border-subtle rounded px-2 py-1 text-slate-900 dark:text-slate-100"
                  >
                    <option value="stdio">stdio (コマンド起動)</option>
                    <option value="http">HTTP / SSE URL</option>
                  </select>
                  {mcpTransport === 'stdio' ? (
                    <>
                      <input
                        required
                        value={mcpCommand}
                        onChange={(e) => setMcpCommand(e.target.value)}
                        placeholder="Command (例: npx)"
                        className="w-full bg-surface-1 border border-border-subtle rounded px-2 py-1 font-mono text-slate-900 dark:text-slate-100"
                      />
                      <input
                        value={mcpArgs}
                        onChange={(e) => setMcpArgs(e.target.value)}
                        placeholder="Args (スペース区切り 例: -y @modelcontextprotocol/server-filesystem .)"
                        className="w-full bg-surface-1 border border-border-subtle rounded px-2 py-1 font-mono text-slate-900 dark:text-slate-100"
                      />
                    </>
                  ) : (
                    <input
                      required
                      value={mcpUrl}
                      onChange={(e) => setMcpUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full bg-surface-1 border border-border-subtle rounded px-2 py-1 font-mono text-slate-900 dark:text-slate-100"
                    />
                  )}
                </>
              ) : (
                <input
                  required
                  value={extPath}
                  onChange={(e) => setExtPath(e.target.value)}
                  placeholder="Extension ファイルパス (例: ./extensions/my-ext.ts)"
                  className="w-full bg-surface-1 border border-border-subtle rounded px-2 py-1 font-mono text-slate-900 dark:text-slate-100"
                />
              )}

              <div className="flex justify-end gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="px-2 py-1 rounded hover:bg-surface-2 text-slate-600 dark:text-slate-400"
                >
                  キャンセル
                </button>
                <button
                  type="submit"
                  className="px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white"
                >
                  保存
                </button>
              </div>
            </form>
          )}

          {extensions.length === 0 ? (
            <div className="py-8 text-center text-slate-500">
              <Puzzle className="w-6 h-6 mx-auto mb-2 opacity-40" />
              登録済みの拡張機能・MCPサーバーはありません
            </div>
          ) : (
            extensions.map((item) => (
              <div
                key={item.id}
                className="p-2.5 rounded-lg bg-surface-0 border border-border-subtle flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    {item.kind === 'mcp' ? (
                      <Server className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    ) : (
                      <Puzzle className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 shrink-0" />
                    )}
                    <span className="font-medium text-slate-900 dark:text-slate-100 truncate">{item.name}</span>
                    <span className="text-[10px] uppercase px-1 rounded bg-surface-2 text-slate-500 dark:text-slate-400">
                      {item.scope}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 truncate mt-0.5">
                    {item.source || item.url || `${item.command ?? ''} ${(item.args ?? []).join(' ')}`}
                  </div>
                </div>

                <label className="inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={item.enabled}
                    onChange={() => void handleToggle(item)}
                    className="rounded border-border-strong bg-surface-1"
                  />
                </label>
              </div>
            ))
          )}
        </div>
      )}

      {/* Commands from get_commands */}
      {subTab === 'commands' && (
        <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5 select-text">
          {slashCommands.length === 0 ? (
            <div className="py-8 text-center text-slate-500">登録済みスラッシュコマンドはありません</div>
          ) : (
            slashCommands.map((cmd, idx) => (
              <div
                key={`${cmd.source}-${cmd.name}-${idx}`}
                className="p-2 rounded-lg bg-surface-0 border border-border-subtle"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-blue-700 dark:text-blue-300">/{cmd.name}</span>
                  <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-surface-2 text-slate-500 dark:text-slate-400">
                    {cmd.source}
                  </span>
                </div>
                {cmd.description && (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{cmd.description}</div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* Diagnostic Logs (stderr + extension_error) */}
      {subTab === 'logs' && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="px-2.5 py-1.5 border-b border-border-subtle flex items-center gap-2 shrink-0">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-2 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={logFilter}
                onChange={(e) => setLogFilter(e.target.value)}
                placeholder="ログをフィルタ..."
                className="w-full bg-surface-0 border border-border-subtle rounded pl-7 pr-2 py-1 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>
            <button
              onClick={() => void handleClearLogs()}
              className="p-1 rounded hover:bg-surface-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
              title="ログをクリア"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1 font-mono text-[11px] bg-surface-0 select-text">
            {filteredLogs.length === 0 ? (
              <div className="py-8 text-center text-slate-500 font-sans">
                <Terminal className="w-5 h-5 mx-auto mb-1.5 opacity-40" />
                診断ログはありません
              </div>
            ) : (
              filteredLogs.map((l) => (
                <div
                  key={l.id}
                  className={`p-1.5 rounded border ${
                    l.level === 'error'
                      ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-300 dark:border-rose-500/30 text-rose-800 dark:text-rose-200'
                      : l.level === 'warn'
                        ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-300 dark:border-amber-500/30 text-amber-800 dark:text-amber-200'
                        : 'bg-surface-1 border-border-subtle text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-2 text-[10px] opacity-70 mb-0.5">
                    <span>{new Date(l.timestamp).toLocaleTimeString()}</span>
                    <span className="uppercase">[{l.source}]</span>
                  </div>
                  <div className="whitespace-pre-wrap break-all">{l.message}</div>
                  {l.detail && <div className="text-[10px] opacity-65 mt-0.5">{l.detail}</div>}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
