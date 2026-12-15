import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FolderOpen,
  Settings,
  RefreshCw,
  Brain,
  Cpu,
  AlertCircle,
  CheckCircle2,
  Loader2,
  PowerOff,
  Search,
  ChevronDown,
  Check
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
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [modelSearch, setModelSearch] = useState('');
  const modelMenuRef = useRef<HTMLDivElement>(null);
  const modelSearchRef = useRef<HTMLInputElement>(null);

  const currentModelKey = sessionState?.model
    ? `${sessionState.model.provider}::${sessionState.model.id}`
    : '';
  const currentModel = availableModels.find(
    (model) => `${model.provider}::${model.id}` === currentModelKey
  );
  const filteredModels = useMemo(() => {
    const query = modelSearch.trim().toLowerCase();
    if (!query) return availableModels;
    return availableModels.filter((model) =>
      `${model.provider} ${model.name || ''} ${model.id}`.toLowerCase().includes(query)
    );
  }, [availableModels, modelSearch]);

  useEffect(() => {
    if (!modelMenuOpen) return;
    modelSearchRef.current?.focus();

    const handlePointerDown = (event: PointerEvent) => {
      if (!modelMenuRef.current?.contains(event.target as Node)) {
        setModelMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setModelMenuOpen(false);
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [modelMenuOpen]);

  useEffect(() => {
    if (!modelMenuOpen) setModelSearch('');
  }, [modelMenuOpen]);

  const statusBadge = () => {
    switch (processInfo.status) {
      case 'connected':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 rounded-full">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Connected
          </span>
        );
      case 'streaming':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs text-blue-700 dark:text-blue-400 bg-blue-500/10 border border-blue-500/30 px-2 py-0.5 rounded-full">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            Streaming
          </span>
        );
      case 'compacting':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400 bg-amber-500/10 border border-amber-500/30 px-2 py-0.5 rounded-full">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            Compacting
          </span>
        );
      case 'starting':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs text-sky-700 dark:text-sky-400 bg-sky-500/10 border border-sky-500/30 px-2 py-0.5 rounded-full">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            Starting...
          </span>
        );
      case 'crashed':
        return (
          <span
            className="inline-flex items-center gap-1.5 text-xs text-rose-700 dark:text-rose-400 bg-rose-500/10 border border-rose-500/30 px-2 py-0.5 rounded-full"
            title={processInfo.error}
          >
            <AlertCircle className="w-3.5 h-3.5" />
            Crashed
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 bg-slate-500/10 border border-slate-500/30 px-2 py-0.5 rounded-full">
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
        <div className="flex items-center gap-1.5 font-semibold text-sm text-slate-900 dark:text-slate-100 shrink-0">
          <span className="w-6 h-6 rounded-md bg-blue-600/15 dark:bg-blue-600/20 border border-blue-500/40 flex items-center justify-center text-blue-600 dark:text-blue-400 font-mono text-xs">
            π
          </span>
          <span className="hidden xl:inline">Pi Coding Agent</span>
        </div>

        <button
          onClick={onSelectWorkspace}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-surface-2 hover:bg-surface-3 border border-border-subtle text-xs text-slate-800 dark:text-slate-200 transition-colors max-w-[320px]"
          title={settings.workspacePath || 'プロジェクトフォルダを選択'}
        >
          <FolderOpen className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
          <span className="truncate font-mono">
            {settings.workspacePath || 'Select Workspace...'}
          </span>
        </button>
      </div>

      {/* Center: Model & Thinking level selectors */}
      <div className="flex items-center gap-2 min-w-0">
        <div ref={modelMenuRef} className="relative">
          <div className="flex items-center gap-1.5 bg-surface-2 border border-border-subtle rounded-md px-2 py-1">
            <Cpu className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
            <button
              type="button"
              aria-label="LLM Model"
              aria-haspopup="listbox"
              aria-expanded={modelMenuOpen}
              disabled={availableModels.length === 0 || processInfo.status === 'disconnected'}
              onClick={() => setModelMenuOpen((open) => !open)}
              className="flex items-center gap-1 min-w-0 max-w-[240px] text-xs text-slate-900 dark:text-slate-100 disabled:text-slate-400 dark:disabled:text-slate-500 disabled:cursor-not-allowed"
            >
              <span className="truncate">
                {availableModels.length === 0
                  ? 'No models available'
                  : currentModel
                    ? `${currentModel.provider} / ${currentModel.name || currentModel.id}`
                    : 'Select model'}
              </span>
              <ChevronDown className="w-3 h-3 shrink-0 text-slate-500 dark:text-slate-400" />
            </button>
          </div>

          {modelMenuOpen && (
            <div className="absolute left-0 top-full z-50 mt-1 w-[280px] rounded-md border border-border-strong bg-surface-1 shadow-xl">
              <div className="border-b border-border-subtle p-2">
                <label className="flex items-center gap-2 rounded border border-border-subtle bg-surface-2 px-2 py-1.5">
                  <Search className="w-3.5 h-3.5 shrink-0 text-slate-500 dark:text-slate-400" />
                  <input
                    ref={modelSearchRef}
                    value={modelSearch}
                    onChange={(event) => setModelSearch(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && filteredModels.length > 0) {
                        const model = filteredModels[0];
                        setModelMenuOpen(false);
                        void selectModel(model.provider, model.id);
                      }
                    }}
                    aria-label="モデルを検索"
                    placeholder="モデル名で検索..."
                    className="min-w-0 flex-1 bg-transparent text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none"
                  />
                </label>
              </div>
              <div role="listbox" aria-label="LLM Models" className="max-h-64 overflow-y-auto p-1">
                {filteredModels.length === 0 ? (
                  <div className="px-2 py-3 text-center text-xs text-slate-500">
                    該当するモデルがありません
                  </div>
                ) : (
                  filteredModels.map((model) => {
                    const key = `${model.provider}::${model.id}`;
                    const selected = key === currentModelKey;
                    return (
                      <button
                        key={key}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        onClick={() => {
                          setModelMenuOpen(false);
                          void selectModel(model.provider, model.id);
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-xs text-slate-800 dark:text-slate-200 hover:bg-surface-3"
                      >
                        <span className="truncate">
                          {model.provider} / {model.name || model.id}
                        </span>
                        {selected && <Check className="w-3.5 h-3.5 shrink-0 text-blue-600 dark:text-blue-400" />}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 bg-surface-2 border border-border-subtle rounded-md px-2 py-1">
          <Brain className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 shrink-0" />
          <select
            aria-label="Thinking Level"
            value={sessionState?.thinkingLevel ?? 'off'}
            disabled={availableThinkingLevels.length <= 1 || processInfo.status === 'disconnected'}
            onChange={(e) => {
              void selectThinkingLevel(e.target.value as ThinkingLevel);
            }}
            className="bg-transparent text-xs text-slate-900 dark:text-slate-100 focus:outline-none cursor-pointer"
          >
            {availableThinkingLevels.map((level) => (
              <option key={level} value={level} className="bg-surface-1 text-slate-900 dark:text-slate-100">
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
          className="p-1.5 rounded-md hover:bg-surface-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
          title="Pi Agent プロセスを再起動"
        >
          <RefreshCw className="w-4 h-4" />
        </button>

        <button
          onClick={() => setSettingsModalOpen(true)}
          className="p-1.5 rounded-md hover:bg-surface-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
          title="設定"
        >
          <Settings className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
};
