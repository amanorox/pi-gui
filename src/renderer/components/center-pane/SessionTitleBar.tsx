import React, { useState } from 'react';
import { Check, Download, Pencil, X } from 'lucide-react';
import { useSettingsStore } from '../../stores/settings-store';

interface SessionTitleBarProps {
  onRenameSession: (name: string) => Promise<void>;
  onExportHtml: () => Promise<void>;
}

export const SessionTitleBar: React.FC<SessionTitleBarProps> = ({ onRenameSession, onExportHtml }) => {
  const sessionName = useSettingsStore((s) => s.sessionState?.sessionName);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);

  const startEdit = () => {
    setDraft(sessionName ?? '');
    setEditing(true);
  };

  const commit = async () => {
    const trimmed = draft.trim();
    setEditing(false);
    if (!trimmed || trimmed === sessionName) return;
    await onRenameSession(trimmed);
  };

  const exportHtml = async () => {
    setBusy(true);
    try {
      await onExportHtml();
    } finally {
      setBusy(false);
    }
  };

  const iconBtn =
    'p-1 rounded text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-500/10 disabled:opacity-50';

  return (
    <div className="flex items-center gap-2 px-3 py-1.5 border-b border-slate-300/50 dark:border-slate-700/60 shrink-0">
      {editing ? (
        <>
          <input
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) void commit();
              if (e.key === 'Escape') setEditing(false);
            }}
            placeholder="セッション名"
            className="flex-1 min-w-0 px-2 py-0.5 text-sm rounded border border-slate-400/50 bg-transparent outline-none focus:border-blue-500"
          />
          <button className={iconBtn} title="保存" onClick={() => void commit()}>
            <Check className="w-4 h-4" />
          </button>
          <button className={iconBtn} title="キャンセル" onClick={() => setEditing(false)}>
            <X className="w-4 h-4" />
          </button>
        </>
      ) : (
        <>
          <span
            className="flex-1 min-w-0 truncate text-sm font-medium"
            title={sessionName || '無題のセッション'}
          >
            {sessionName || <span className="text-slate-500">無題のセッション</span>}
          </span>
          <button className={iconBtn} title="セッション名を編集" onClick={startEdit}>
            <Pencil className="w-4 h-4" />
          </button>
        </>
      )}
      <button
        className={iconBtn}
        title="HTMLでエクスポート"
        disabled={busy}
        onClick={() => void exportHtml()}
      >
        <Download className="w-4 h-4" />
      </button>
    </div>
  );
};
