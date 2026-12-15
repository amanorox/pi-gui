import React, { useEffect, useRef, useState } from 'react';
import {
  Wrench,
  Loader2,
  CheckCircle2,
  XCircle,
  ChevronDown,
  ChevronRight,
  ShieldAlert,
  Trash2
} from 'lucide-react';
import type { RpcExtensionUIResponse } from '@shared/rpc-types';
import { useInspectorStore } from '../../stores/inspector-store';

function formatOutput(val: unknown): string {
  if (val === undefined || val === null) return '';
  if (typeof val === 'string') return val;
  // Pi tool result often has { content: [{ type: 'text', text: '...' }] }
  if (typeof val === 'object' && 'content' in (val as Record<string, unknown>)) {
    const content = (val as { content?: unknown }).content;
    if (Array.isArray(content)) {
      const texts = content
        .filter((b: Record<string, unknown>) => b?.type === 'text' && typeof b.text === 'string')
        .map((b: Record<string, unknown>) => b.text as string);
      if (texts.length > 0) return texts.join('\n');
    }
  }
  try {
    return JSON.stringify(val, null, 2);
  } catch {
    return String(val);
  }
}

export const ToolCallsTab: React.FC = () => {
  const {
    toolCalls,
    highlightedToolCallId,
    setHighlightedToolCallId,
    clearToolCalls,
    pendingDialogs,
    dismissDialog
  } = useInspectorStore();

  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const itemRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (highlightedToolCallId) {
      setExpandedIds((prev) => ({ ...prev, [highlightedToolCallId]: true }));
      itemRefs.current[highlightedToolCallId]?.scrollIntoView({
        behavior: 'smooth',
        block: 'center'
      });
      const t = setTimeout(() => setHighlightedToolCallId(null), 2500);
      return () => clearTimeout(t);
    }
  }, [highlightedToolCallId, setHighlightedToolCallId]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const respondConfirm = async (id: string, confirmed: boolean) => {
    const resp: RpcExtensionUIResponse = {
      type: 'extension_ui_response',
      id,
      confirmed
    };
    dismissDialog(id);
    await window.piApi.respondExtensionUI(resp);
  };

  const confirmDialogs = pendingDialogs.filter((d) => d.request.method === 'confirm');

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* HITL Approval Banner(s) */}
      {confirmDialogs.map(({ request }) => {
        if (request.method !== 'confirm') return null;
        return (
          <div
            key={request.id}
            className="m-2.5 p-3 rounded-lg bg-amber-500/10 border border-amber-500/40 text-xs space-y-2 shrink-0"
          >
            <div className="flex items-start gap-2 text-amber-700 dark:text-amber-300 font-semibold">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{request.title}</span>
            </div>
            <pre className="whitespace-pre-wrap text-[11px] font-mono text-slate-800 dark:text-slate-200 bg-surface-0/80 p-2 rounded border border-border-subtle max-h-36 overflow-y-auto select-text">
              {request.message}
            </pre>
            <div className="flex items-center justify-end gap-2">
              <button
                onClick={() => void respondConfirm(request.id, false)}
                className="px-2.5 py-1 rounded bg-rose-600/15 dark:bg-rose-600/25 hover:bg-rose-600/25 dark:hover:bg-rose-600/40 border border-rose-500/40 text-rose-700 dark:text-rose-200 font-medium"
              >
                拒否 (Deny)
              </button>
              <button
                onClick={() => void respondConfirm(request.id, true)}
                className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-medium"
              >
                許可 (Approve)
              </button>
            </div>
          </div>
        );
      })}

      {/* Toolbar */}
      <div className="px-3 py-1.5 border-b border-border-subtle flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
        <span>{toolCalls.length} tool call(s)</span>
        {toolCalls.length > 0 && (
          <button
            onClick={clearToolCalls}
            className="inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-200"
          >
            <Trash2 className="w-3 h-3" />
            Clear
          </button>
        )}
      </div>

      {/* Tool Call List */}
      <div className="flex-1 overflow-y-auto p-2 space-y-2 select-text">
        {toolCalls.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-slate-500 text-xs text-center p-4">
            <Wrench className="w-6 h-6 mb-2 opacity-40" />
            ツール実行履歴はまだありません
          </div>
        ) : (
          toolCalls.map((tc) => {
            const expanded = Boolean(expandedIds[tc.toolCallId]);
            const highlighted = highlightedToolCallId === tc.toolCallId;
            const outputText = formatOutput(tc.result ?? tc.partialResult);

            return (
              <div
                key={tc.toolCallId}
                ref={(el) => {
                  itemRefs.current[tc.toolCallId] = el;
                }}
                className={`rounded-lg border overflow-hidden transition-colors ${
                  highlighted
                    ? 'border-blue-400 bg-blue-500/10'
                    : 'border-border-subtle bg-surface-0'
                }`}
              >
                <button
                  onClick={() => toggleExpand(tc.toolCallId)}
                  className="w-full px-2.5 py-2 flex items-center gap-2 text-left hover:bg-surface-2/60"
                >
                  {expanded ? (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                  )}

                  {tc.status === 'running' ? (
                    <Loader2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 animate-spin shrink-0" />
                  ) : tc.status === 'error' ? (
                    <XCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  )}

                  <span className="font-mono text-xs font-medium text-slate-900 dark:text-slate-100 truncate flex-1">
                    {tc.toolName}
                  </span>

                  {tc.durationMs !== undefined && (
                    <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                      {tc.durationMs}ms
                    </span>
                  )}
                </button>

                {expanded && (
                  <div className="px-2.5 pb-2.5 pt-1 border-t border-border-subtle space-y-2 text-[11px]">
                    <div>
                      <div className="text-slate-500 dark:text-slate-400 font-semibold mb-1">Arguments</div>
                      <pre className="p-2 rounded bg-surface-1 border border-border-subtle font-mono text-slate-800 dark:text-slate-200 overflow-x-auto max-h-44">
                        {JSON.stringify(tc.args ?? {}, null, 2)}
                      </pre>
                    </div>

                    {outputText && (
                      <div>
                        <div className="text-slate-500 dark:text-slate-400 font-semibold mb-1">
                          {tc.status === 'running' ? 'Partial Output' : 'Output'}
                        </div>
                        <pre
                          className={`p-2 rounded border font-mono overflow-x-auto max-h-60 whitespace-pre-wrap ${
                            tc.isError
                              ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-300 dark:border-rose-500/30 text-rose-800 dark:text-rose-200'
                              : 'bg-surface-1 border-border-subtle text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {outputText}
                        </pre>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
