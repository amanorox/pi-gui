import React from 'react';
import {
  FolderOpen,
  Settings,
  RefreshCw,
  Brain,
  Cpu,
  AlertCircle,
  CheckCircle2,
  Loader2,
  PowerOff
} from 'lucide-react';
import type { ThinkingLevel } from '@shared/rpc-types';
import { useSettingsStore } from '../../stores/settings-store';

interface HeaderBarProps {
  onSelectWorkspace: () => void;
  onRestartAgent: () => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({ onSelectWorkspace, onRestartAgent }) => {
  const {
    settings,
    processInfo,
    sessionState,
    availableModels,
    availableThinkingLevels,
    selectModel,
    selectThinkingLevel,
    setSettingsModalOpen
  } = useSettingsStore();

  const currentModelKey = sessionState?.model
    ? `${sessionState.model.provider}::${sessionState.model.id}`
    : '';

  const statusBadge = () => {
    switch (processInfo.status) {
      case 'connected':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 rounded-full">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Connected
          </span>
        );
      case 'streaming':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs text-blue-400 bg-blue-500/10 border border-blue-500/30 px-2 py-0.5 rounded-full">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            Streaming
          </span>
        );
      case 'compacting':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs text-amber-400 bg-amber-500/10 border border-amber-500/30 px-2 py-0.5 rounded-full">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            Compacting
          </span>
        );
      case 'starting':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs text-sky-400 bg-sky-500/10 border border-sky-500/30 px-2 py-0.5 rounded-full">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            Starting...
          </span>
        );
      case 'crashed':
        return (
          <span
            className="inline-flex items-center gap-1.5 text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 px-2 py-0.5 rounded-full"
            title={processInfo.error}
          >
            <AlertCircle className="w-3.5 h-3.5" />
            Crashed
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-400 bg-slate-500/10 border border-slate-500/30 px-2 py-0.5 rounded-full">
            <PowerOff className="w-3.5 h-3.5" />
            Disconnected
          </span>
        );
    }
  };

  return (
    <header className="h-12 shrink-0 bg-surface-1 border-b border-border-subtle px-3 flex items-center justify-between gap-3">
      {/* Left: App title & Workspace picker */}
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="flex items-center gap-1.5 font-semibold text-sm text-slate-100 shrink-0">
          <span className="w-6 h-6 rounded-md bg-blue-600/20 border border-blue-500/40 flex items-center justify-center text-blue-400 font-mono text-xs">
            π
          </span>
          <span className="hidden xl:inline">Pi Coding Agent</span>
        </div>

        <button
          onClick={onSelectWorkspace}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-surface-2 hover:bg-surface-3 border border-border-subtle text-xs text-slate-200 transition-colors max-w-[320px]"
          title={settings.workspacePath || 'プロジェクトフォルダを選択'}
        >
          <FolderOpen className="w-3.5 h-3.5 text-blue-400 shrink-0" />
          <span className="truncate font-mono">
            {settings.workspacePath || 'Select Workspace...'}
          </span>
        </button>
      </div>

      {/* Center: Model & Thinking level selectors */}
      <div className="flex items-center gap-2 min-w-0">
        <div className="flex items-center gap-1.5 bg-surface-2 border border-border-subtle rounded-md px-2 py-1">
          <Cpu className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <select
            aria-label="LLM Model"
            value={currentModelKey}
            disabled={availableModels.length === 0 || processInfo.status === 'disconnected'}
            onChange={(e) => {
              const [provider, modelId] = e.target.value.split('::');
              if (provider && modelId) {
                void selectModel(provider, modelId);
              }
            }}
            className="bg-transparent text-xs text-slate-100 focus:outline-none max-w-[240px] cursor-pointer"
          >
            {availableModels.length === 0 ? (
              <option value="" className="bg-surface-1">
                No models available
              </option>
            ) : (
              availableModels.map((m) => {
                const key = `${m.provider}::${m.id}`;
                return (
                  <option key={key} value={key} className="bg-surface-1 text-slate-100">
                    {m.provider} / {m.name || m.id}
                  </option>
                );
              })
            )}
          </select>
        </div>

        <div className="flex items-center gap-1.5 bg-surface-2 border border-border-subtle rounded-md px-2 py-1">
          <Brain className="w-3.5 h-3.5 text-purple-400 shrink-0" />
          <select
            aria-label="Thinking Level"
            value={sessionState?.thinkingLevel ?? 'off'}
            disabled={availableThinkingLevels.length <= 1 || processInfo.status === 'disconnected'}
            onChange={(e) => {
              void selectThinkingLevel(e.target.value as ThinkingLevel);
            }}
            className="bg-transparent text-xs text-slate-100 focus:outline-none cursor-pointer"
          >
            {availableThinkingLevels.map((level) => (
              <option key={level} value={level} className="bg-surface-1 text-slate-100">
                Thinking: {level}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Right: Status badge, Restart, Settings */}
      <div className="flex items-center gap-2 shrink-0">
        {statusBadge()}

        <button
          onClick={onRestartAgent}
          className="p-1.5 rounded-md hover:bg-surface-2 text-slate-400 hover:text-slate-100 transition-colors"
          title="Pi Agent プロセスを再起動"
        >
          <RefreshCw className="w-4 h-4" />
        </button>

        <button
          onClick={() => setSettingsModalOpen(true)}
          className="p-1.5 rounded-md hover:bg-surface-2 text-slate-400 hover:text-slate-100 transition-colors"
          title="設定"
        >
          <Settings className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
};
