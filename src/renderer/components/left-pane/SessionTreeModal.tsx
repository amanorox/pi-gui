import React from 'react';
import { X, GitFork } from 'lucide-react';
import type { SessionTreeNode } from '@shared/rpc-types';
import { useSessionStore } from '../../stores/session-store';

interface SessionTreeModalProps {
  onForkEntry: (entryId: string) => Promise<void>;
}

const TreeNodeItem: React.FC<{
  node: SessionTreeNode;
  leafId: string | null;
  depth: number;
  onForkEntry: (entryId: string) => Promise<void>;
}> = ({ node, leafId, depth, onForkEntry }) => {
  const entry = node.entry as unknown as Record<string, unknown>;
  const id = String(entry.id ?? '');
  const type = String(entry.type ?? '');
  const isLeaf = id === leafId;

  let preview = type;
  let isUserMsg = false;
  if (type === 'message') {
    const msg = entry.message as { role?: string; content?: unknown } | undefined;
    const role = msg?.role ?? 'unknown';
    isUserMsg = role === 'user';
    const text =
      typeof msg?.content === 'string'
        ? msg.content
        : Array.isArray(msg?.content)
          ? msg.content
              .map((b: Record<string, unknown>) => (typeof b.text === 'string' ? b.text : ''))
              .join(' ')
          : '';
    preview = `[${role}] ${text.slice(0, 80) || '(structured)'}`;
  }

  return (
    <div>
      <div
        style={{ paddingLeft: `${depth * 16 + 8}px` }}
        className={`flex items-center justify-between gap-2 py-1 pr-2 rounded text-xs ${
          isLeaf
            ? 'bg-blue-600/15 dark:bg-blue-600/20 text-blue-800 dark:text-blue-200 border border-blue-500/40'
            : 'text-slate-700 dark:text-slate-300 hover:bg-surface-2'
        }`}
      >
        <span className="truncate font-mono text-[11px]">
          {isLeaf ? '● ' : '· '}
          {preview}
        </span>
        {isUserMsg && id && (
          <button
            onClick={() => void onForkEntry(id)}
            className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-surface-2 hover:bg-surface-3 text-[10px] text-blue-700 dark:text-blue-300"
            title="ここから新ブランチへフォーク"
          >
            <GitFork className="w-3 h-3" />
            Fork
          </button>
        )}
      </div>
      {node.children?.map((child, i) => (
        <TreeNodeItem
          key={`${id}-${i}`}
          node={child}
          leafId={leafId}
          depth={depth + 1}
          onForkEntry={onForkEntry}
        />
      ))}
    </div>
  );
};

export const SessionTreeModal: React.FC<SessionTreeModalProps> = ({ onForkEntry }) => {
  const { treeModalOpen, setTreeModalOpen, sessionTree, treeLeafId } = useSessionStore();

  if (!treeModalOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/40 dark:bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-surface-1 border border-border-strong rounded-xl w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col max-h-[80vh]">
        <div className="flex items-center justify-between px-4 py-3 border-b border-border-subtle">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <GitFork className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            セッションツリー (get_tree)
          </h2>
          <button
            onClick={() => setTreeModalOpen(false)}
            className="p-1 rounded hover:bg-surface-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-0.5 select-text">
          {sessionTree.length === 0 ? (
            <div className="text-xs text-slate-500 text-center py-8">ツリーエントリがありません</div>
          ) : (
            sessionTree.map((root, i) => (
              <TreeNodeItem
                key={i}
                node={root}
                leafId={treeLeafId}
                depth={0}
                onForkEntry={async (entryId) => {
                  setTreeModalOpen(false);
                  await onForkEntry(entryId);
                }}
              />
            ))
          )}
        </div>
      </div>
    </div>
  );
};
