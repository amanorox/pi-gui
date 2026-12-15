import React, { useState } from 'react';
import { DiffEditor } from '@monaco-editor/react';
import {
  FileDiff,
  Check,
  Undo2,
  Columns2,
  AlignJustify,
  RefreshCw,
  ListChecks
} from 'lucide-react';
import { useInspectorStore } from '../../stores/inspector-store';
import { useSettingsStore } from '../../stores/settings-store';

export const DiffTab: React.FC = () => {
  const {
    diffs,
    selectedDiffPath,
    diffViewMode,
    setDiffs,
    setSelectedDiffPath,
    setDiffViewMode,
    pushToast
  } = useInspectorStore();
  const theme = useSettingsStore((s) => s.settings.theme);

  const [showHunks, setShowHunks] = useState(false);
  const [busy, setBusy] = useState(false);

  const activeDiff = diffs.find((d) => d.relativePath === selectedDiffPath) ?? diffs[0] ?? null;

  const handleRefresh = async () => {
    setBusy(true);
    try {
      const latest = await window.piApi.getDiffs();
      setDiffs(latest);
    } finally {
      setBusy(false);
    }
  };

  const handleAcceptFile = async (rel: string) => {
    setBusy(true);
    try {
      const updated = await window.piApi.acceptDiffFile(rel);
      setDiffs(updated);
      pushToast(`Accepted changes in ${rel}`, 'info');
    } finally {
      setBusy(false);
    }
  };

  const handleRevertFile = async (rel: string) => {
    setBusy(true);
    try {
      const updated = await window.piApi.revertDiffFile(rel);
      setDiffs(updated);
      pushToast(`Reverted changes in ${rel}`, 'warning');
    } finally {
      setBusy(false);
    }
  };

  const handleAcceptHunk = async (rel: string, idx: number) => {
    setBusy(true);
    try {
      const updated = await window.piApi.acceptDiffHunk(rel, idx);
      setDiffs(updated);
    } finally {
      setBusy(false);
    }
  };

  const handleRevertHunk = async (rel: string, idx: number) => {
    setBusy(true);
    try {
      const updated = await window.piApi.revertDiffHunk(rel, idx);
      setDiffs(updated);
    } finally {
      setBusy(false);
    }
  };

  const statusBadge = (status: 'modified' | 'added' | 'deleted') => {
    if (status === 'added') {
      return <span className="text-[10px] font-mono px-1 rounded bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300">A</span>;
    }
    if (status === 'deleted') {
      return <span className="text-[10px] font-mono px-1 rounded bg-rose-500/15 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300">D</span>;
    }
    return <span className="text-[10px] font-mono px-1 rounded bg-amber-500/15 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300">M</span>;
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Toolbar */}
      <div className="px-2.5 py-1.5 border-b border-border-subtle flex items-center justify-between gap-2 shrink-0 text-xs">
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">{diffs.length} changed file(s)</span>
          <button
            disabled={busy}
            onClick={() => void handleRefresh()}
            className="p-1 rounded hover:bg-surface-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
            title="差分を再取得"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={() => setShowHunks((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] ${
              showHunks
                ? 'bg-blue-600/15 dark:bg-blue-600/25 text-blue-700 dark:text-blue-300 border border-blue-500/40'
                : 'text-slate-500 dark:text-slate-400 hover:bg-surface-2'
            }`}
            title="ハンク単位の Accept / Revert パネル切替"
          >
            <ListChecks className="w-3 h-3" />
            Hunks
          </button>

          <div className="flex items-center rounded bg-surface-2 p-0.5">
            <button
              onClick={() => setDiffViewMode('side-by-side')}
              className={`p-1 rounded ${
                diffViewMode === 'side-by-side'
                  ? 'bg-surface-3 text-slate-900 dark:text-white'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
              title="Side-by-Side"
            >
              <Columns2 className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setDiffViewMode('inline')}
              className={`p-1 rounded ${
                diffViewMode === 'inline'
                  ? 'bg-surface-3 text-slate-900 dark:text-white'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
              title="Inline"
            >
              <AlignJustify className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {diffs.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center text-slate-500 text-xs text-center p-4">
          <FileDiff className="w-6 h-6 mb-2 opacity-40" />
          変更されたファイルはありません
        </div>
      ) : (
        <div className="flex-1 flex flex-col min-h-0">
          {/* Changed file list */}
          <div className="max-h-36 overflow-y-auto border-b border-border-subtle p-1.5 space-y-0.5 shrink-0">
            {diffs.map((d) => {
              const selected = activeDiff?.relativePath === d.relativePath;
              return (
                <div
                  key={d.relativePath}
                  onClick={() => setSelectedDiffPath(d.relativePath)}
                  className={`flex items-center justify-between gap-2 px-2 py-1 rounded text-xs cursor-pointer ${
                    selected
                      ? 'bg-blue-600/15 dark:bg-blue-600/20 text-slate-900 dark:text-slate-100 border border-blue-500/40'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-surface-2 border border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    {statusBadge(d.status)}
                    <span className="font-mono text-[11px] truncate">{d.relativePath}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 text-[10px] font-mono">
                    <span className="text-emerald-600 dark:text-emerald-400">+{d.additions}</span>
                    <span className="text-rose-600 dark:text-rose-400">-{d.deletions}</span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Active file action bar */}
          {activeDiff && (
            <div className="px-2.5 py-1.5 border-b border-border-subtle bg-surface-0 flex items-center justify-between gap-2 shrink-0 text-xs">
              <span className="font-mono text-[11px] text-slate-700 dark:text-slate-300 truncate">
                {activeDiff.relativePath}
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  disabled={busy}
                  onClick={() => void handleAcceptFile(activeDiff.relativePath)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-600/15 dark:bg-emerald-600/20 hover:bg-emerald-600/25 dark:hover:bg-emerald-600/35 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-[11px]"
                >
                  <Check className="w-3 h-3" />
                  Accept File
                </button>
                <button
                  disabled={busy}
                  onClick={() => void handleRevertFile(activeDiff.relativePath)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-600/15 dark:bg-rose-600/20 hover:bg-rose-600/25 dark:hover:bg-rose-600/35 border border-rose-500/40 text-rose-700 dark:text-rose-300 text-[11px]"
                >
                  <Undo2 className="w-3 h-3" />
                  Revert File
                </button>
              </div>
            </div>
          )}

          {/* Hunk-level review drawer or Monaco DiffEditor */}
          {activeDiff && showHunks ? (
            <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5 bg-surface-0 select-text">
              {activeDiff.hunks.length === 0 ? (
                <div className="text-xs text-slate-500 text-center py-6">ハンクがありません</div>
              ) : (
                activeDiff.hunks.map((hunk) => (
                  <div
                    key={hunk.id}
                    className="rounded-lg border border-border-subtle bg-surface-1 overflow-hidden"
                  >
                    <div className="px-2.5 py-1.5 bg-surface-2 border-b border-border-subtle flex items-center justify-between text-[11px]">
                      <span className="font-mono text-blue-700 dark:text-blue-300">{hunk.header}</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          disabled={busy}
                          onClick={() => void handleAcceptHunk(activeDiff.relativePath, hunk.index)}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-600/15 dark:bg-emerald-600/20 hover:bg-emerald-600/25 dark:hover:bg-emerald-600/35 text-emerald-700 dark:text-emerald-300"
                        >
                          <Check className="w-3 h-3" />
                          Accept
                        </button>
                        <button
                          disabled={busy}
                          onClick={() => void handleRevertHunk(activeDiff.relativePath, hunk.index)}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-600/15 dark:bg-rose-600/20 hover:bg-rose-600/25 dark:hover:bg-rose-600/35 text-rose-700 dark:text-rose-300"
                        >
                          <Undo2 className="w-3 h-3" />
                          Revert
                        </button>
                      </div>
                    </div>
                    <pre className="p-2 text-[11px] font-mono overflow-x-auto leading-relaxed">
                      {hunk.lines.map((line, i) => (
                        <div
                          key={i}
                          className={
                            line.startsWith('+')
                              ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                              : line.startsWith('-')
                                ? 'bg-rose-500/15 text-rose-800 dark:text-rose-200'
                                : 'text-slate-600 dark:text-slate-400'
                          }
                        >
                          {line}
                        </div>
                      ))}
                    </pre>
                  </div>
                ))
              )}
            </div>
          ) : (
            activeDiff && (
              <div className="flex-1 min-h-0">
                <DiffEditor
                  height="100%"
                  theme={theme === 'light' ? 'vs' : 'vs-dark'}
                  language={activeDiff.language}
                  original={activeDiff.originalContent}
                  modified={activeDiff.modifiedContent}
                  options={{
                    readOnly: true,
                    renderSideBySide: diffViewMode === 'side-by-side',
                    minimap: { enabled: false },
                    fontSize: 12,
                    scrollBeyondLastLine: false,
                    automaticLayout: true
                  }}
                />
              </div>
            )
          )}
        </div>
      )}
    </div>
  );
};
