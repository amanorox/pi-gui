import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Send,
  Square,
  ImagePlus,
  X,
  FileCode,
  Slash,
  FastForward,
  CornerDownRight
} from 'lucide-react';
import { useChatStore } from '../../stores/chat-store';
import { useWorkspaceStore } from '../../stores/workspace-store';
import { useSettingsStore } from '../../stores/settings-store';
import { useInspectorStore } from '../../stores/inspector-store';

interface PromptComposerProps {
  onSendPrompt: (mode: 'normal' | 'steer' | 'followUp') => Promise<void>;
  onAbort: () => Promise<void>;
  onClearQueue: () => Promise<void>;
}

const GUI_BUILTIN_COMMANDS = [
  { name: 'compact', description: 'コンテキストを手動圧縮 (RPC compact)', source: 'gui' as const },
  { name: 'new', description: '新規セッションを作成 (RPC new_session)', source: 'gui' as const }
];

export const PromptComposer: React.FC<PromptComposerProps> = ({
  onSendPrompt,
  onAbort,
  onClearQueue
}) => {
  const {
    composerText,
    setComposerText,
    attachedImages,
    addAttachedImage,
    removeAttachedImage,
    isStreaming,
    steeringQueue,
    followUpQueue
  } = useChatStore();

  const allFiles = useWorkspaceStore((s) => s.allFiles);
  const ensureFileIndex = useWorkspaceStore((s) => s.ensureFileIndex);
  const { slashCommands, processInfo } = useSettingsStore();
  const extensionWidgets = useInspectorStore((s) => s.extensionWidgets);

  const [streamingSendMode, setStreamingSendMode] = useState<'steer' | 'followUp'>('steer');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const widgetsAbove = Object.values(extensionWidgets).filter((w) => w.placement === 'aboveEditor');
  const widgetsBelow = Object.values(extensionWidgets).filter((w) => w.placement === 'belowEditor');

  // Detect @mention or /command popover trigger
  const hasMentionTrigger = /(?:^|\s)@([^\s@]*)$/.test(composerText);

  useEffect(() => {
    if (hasMentionTrigger) {
      void ensureFileIndex();
    }
  }, [hasMentionTrigger, ensureFileIndex]);

  const mentionMatch = useMemo(() => {
    const m = composerText.match(/(?:^|\s)@([^\s@]*)$/);
    if (!m) return null;
    const query = m[1].toLowerCase();
    const matches = allFiles
      .filter((f) => f.toLowerCase().includes(query))
      .slice(0, 12);
    return { query: m[1], matches };
  }, [composerText, allFiles]);

  const slashMatch = useMemo(() => {
    if (!composerText.startsWith('/') || composerText.includes(' ') || composerText.includes('\n')) {
      return null;
    }
    const query = composerText.slice(1).toLowerCase();
    const combined = [
      ...slashCommands.map((c) => ({
        name: c.name,
        description: c.description ?? '',
        source: c.source
      })),
      ...GUI_BUILTIN_COMMANDS
    ];
    const matches = combined
      .filter((c) => c.name.toLowerCase().includes(query))
      .slice(0, 12);
    return { query, matches };
  }, [composerText, slashCommands]);

  const activePopover = mentionMatch && mentionMatch.matches.length > 0
    ? 'mention'
    : slashMatch && slashMatch.matches.length > 0
      ? 'slash'
      : null;

  const applyMention = (relPath: string) => {
    const replaced = composerText.replace(/(^|\s)@[^\s@]*$/, `$1@${relPath} `);
    setComposerText(replaced);
    setSelectedIndex(0);
    textareaRef.current?.focus();
  };

  const applySlash = (cmdName: string) => {
    setComposerText(`/${cmdName} `);
    setSelectedIndex(0);
    textareaRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (activePopover === 'mention' && mentionMatch) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((i) => (i + 1) % mentionMatch.matches.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((i) => (i - 1 + mentionMatch.matches.length) % mentionMatch.matches.length);
        return;
      }
      if (e.key === 'Tab' || (e.key === 'Enter' && !e.ctrlKey && !e.metaKey)) {
        e.preventDefault();
        const picked = mentionMatch.matches[selectedIndex] ?? mentionMatch.matches[0];
        if (picked) applyMention(picked);
        return;
      }
    }

    if (activePopover === 'slash' && slashMatch) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((i) => (i + 1) % slashMatch.matches.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((i) => (i - 1 + slashMatch.matches.length) % slashMatch.matches.length);
        return;
      }
      if (e.key === 'Tab' || (e.key === 'Enter' && !e.ctrlKey && !e.metaKey)) {
        e.preventDefault();
        const picked = slashMatch.matches[selectedIndex] ?? slashMatch.matches[0];
        if (picked) applySlash(picked.name);
        return;
      }
    }

    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      if (composerText.trim() || attachedImages.length > 0) {
        void onSendPrompt(isStreaming ? streamingSendMode : 'normal');
      }
      return;
    }

    if (e.key === 'Escape' && isStreaming) {
      e.preventDefault();
      void onAbort();
    }
  };

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    for (const file of Array.from(files)) {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result ?? '');
        const base64 = result.split(',')[1];
        if (base64) {
          addAttachedImage(file.name, {
            type: 'image',
            data: base64,
            mimeType: file.type || 'image/png'
          });
        }
      };
      reader.readAsDataURL(file);
    }
    e.target.value = '';
  };

  const isDisconnected = processInfo.status !== 'connected' && processInfo.status !== 'streaming';
  const hasQueue = steeringQueue.length > 0 || followUpQueue.length > 0;

  return (
    <div className="shrink-0 border-t border-border-subtle bg-surface-1 px-4 py-3 relative">
      {/* Extension widgets above editor */}
      {widgetsAbove.map((w) => (
        <div
          key={w.key}
          className="mb-2 px-2.5 py-1.5 rounded-md bg-surface-2 border border-border-subtle text-xs font-mono text-slate-700 dark:text-slate-300"
        >
          {w.lines.map((line, i) => (
            <div key={i}>{line}</div>
          ))}
        </div>
      ))}

      {/* Pending steer / follow_up queue banner */}
      {hasQueue && (
        <div className="mb-2 px-3 py-1.5 rounded-lg bg-blue-500/10 border border-blue-500/30 flex items-center justify-between gap-2 text-xs text-blue-800 dark:text-blue-200">
          <div className="truncate">
            {steeringQueue.length > 0 && (
              <span className="mr-3">Steer queue ({steeringQueue.length}): {steeringQueue[0]}</span>
            )}
            {followUpQueue.length > 0 && (
              <span>Follow-up ({followUpQueue.length}): {followUpQueue[0]}</span>
            )}
          </div>
          <button
            onClick={() => void onClearQueue()}
            className="shrink-0 px-2 py-0.5 rounded bg-blue-500/20 hover:bg-blue-500/30 text-[11px]"
          >
            Clear Queue
          </button>
        </div>
      )}

      {/* Autocomplete Popover (@mention or /slash) */}
      {activePopover === 'mention' && mentionMatch && (
        <div className="absolute left-4 right-4 bottom-full mb-1 z-30 bg-surface-2 border border-border-strong rounded-lg shadow-2xl max-h-56 overflow-y-auto py-1">
          <div className="px-2.5 py-1 text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-border-subtle">
            ファイルメンション (@)
          </div>
          {mentionMatch.matches.map((relPath, idx) => (
            <button
              key={relPath}
              onClick={() => applyMention(relPath)}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 text-left text-xs font-mono ${
                idx === selectedIndex
                  ? 'bg-blue-600/20 dark:bg-blue-600/30 text-blue-900 dark:text-white'
                  : 'text-slate-800 dark:text-slate-200 hover:bg-surface-3'
              }`}
            >
              <FileCode className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              <span className="truncate">{relPath}</span>
            </button>
          ))}
        </div>
      )}

      {activePopover === 'slash' && slashMatch && (
        <div className="absolute left-4 right-4 bottom-full mb-1 z-30 bg-surface-2 border border-border-strong rounded-lg shadow-2xl max-h-56 overflow-y-auto py-1">
          <div className="px-2.5 py-1 text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-border-subtle">
            スラッシュコマンド (/)
          </div>
          {slashMatch.matches.map((cmd, idx) => (
            <button
              key={`${cmd.source}-${cmd.name}`}
              onClick={() => applySlash(cmd.name)}
              className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-left text-xs ${
                idx === selectedIndex
                  ? 'bg-blue-600/20 dark:bg-blue-600/30 text-blue-900 dark:text-white'
                  : 'text-slate-800 dark:text-slate-200 hover:bg-surface-3'
              }`}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <Slash className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 shrink-0" />
                <span className="font-mono font-medium">/{cmd.name}</span>
                {cmd.description && (
                  <span className="text-slate-500 dark:text-slate-400 truncate text-[11px]">{cmd.description}</span>
                )}
              </div>
              <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-surface-1 text-slate-500 dark:text-slate-400 shrink-0">
                {cmd.source}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Attached image previews */}
      {attachedImages.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-2">
          {attachedImages.map((img) => (
            <div
              key={img.id}
              className="relative group rounded-md overflow-hidden border border-border-strong bg-surface-0"
            >
              <img
                src={`data:${img.image.mimeType};base64,${img.image.data}`}
                alt={img.name}
                className="h-14 w-14 object-cover"
              />
              <button
                onClick={() => removeAttachedImage(img.id)}
                className="absolute top-0.5 right-0.5 p-0.5 rounded-full bg-black/70 text-white opacity-80 hover:opacity-100"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Composer input box */}
      <div className="rounded-xl bg-surface-0 border border-border-strong focus-within:border-blue-500 transition-colors">
        <textarea
          ref={textareaRef}
          rows={3}
          value={composerText}
          onChange={(e) => {
            setComposerText(e.target.value);
            setSelectedIndex(0);
          }}
          onKeyDown={handleKeyDown}
          disabled={isDisconnected}
          placeholder={
            isDisconnected
              ? 'Pi Agent が接続されていません...'
              : isStreaming
                ? '実行中: 割り込み (Steer) または 予約 (Follow-up) を入力... (Ctrl+Enter で送信)'
                : 'プロンプトを入力... (@ファイル参照, /コマンド, Ctrl+Enter で送信)'
          }
          className="w-full bg-transparent px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 resize-none focus:outline-none select-text"
        />

        <div className="flex items-center justify-between px-2.5 py-1.5 border-t border-border-subtle">
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={handleImageSelect}
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={isDisconnected}
              className="p-1.5 rounded-md hover:bg-surface-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 disabled:opacity-40"
              title="画像を添付"
            >
              <ImagePlus className="w-4 h-4" />
            </button>

            {isStreaming && (
              <div className="flex items-center rounded-md bg-surface-2 p-0.5 text-[11px]">
                <button
                  onClick={() => setStreamingSendMode('steer')}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded ${
                    streamingSendMode === 'steer'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                  title="現在のツール実行完了後に割り込み"
                >
                  <FastForward className="w-3 h-3" />
                  Steer
                </button>
                <button
                  onClick={() => setStreamingSendMode('followUp')}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded ${
                    streamingSendMode === 'followUp'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                  title="現在のターン完了後に続けて実行"
                >
                  <CornerDownRight className="w-3 h-3" />
                  Follow-up
                </button>
              </div>
            )}

            <span className="text-[11px] text-slate-500 hidden sm:inline">
              Ctrl+Enter 送信 · Shift+Enter 改行
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {isStreaming && (
              <button
                onClick={() => void onAbort()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-600/15 dark:bg-rose-600/20 hover:bg-rose-600/25 dark:hover:bg-rose-600/35 border border-rose-500/40 text-rose-700 dark:text-rose-300 text-xs font-medium"
                title="停止 (Esc)"
              >
                <Square className="w-3 h-3 fill-current" />
                Abort
              </button>
            )}

            <button
              disabled={isDisconnected || (!composerText.trim() && attachedImages.length === 0)}
              onClick={() => void onSendPrompt(isStreaming ? streamingSendMode : 'normal')}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-medium transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
              {isStreaming ? (streamingSendMode === 'steer' ? 'Steer' : 'Queue') : 'Send'}
            </button>
          </div>
        </div>
      </div>

      {/* Extension widgets below editor */}
      {widgetsBelow.map((w) => (
        <div
          key={w.key}
          className="mt-2 px-2.5 py-1.5 rounded-md bg-surface-2 border border-border-subtle text-xs font-mono text-slate-700 dark:text-slate-300"
        >
          {w.lines.map((line, i) => (
            <div key={i}>{line}</div>
          ))}
        </div>
      ))}
    </div>
  );
};
