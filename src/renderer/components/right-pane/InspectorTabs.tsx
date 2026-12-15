import React, { useEffect, useState } from 'react';
import Editor from '@monaco-editor/react';
import { Wrench, FileDiff, Activity, Puzzle, X, FileCode } from 'lucide-react';
import { useLayoutStore, type InspectorTabId } from '../../stores/layout-store';
import { useInspectorStore } from '../../stores/inspector-store';
import { useSettingsStore } from '../../stores/settings-store';
import { ToolCallsTab } from './ToolCallsTab';
import { DiffTab } from './DiffTab';
import { StatusTab } from './StatusTab';
import { ExtensionsTab } from './ExtensionsTab';

interface InspectorTabsProps {
  onRefreshStats: () => Promise<void>;
  onCompact: () => Promise<void>;
  onRestartAgent: () => void;
}

export const InspectorTabs: React.FC<InspectorTabsProps> = ({
  onRefreshStats,
  onCompact,
  onRestartAgent
}) => {
  const { activeInspectorTab, setActiveInspectorTab, previewFilePath, setPreviewFilePath } =
    useLayoutStore();
  const { toolCalls, diffs, pendingDialogs } = useInspectorStore();
  const theme = useSettingsStore((s) => s.settings.theme);

  const [previewContent, setPreviewContent] = useState<string>('');
  const [previewError, setPreviewError] = useState<string | null>(null);

  useEffect(() => {
    if (!previewFilePath) return;
    setPreviewError(null);
    void window.piApi
      .readFile(previewFilePath)
      .then((res) => setPreviewContent(res.content))
      .catch((err) => setPreviewError((err as Error).message));
  }, [previewFilePath]);

  const tabs: Array<{ id: InspectorTabId; label: string; icon: React.ReactNode; badge?: number }> =
    [
      {
        id: 'tools',
        label: 'Tool Calls',
        icon: <Wrench className="w-3.5 h-3.5" />,
        badge: pendingDialogs.length > 0 ? pendingDialogs.length : toolCalls.length || undefined
      },
      {
        id: 'diff',
        label: 'Diff',
        icon: <FileDiff className="w-3.5 h-3.5" />,
        badge: diffs.length || undefined
      },
      {
        id: 'status',
        label: 'Status',
        icon: <Activity className="w-3.5 h-3.5" />
      },
      {
        id: 'extensions',
        label: 'Extensions',
        icon: <Puzzle className="w-3.5 h-3.5" />
      }
    ];

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* File preview drawer when user clicks preview icon in file tree */}
      {previewFilePath && (
        <div className="h-1/2 border-b border-border-strong flex flex-col min-h-0 bg-surface-0">
          <div className="px-2.5 py-1.5 bg-surface-2 border-b border-border-subtle flex items-center justify-between text-xs shrink-0">
            <span className="inline-flex items-center gap-1.5 font-mono text-slate-800 dark:text-slate-200 truncate">
              <FileCode className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              {previewFilePath}
            </span>
            <button
              onClick={() => setPreviewFilePath(null)}
              className="p-0.5 rounded hover:bg-surface-3 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {previewError ? (
            <div className="p-3 text-xs text-rose-600 dark:text-rose-400">{previewError}</div>
          ) : (
            <div className="flex-1 min-h-0">
              <Editor
                height="100%"
                theme={theme === 'light' ? 'vs' : 'vs-dark'}
                path={previewFilePath}
                value={previewContent}
                options={{
                  readOnly: true,
                  minimap: { enabled: false },
                  fontSize: 12,
                  scrollBeyondLastLine: false,
                  automaticLayout: true
                }}
              />
            </div>
          )}
        </div>
      )}

      {/* Tab bar */}
      <div className="flex items-center border-b border-border-subtle bg-surface-1 shrink-0">
        {tabs.map((tab) => {
          const active = activeInspectorTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveInspectorTab(tab.id)}
              className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 px-2 text-xs font-medium border-b-2 transition-colors ${
                active
                  ? 'border-blue-500 text-slate-900 dark:text-slate-100 bg-surface-2/50'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-surface-2/30'
              }`}
            >
              {tab.icon}
              <span className="truncate">{tab.label}</span>
              {tab.badge !== undefined && (
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full ${
                    tab.id === 'tools' && pendingDialogs.length > 0
                      ? 'bg-amber-500/20 dark:bg-amber-500/30 text-amber-700 dark:text-amber-300'
                      : 'bg-surface-3 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab content */}
      <div className="flex-1 min-h-0 overflow-hidden">
        {activeInspectorTab === 'tools' && <ToolCallsTab />}
        {activeInspectorTab === 'diff' && <DiffTab />}
        {activeInspectorTab === 'status' && (
          <StatusTab onRefreshStats={onRefreshStats} onCompact={onCompact} />
        )}
        {activeInspectorTab === 'extensions' && (
          <ExtensionsTab onRestartAgent={onRestartAgent} />
        )}
      </div>
    </div>
  );
};
