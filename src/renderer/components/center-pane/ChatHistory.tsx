import React, { useEffect, useRef, useState } from 'react';
import {
  User,
  Bot,
  ChevronDown,
  ChevronRight,
  Brain,
  Wrench,
  RotateCcw,
  Pencil,
  Download,
  AlertTriangle,
  Loader2
} from 'lucide-react';
import type { AgentMessage } from '@shared/rpc-types';
import { useChatStore, type StreamingContentBlock } from '../../stores/chat-store';
import { isRenderableAgentMessage } from '@shared/stream-utils';
import { useLayoutStore } from '../../stores/layout-store';
import { useInspectorStore } from '../../stores/inspector-store';
import { formatAssistantMessageAsMarkdown } from '../../utils/export-utils';
import { PiLogo } from '../common/PiLogo';
import { MarkdownRenderer } from './MarkdownRenderer';

interface ChatHistoryProps {
  onEditAndResubmit: (userText: string) => Promise<void>;
  onRegenerateLast: () => Promise<void>;
  onDownloadMessage: (message: AgentMessage, assistantIndex: number) => Promise<void>;
}

const ThinkingBlock: React.FC<{ thinking: string; defaultOpen?: boolean }> = ({
  thinking,
  defaultOpen = false
}) => {
  const [open, setOpen] = useState(defaultOpen);
  if (!thinking.trim()) return null;

  return (
    <div className="my-2 rounded-lg border border-purple-500/25 bg-purple-500/5 overflow-hidden">
      <button
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-purple-700 dark:text-purple-300 hover:bg-purple-500/10 text-left"
      >
        {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
        <Brain className="w-3.5 h-3.5" />
        <span className="font-medium">Thinking Process</span>
        <span className="text-purple-600/70 dark:text-purple-400/70 ml-auto text-[10px]">{thinking.length} chars</span>
      </button>
      {open && (
        <div className="px-3 py-2 text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap font-mono border-t border-purple-500/20 max-h-72 overflow-y-auto select-text">
          {thinking}
        </div>
      )}
    </div>
  );
};

const InlineToolBadge: React.FC<{ toolCallId?: string; toolName?: string }> = ({
  toolCallId,
  toolName
}) => {
  const setActiveInspectorTab = useLayoutStore((s) => s.setActiveInspectorTab);
  const { toolCalls, setHighlightedToolCallId } = useInspectorStore();
  const matched = toolCallId ? toolCalls.find((t) => t.toolCallId === toolCallId) : undefined;

  const statusColor =
    matched?.status === 'error'
      ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
      : matched?.status === 'running'
        ? 'border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300'
        : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';

  return (
    <button
      onClick={() => {
        setActiveInspectorTab('tools');
        if (toolCallId) setHighlightedToolCallId(toolCallId);
      }}
      className={`inline-flex items-center gap-1.5 my-1 mr-1.5 px-2.5 py-1 rounded-md border text-xs font-mono transition-colors hover:brightness-125 ${statusColor}`}
      title="右ペインの Tool Calls で詳細を表示"
    >
      {matched?.status === 'running' ? (
        <Loader2 className="w-3 h-3 animate-spin" />
      ) : (
        <Wrench className="w-3 h-3" />
      )}
      <span>{toolName || 'tool'}</span>
      {matched?.durationMs !== undefined && (
        <span className="text-[10px] opacity-75">{matched.durationMs}ms</span>
      )}
    </button>
  );
};

function getPlainUserText(msg: AgentMessage): string {
  const content = (msg as { content?: unknown }).content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .filter((b: Record<string, unknown>) => b.type === 'text' && typeof b.text === 'string')
      .map((b: Record<string, unknown>) => b.text as string)
      .join('\n');
  }
  return '';
}

