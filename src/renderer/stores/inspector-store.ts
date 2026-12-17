import { create } from 'zustand';
import type {
  DiagnosticLogEntry,
  DiffFile,
  ExtensionItem,
  PendingExtensionDialog,
  ToolCallItem
} from '@shared/domain-types';
import {
  isDialogUIRequest,
  type AgentMessage,
  type RpcExtensionUIRequest,
  type SessionStats
} from '@shared/rpc-types';
import { extractToolCallsFromMessages } from '@shared/stream-utils';

export interface ToastNotification {
  id: string;
  message: string;
  notifyType: 'info' | 'warning' | 'error';
  createdAt: number;
}

export interface LiveUsage {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  totalTokens: number;
  costTotal: number;
}

export interface ExtensionWidget {
  key: string;
  lines: string[];
  placement: 'aboveEditor' | 'belowEditor';
}

interface InspectorState {
  // Tool Calls
  toolCalls: ToolCallItem[];
  highlightedToolCallId: string | null;

  // Extension UI sub-protocol
  pendingDialogs: PendingExtensionDialog[];
  toasts: ToastNotification[];
  extensionStatuses: Record<string, string>;
  extensionWidgets: Record<string, ExtensionWidget>;

  // Diff
  diffs: DiffFile[];
  selectedDiffPath: string | null;
  diffViewMode: 'side-by-side' | 'inline';

  // Status & metrics
  sessionStats: SessionStats | null;
  liveUsage: LiveUsage | null;

  // Extensions & Logs
  extensions: ExtensionItem[];
  logs: DiagnosticLogEntry[];

  // Actions
  onToolExecutionStart: (toolCallId: string, toolName: string, args: Record<string, unknown>) => void;
  onToolExecutionUpdate: (toolCallId: string, partialResult: unknown) => void;
  onToolExecutionEnd: (
    toolCallId: string,
    result: unknown,
    isError: boolean,
    durationMs?: number
  ) => void;
  setHighlightedToolCallId: (id: string | null) => void;
  clearToolCalls: () => void;
  restoreToolCallsFromMessages: (messages: AgentMessage[]) => void;

  handleExtensionUIRequest: (req: RpcExtensionUIRequest, onEditorText?: (text: string) => void) => void;
  dismissDialog: (id: string) => void;
  dismissToast: (id: string) => void;
  pushToast: (message: string, notifyType?: 'info' | 'warning' | 'error') => void;

  setDiffs: (diffs: DiffFile[]) => void;
  setSelectedDiffPath: (path: string | null) => void;
  setDiffViewMode: (mode: 'side-by-side' | 'inline') => void;

  setSessionStats: (stats: SessionStats | null) => void;
  setLiveUsage: (usage: LiveUsage | null) => void;

  setExtensions: (items: ExtensionItem[]) => void;
  setLogs: (logs: DiagnosticLogEntry[]) => void;
  appendLog: (entry: DiagnosticLogEntry) => void;
  clearLogsLocal: () => void;
}

