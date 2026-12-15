import React, { useState } from 'react';
import {
  Plus,
  MessageSquare,
  Trash2,
  Copy,
  Pencil,
  Download,
  GitFork,
  Check,
  X
} from 'lucide-react';
import type { SessionSummary } from '@shared/domain-types';
import { useSessionStore } from '../../stores/session-store';
import { useSettingsStore } from '../../stores/settings-store';

interface SessionListPanelProps {
  onNewSession: () => Promise<void>;
  onSwitchSession: (sessionPath: string) => Promise<void>;
  onCloneSession: () => Promise<void>;
  onRenameSession: (name: string) => Promise<void>;
  onDeleteSession: (session: SessionSummary) => Promise<void>;
  onExportSession: (format: 'html' | 'md' | 'json') => Promise<void>;
}

function formatRelativeTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return 'たった今';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}分前`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}時間前`;
  return date.toLocaleDateString('ja-JP', { month: 'short', day: 'numeric' });
}

export const SessionListPanel: React.FC<SessionListPanelProps> = ({
  onNewSession,
  onSwitchSession,
  onCloneSession,
  onRenameSession,
  onDeleteSession,
  onExportSession
}) => {
  const { sessions, loadSessionTree } = useSessionStore();
  const sessionState = useSettingsStore((s) => s.sessionState);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  const startRename = (s: SessionSummary) => {
    setEditingId(s.id);
    setEditValue(s.name || s.firstMessage?.slice(0, 40) || '');
  };

  const commitRename = async () => {
    const trimmed = editValue.trim();
    if (trimmed) {
      await onRenameSession(trimmed);
    }
    setEditingId(null);
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="px-2.5 py-2 border-b border-border-subtle flex items-center justify-between gap-1 shrink-0">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Sessions
        </span>
        <div className="flex items-center gap-1 relative">
          <button
            onClick={() => void loadSessionTree()}
            className="p-1 rounded hover:bg-surface-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
            title="セッションツリー表示 (get_tree)"
          >
            <GitFork className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setExportMenuOpen((v) => !v)}
            className="p-1 rounded hover:bg-surface-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
            title="現在のセッションをエクスポート"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
          {exportMenuOpen && (
            <div className="absolute right-0 top-7 z-30 w-36 bg-surface-2 border border-border-strong rounded-md shadow-xl py-1 text-xs">
              <button
                onClick={() => {
                  setExportMenuOpen(false);
                  void onExportSession('html');
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-surface-3 text-slate-800 dark:text-slate-200"
              >
                HTML (.html)
              </button>
              <button
                onClick={() => {
                  setExportMenuOpen(false);
                  void onExportSession('md');
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-surface-3 text-slate-800 dark:text-slate-200"
              >
                Markdown (.md)
              </button>
              <button
                onClick={() => {
                  setExportMenuOpen(false);
                  void onExportSession('json');
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-surface-3 text-slate-800 dark:text-slate-200"
              >
                JSON (.json)
              </button>
            </div>
          )}
          <button
            onClick={() => void onNewSession()}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-600/15 dark:bg-blue-600/20 hover:bg-blue-600/25 dark:hover:bg-blue-600/35 border border-blue-500/40 text-blue-700 dark:text-blue-300 text-[11px] font-medium"
            title="新規セッション作成"
          >
            <Plus className="w-3 h-3" />
            New
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
        {sessions.length === 0 ? (
          <div className="px-2 py-4 text-xs text-slate-500 text-center">
            保存されたセッションはありません
          </div>
        ) : (
          sessions.map((s) => {
            const isActive =
              s.isActive || (sessionState?.sessionId && s.id === sessionState.sessionId);
            const title = s.name || s.firstMessage?.trim() || 'Untitled Session';

            return (
              <div
                key={s.path}
                onClick={() => {
                  if (!isActive && editingId !== s.id) {
                    void onSwitchSession(s.path);
                  }
                }}
                className={`group rounded-md px-2 py-1.5 cursor-pointer border transition-colors ${
                  isActive
                    ? 'bg-blue-600/10 dark:bg-blue-600/15 border-blue-500/40 text-slate-900 dark:text-slate-100'
                    : 'bg-transparent border-transparent hover:bg-surface-2 text-slate-700 dark:text-slate-300'
                }`}
              >
                {editingId === s.id ? (
                  <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    <input
                      autoFocus
                      type="text"
                      value={editValue}
                      onChange={(e) => setEditValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void commitRename();
                        if (e.key === 'Escape') setEditingId(null);
                      }}
                      className="flex-1 min-w-0 bg-surface-0 border border-blue-500 rounded px-1.5 py-0.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none"
                    />
                    <button
                      onClick={() => void commitRename()}
                      className="p-0.5 text-emerald-600 dark:text-emerald-400 hover:bg-surface-3 rounded"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => setEditingId(null)}
                      className="p-0.5 text-slate-500 dark:text-slate-400 hover:bg-surface-3 rounded"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-1.5">
                      <MessageSquare
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isActive ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400 dark:text-slate-500'
                        }`}
                      />
                      <span className="text-xs font-medium truncate flex-1">{title}</span>
                    </div>

                    <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500">
                      <span>
                        {s.messageCount} msgs · {formatRelativeTime(s.modified)}
                      </span>
                      <div
                        className="hidden group-hover:flex items-center gap-0.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {isActive && (
                          <>
                            <button
                              onClick={() => startRename(s)}
                              className="p-0.5 rounded hover:bg-surface-3 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                              title="名称変更"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button
                              onClick={() => void onCloneSession()}
                              className="p-0.5 rounded hover:bg-surface-3 text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400"
                              title="セッションを複製 (clone)"
                            >
                              <Copy className="w-3 h-3" />
                            </button>
                          </>
                        )}
                        <button
                          onClick={() => void onDeleteSession(s)}
                          className="p-0.5 rounded hover:bg-surface-3 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                          title="セッションを削除"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