export const ChatHistory: React.FC<ChatHistoryProps> = ({
  onEditAndResubmit,
  onRegenerateLast,
  onDownloadMessage
}) => {
  const { messages, streamingMessage, isStreaming, isCompacting, retryStatus, errorBanner } =
    useChatStore();
  const bottomRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [autoScroll, setAutoScroll] = useState(true);

  useEffect(() => {
    if (autoScroll) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, streamingMessage, autoScroll]);

  const handleScroll = () => {
    const el = containerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setAutoScroll(distanceFromBottom < 80);
  };

  const visibleMessages = messages.filter(
    (m) => (m as { role?: string }).role !== 'toolResult' && isRenderableAgentMessage(m)
  );

  const renderContentBlocks = (content: unknown) => {
    if (typeof content === 'string') {
      return <MarkdownRenderer content={content} />;
    }
    if (!Array.isArray(content)) return null;

    return (
      <div>
        {content.map((block: Record<string, unknown>, idx: number) => {
          if (block.type === 'thinking' && typeof block.thinking === 'string') {
            return <ThinkingBlock key={idx} thinking={block.thinking} />;
          }
          if (block.type === 'text' && typeof block.text === 'string') {
            return <MarkdownRenderer key={idx} content={block.text} />;
          }
          if (block.type === 'toolCall') {
            return (
              <InlineToolBadge
                key={idx}
                toolCallId={typeof block.id === 'string' ? block.id : undefined}
                toolName={typeof block.name === 'string' ? block.name : undefined}
              />
            );
          }
          if (block.type === 'image' && typeof block.data === 'string') {
            const mime = typeof block.mimeType === 'string' ? block.mimeType : 'image/png';
            return (
              <img
                key={idx}
                src={`data:${mime};base64,${block.data}`}
                alt="attached"
                className="max-h-64 rounded-md border border-border-subtle my-2"
              />
            );
          }
          return null;
        })}
      </div>
    );
  };

  const streamingBlocks: StreamingContentBlock[] = streamingMessage
    ? Object.keys(streamingMessage.blocks)
        .map(Number)
        .sort((a, b) => a - b)
        .map((k) => streamingMessage.blocks[k])
    : [];

  return (
    <div
      ref={containerRef}
      onScroll={handleScroll}
      className="flex-1 overflow-y-auto px-4 py-4 space-y-4 select-text"
    >
      {visibleMessages.length === 0 && !streamingMessage && (
        <div className="h-full flex flex-col items-center justify-center text-center text-slate-500 max-w-md mx-auto">
          <PiLogo className="w-12 h-12 mb-3 drop-shadow-md" alt="Pi Coding Agent" />
          <h2 className="text-base font-semibold text-slate-800 dark:text-slate-200 mb-1">Pi Coding Agent GUI</h2>
          <p className="text-xs leading-relaxed">
            下のプロンプト欄から質問やタスクを入力してください。
            <br />
            <code className="text-slate-700 dark:text-slate-300">@ファイル名</code> でコンテキスト参照、
            <code className="text-slate-700 dark:text-slate-300">/コマンド</code> で拡張コマンド・スキルを実行できます。
          </p>
        </div>
      )}

      {(() => {
        let assistantCounter = 0;
        return visibleMessages.map((msg, idx) => {
          const role = String((msg as { role?: string }).role ?? 'assistant');
          const isUser = role === 'user';
          const assistantIndex = isUser ? 0 : ++assistantCounter;
          const isLastAssistant = !isUser && idx === visibleMessages.length - 1;
          const stopReason = (msg as { stopReason?: string }).stopReason;
          const errorMessage = (msg as { errorMessage?: string }).errorMessage;
          const canDownloadMarkdown =
            !isUser && formatAssistantMessageAsMarkdown(msg).trim().length > 0;
          const showEditAndFork = !isStreaming && isUser;
          const showRegenerate = !isStreaming && isLastAssistant;
          const hasActions = showEditAndFork || canDownloadMarkdown || showRegenerate;

          return (
            <div
              key={idx}
              className={`group flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
            >
              {!isUser && (
                <div className="w-7 h-7 rounded-lg bg-blue-600/15 dark:bg-blue-600/20 border border-blue-500/30 flex items-center justify-center shrink-0 mt-0.5">
                  <Bot className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                </div>
              )}

              <div
                className={`max-w-[88%] rounded-xl px-3.5 py-2.5 ${
                  isUser
                    ? 'bg-blue-600/10 dark:bg-blue-600/20 border border-blue-500/35 text-slate-900 dark:text-slate-100'
                    : 'bg-surface-1 border border-border-subtle text-slate-800 dark:text-slate-200 flex-1'
                }`}
              >
                {renderContentBlocks((msg as { content?: unknown }).content)}

                {(stopReason === 'error' || errorMessage) && (
                  <div className="mt-2 p-2 rounded bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{errorMessage || 'Assistant response ended with an error'}</span>
                  </div>
                )}

                {/* Message action bar */}
                {hasActions && (
                  <div className="mt-1.5 flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                    {showEditAndFork && (
                      <button
                        onClick={() => void onEditAndResubmit(getPlainUserText(msg))}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-surface-3 text-[11px] text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                        title="このメッセージからフォークして編集・再送信"
                      >
                        <Pencil className="w-3 h-3" />
                        Edit &amp; Fork
                      </button>
                    )}
                    {canDownloadMarkdown && (
                      <button
                        onClick={() => void onDownloadMessage(msg, assistantIndex)}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-surface-3 text-[11px] text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                        title="この応答をMarkdownでダウンロード"
                      >
                        <Download className="w-3 h-3" />
                        Markdown
                      </button>
                    )}
                    {showRegenerate && (
                      <button
                        onClick={() => void onRegenerateLast()}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-surface-3 text-[11px] text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                        title="直前のプロンプトを再生成"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Regenerate
                      </button>
                    )}
                  </div>
                )}
              </div>

              {isUser && (
                <div className="w-7 h-7 rounded-lg bg-surface-2 border border-border-strong flex items-center justify-center shrink-0 mt-0.5">
                  <User className="w-4 h-4 text-slate-600 dark:text-slate-300" />
                </div>
              )}
            </div>
          );
        });
      })()}

      {/* Live Streaming Assistant Message */}
      {streamingMessage && (
        <div className="flex gap-3 justify-start">
          <div className="w-7 h-7 rounded-lg bg-blue-600/15 dark:bg-blue-600/20 border border-blue-500/30 flex items-center justify-center shrink-0 mt-0.5">
            <Loader2 className="w-4 h-4 text-blue-600 dark:text-blue-400 animate-spin" />
          </div>
          <div className="flex-1 max-w-[88%] rounded-xl px-3.5 py-2.5 bg-surface-1 border border-blue-500/35 text-slate-800 dark:text-slate-200">
            {streamingBlocks.length === 0 ? (
              <span className="text-xs text-slate-500 dark:text-slate-400 animate-pulse">応答を生成中...</span>
            ) : (
              streamingBlocks.map((block, i) => {
                if (block.type === 'thinking') {
                  return <ThinkingBlock key={i} thinking={block.thinking ?? ''} defaultOpen />;
                }
                if (block.type === 'text') {
                  return <MarkdownRenderer key={i} content={block.text ?? ''} />;
                }
                if (block.type === 'toolCall') {
                  return (
                    <InlineToolBadge key={i} toolCallId={block.id} toolName={block.name} />
                  );
                }
                return null;
              })
            )}
          </div>
        </div>
      )}

      {/* Status banners */}
      {isCompacting && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-700 dark:text-amber-300">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          コンテキストをコンパクション中...
        </div>
      )}

      {retryStatus && (
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-700 dark:text-amber-300">
          <span>
            自動リトライ待機中 ({retryStatus.attempt}/{retryStatus.maxAttempts}):{' '}
            {retryStatus.errorMessage}
          </span>
          <button
            onClick={() => void window.piApi.sendRpcCommand({ type: 'abort_retry' })}
            className="px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-800 dark:text-amber-200"
          >
            中止
          </button>
        </div>
      )}

      {errorBanner && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span className="flex-1">{errorBanner}</span>
        </div>
      )}

      <div ref={bottomRef} />
    </div>
  );
};