export const useInspectorStore = create<InspectorState>((set, get) => ({
  toolCalls: [],
  highlightedToolCallId: null,
  pendingDialogs: [],
  toasts: [],
  extensionStatuses: {},
  extensionWidgets: {},
  diffs: [],
  selectedDiffPath: null,
  diffViewMode: 'side-by-side',
  sessionStats: null,
  liveUsage: null,
  extensions: [],
  logs: [],

  onToolExecutionStart: (toolCallId, toolName, args) =>
    set((s) => ({
      toolCalls: [
        ...s.toolCalls,
        {
          toolCallId,
          toolName,
          args,
          status: 'running',
          startedAt: Date.now()
        }
      ]
    })),

  onToolExecutionUpdate: (toolCallId, partialResult) =>
    set((s) => ({
      toolCalls: s.toolCalls.map((tc) =>
        tc.toolCallId === toolCallId ? { ...tc, partialResult } : tc
      )
    })),

  onToolExecutionEnd: (toolCallId, result, isError, durationMs) =>
    set((s) => ({
      toolCalls: s.toolCalls.map((tc) =>
        tc.toolCallId === toolCallId
          ? {
              ...tc,
              status: isError ? 'error' : 'success',
              result,
              isError,
              endedAt: Date.now(),
              durationMs: durationMs ?? Date.now() - tc.startedAt
            }
          : tc
      )
    })),

  setHighlightedToolCallId: (highlightedToolCallId) => set({ highlightedToolCallId }),
  clearToolCalls: () => set({ toolCalls: [], highlightedToolCallId: null }),
  restoreToolCallsFromMessages: (messages) =>
    set({
      toolCalls: extractToolCallsFromMessages(messages),
      highlightedToolCallId: null
    }),

  handleExtensionUIRequest: (req, onEditorText) => {
    if (isDialogUIRequest(req)) {
      const now = Date.now();
      const timeout = 'timeout' in req && typeof req.timeout === 'number' ? req.timeout : undefined;
      const entry: PendingExtensionDialog = {
        request: req,
        receivedAt: now,
        expiresAt: timeout ? now + timeout : undefined
      };
      set((s) => ({ pendingDialogs: [...s.pendingDialogs, entry] }));

      if (timeout && timeout > 0) {
        setTimeout(() => {
          get().dismissDialog(req.id);
        }, timeout);
      }
      return;
    }

    switch (req.method) {
      case 'notify':
        get().pushToast(req.message, req.notifyType ?? 'info');
        break;
      case 'setStatus':
        set((s) => {
          const next = { ...s.extensionStatuses };
          if (req.statusText === undefined) {
            delete next[req.statusKey];
          } else {
            next[req.statusKey] = req.statusText;
          }
          return { extensionStatuses: next };
        });
        break;
      case 'setWidget':
        set((s) => {
          const next = { ...s.extensionWidgets };
          if (!req.widgetLines || req.widgetLines.length === 0) {
            delete next[req.widgetKey];
          } else {
            next[req.widgetKey] = {
              key: req.widgetKey,
              lines: req.widgetLines,
              placement: req.widgetPlacement ?? 'aboveEditor'
            };
          }
          return { extensionWidgets: next };
        });
        break;
      case 'setTitle':
        document.title = req.title || 'Pi Coding Agent GUI';
        break;
      case 'set_editor_text':
        onEditorText?.(req.text);
        break;
    }
  },

  dismissDialog: (id) =>
    set((s) => ({
      pendingDialogs: s.pendingDialogs.filter((d) => d.request.id !== id)
    })),

  dismissToast: (id) =>
    set((s) => ({
      toasts: s.toasts.filter((t) => t.id !== id)
    })),

  pushToast: (message, notifyType = 'info') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    set((s) => ({
      toasts: [...s.toasts, { id, message, notifyType, createdAt: Date.now() }]
    }));
    setTimeout(() => {
      get().dismissToast(id);
    }, 5000);
  },

  setDiffs: (diffs) =>
    set((s) => {
      const stillExists = diffs.some((d) => d.relativePath === s.selectedDiffPath);
      return {
        diffs,
        selectedDiffPath: stillExists ? s.selectedDiffPath : diffs[0]?.relativePath ?? null
      };
    }),

  setSelectedDiffPath: (selectedDiffPath) => set({ selectedDiffPath }),
  setDiffViewMode: (diffViewMode) => set({ diffViewMode }),

  setSessionStats: (sessionStats) => set({ sessionStats }),
  setLiveUsage: (liveUsage) => set({ liveUsage }),

  setExtensions: (extensions) => set({ extensions }),
  setLogs: (logs) => set({ logs }),
  appendLog: (entry) =>
    set((s) => ({
      logs: [...s.logs.slice(-1999), entry]
    })),
  clearLogsLocal: () => set({ logs: [] })
}));
