import React from 'react';
import { GitBranch, Terminal } from 'lucide-react';
import { useInspectorStore } from '../../stores/inspector-store';
import { useSettingsStore } from '../../stores/settings-store';

export const ExtensionStatusBar: React.FC = () => {
  const extensionStatuses = useInspectorStore((s) => s.extensionStatuses);
  const { gitStatus, processInfo, sessionState } = useSettingsStore();

  const entries = Object.entries(extensionStatuses);

  return (
    <footer className="h-6 shrink-0 bg-surface-1 border-t border-border-subtle px-3 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
      <div className="flex items-center gap-3 min-w-0">
        {gitStatus.isGitRepo && gitStatus.branch && (
          <span className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300 shrink-0">
            <GitBranch className="w-3 h-3 text-blue-600 dark:text-blue-400" />
            {gitStatus.branch}
          </span>
        )}
        {sessionState?.sessionName && (
          <span className="truncate text-slate-700 dark:text-slate-300">Session: {sessionState.sessionName}</span>
        )}
        {entries.map(([key, text]) => (
          <span key={key} className="truncate text-slate-700 dark:text-slate-300 border-l border-border-subtle pl-2">
            {text}
          </span>
        ))}
      </div>

      <div className="flex items-center gap-3 shrink-0 font-mono">
        {processInfo.pid && (
          <span className="inline-flex items-center gap-1">
            <Terminal className="w-3 h-3" />
            PID {processInfo.pid}
          </span>
        )}
        <span>Pi RPC</span>
      </div>
    </footer>
  );
};
