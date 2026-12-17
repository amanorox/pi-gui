import React, { useMemo } from 'react';
import {
  ChevronRight,
  ChevronDown,
  FileCode,
  Folder,
  FolderOpen,
  Search,
  Eye,
  EyeOff,
  AtSign,
  FileSearch
} from 'lucide-react';
import type { FileNode } from '@shared/domain-types';
import { useWorkspaceStore } from '../../stores/workspace-store';
import { useChatStore } from '../../stores/chat-store';
import { useLayoutStore } from '../../stores/layout-store';

interface TreeNodeRowProps {
  node: FileNode;
  depth: number;
  hideIgnored: boolean;
}

const TreeNodeRow: React.FC<TreeNodeRowProps> = ({ node, depth, hideIgnored }) => {
  const { expandedDirs, childrenByDir, toggleDir } = useWorkspaceStore();
  const appendMention = useChatStore((s) => s.appendMention);
  const setPreviewFilePath = useLayoutStore((s) => s.setPreviewFilePath);

  if (hideIgnored && node.isIgnored) return null;

  const isExpanded = Boolean(expandedDirs[node.path]);
  const children = childrenByDir[node.path] ?? [];

  return (
    <div>
      <div
        style={{ paddingLeft: `${depth * 14 + 8}px` }}
        className={`group flex items-center gap-1.5 py-1 pr-2 text-xs cursor-pointer hover:bg-surface-2 rounded-sm ${
          node.isIgnored ? 'opacity-45 text-slate-500 dark:text-slate-400' : 'text-slate-800 dark:text-slate-200'
        }`}
        onClick={() => {
          if (node.isDirectory) {
            void toggleDir(node.path);
          } else {
            appendMention(node.relativePath);
          }
        }}
        title={node.relativePath}
      >
        {node.isDirectory ? (
          <>
            {isExpanded ? (
              <ChevronDown className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
            )}
            {isExpanded ? (
              <FolderOpen className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            ) : (
              <Folder className="w-3.5 h-3.5 text-blue-600/80 dark:text-blue-400/80 shrink-0" />
            )}
          </>
        ) : (
          <>
            <span className="w-3.5 shrink-0" />
            <FileCode className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
          </>
        )}

        <span className="truncate flex-1">{node.name}</span>

        {!node.isDirectory && (
          <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
            <button
              onClick={(e) => {
                e.stopPropagation();
                appendMention(node.relativePath);
              }}
              className="p-0.5 rounded hover:bg-surface-3 text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400"
              title="プロンプトへ @メンション追加"
            >
              <AtSign className="w-3 h-3" />
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                setPreviewFilePath(node.relativePath);
              }}
              className="p-0.5 rounded hover:bg-surface-3 text-slate-500 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400"
              title="ファイルをプレビュー"
            >
              <FileSearch className="w-3 h-3" />
            </button>
          </div>
        )}
      </div>

      {node.isDirectory && isExpanded && (
        <div>
          {children.map((child) => (
            <TreeNodeRow
              key={child.path}
              node={child}
              depth={depth + 1}
              hideIgnored={hideIgnored}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export const FileTreePanel: React.FC = () => {
  const {
    rootNodes,
    allFiles,
    searchQuery,
    hideIgnored,
    setSearchQuery,
    toggleHideIgnored,
    ensureFileIndex
  } = useWorkspaceStore();
  const appendMention = useChatStore((s) => s.appendMention);
  const setPreviewFilePath = useLayoutStore((s) => s.setPreviewFilePath);

  const filteredFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return allFiles.filter((f) => f.toLowerCase().includes(q)).slice(0, 100);
  }, [allFiles, searchQuery]);

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="px-2.5 py-2 border-b border-border-subtle flex items-center justify-between gap-1 shrink-0">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Explorer
        </span>
        <button
          onClick={toggleHideIgnored}
          className="p-1 rounded hover:bg-surface-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
          title={
            hideIgnored
              ? '.gitignore 対象を表示する（グレーアウト）'
              : '.gitignore 対象を非表示にする'
          }
        >
          {hideIgnored ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
        </button>
      </div>

      <div className="px-2 py-1.5 border-b border-border-subtle shrink-0">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-2 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onFocus={() => void ensureFileIndex()}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              if (e.target.value.trim()) {
                void ensureFileIndex();
              }
            }}
            placeholder="ファイル検索..."
            className="w-full bg-surface-0 border border-border-subtle rounded-md pl-7 pr-2 py-1 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-blue-500"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto py-1">
        {searchQuery.trim() ? (
          filteredFiles.length === 0 ? (
            <div className="px-3 py-4 text-xs text-slate-500 text-center">
              一致するファイルがありません
            </div>
          ) : (
            filteredFiles.map((relPath) => (
              <div
                key={relPath}
                className="group flex items-center gap-1.5 px-2.5 py-1 text-xs text-slate-800 dark:text-slate-200 hover:bg-surface-2 cursor-pointer"
                onClick={() => appendMention(relPath)}
                title={relPath}
              >
                <FileCode className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                <span className="truncate flex-1 font-mono text-[11px]">{relPath}</span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setPreviewFilePath(relPath);
                  }}
                  className="hidden group-hover:block p-0.5 rounded hover:bg-surface-3 text-slate-500 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400"
                  title="プレビュー"
                >
                  <FileSearch className="w-3 h-3" />
                </button>
              </div>
            ))
          )
        ) : rootNodes.length === 0 ? (
          <div className="px-3 py-4 text-xs text-slate-500 text-center">ファイルがありません</div>
        ) : (
          rootNodes.map((node) => (
            <TreeNodeRow key={node.path} node={node} depth={0} hideIgnored={hideIgnored} />
          ))
        )}
      </div>
    </div>
  );
};
