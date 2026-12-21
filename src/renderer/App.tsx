import React, { useCallback, useEffect } from 'react';
import type { SessionSummary, WorkspaceBootstrapData } from '@shared/domain-types';
import type {
  AgentMessage,
  PiStreamEvent,
  RpcSessionState,
  SessionStats,
  ThinkingLevel
} from '@shared/rpc-types';
import { useSettingsStore } from './stores/settings-store';
import { useWorkspaceStore } from './stores/workspace-store';
import { useSessionStore } from './stores/session-store';
import { useChatStore } from './stores/chat-store';
import { useInspectorStore } from './stores/inspector-store';
import { HeaderBar } from './components/layout/HeaderBar';
import { SplitPaneLayout } from './components/layout/SplitPaneLayout';
import { ExtensionStatusBar } from './components/layout/ExtensionStatusBar';
import { FileTreePanel } from './components/left-pane/FileTreePanel';
import { SessionListPanel } from './components/left-pane/SessionListPanel';
import { SessionTreeModal } from './components/left-pane/SessionTreeModal';
import { ChatHistory } from './components/center-pane/ChatHistory';
import { PromptComposer } from './components/center-pane/PromptComposer';
import { SessionTitleBar } from './components/center-pane/SessionTitleBar';
import { InspectorTabs } from './components/right-pane/InspectorTabs';
import { SettingsModal } from './components/modals/SettingsModal';
import { ExtensionUIDialogModal } from './components/modals/ExtensionUIDialogModal';
import {
  buildAssistantMessageFileName,
  formatAssistantMessageAsMarkdown,
  formatSessionAsMarkdown
} from './utils/export-utils';

export const App: React.FC = () => {
  const theme = useSettingsStore((s) => s.settings.theme);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'light') {
      root.classList.remove('dark');
    } else {
      root.classList.add('dark');
    }
    try {
      window.localStorage.setItem('pi-gui-theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const applyBootstrap = useCallback(async (data: WorkspaceBootstrapData) => {
    const settingsStore = useSettingsStore.getState();
    settingsStore.setSettings(data.settings);
    settingsStore.setProcessInfo(data.processInfo);
    settingsStore.setSessionState(data.state ?? null);
    settingsStore.setAvailableModels(data.models ?? []);
    settingsStore.setAvailableThinkingLevels(data.thinkingLevels ?? ['off']);
    settingsStore.setSlashCommands(data.commands ?? []);
    settingsStore.setGitStatus(
      data.gitStatus ?? { isGitRepo: false, branch: null, changedFiles: [] }
    );

    const messages = data.messages ?? [];
    const chatStore = useChatStore.getState();
    chatStore.resetForSession(messages);

    const inspectorStore = useInspectorStore.getState();
    inspectorStore.restoreToolCallsFromMessages(messages);
    inspectorStore.setSessionStats(data.stats ?? null);
    inspectorStore.setLiveUsage(null);

    const workspaceStore = useWorkspaceStore.getState();
    workspaceStore.setRootPath(data.settings.workspacePath);

    await Promise.all([
      workspaceStore.loadRoot(),
      window.piApi.getLogs().then((logs) => inspectorStore.setLogs(logs)),
      window.piApi.listExtensions().then((extensions) => inspectorStore.setExtensions(extensions)),
      useSessionStore.getState().refreshSessions()
    ]);

    // Pre-warm the file search / @mention index in the background without blocking UI readiness.
    void useWorkspaceStore.getState().ensureFileIndex();
  }, []);

  const syncSessionStateAndStats = useCallback(async () => {
    try {
      const [state, stats, gitStatus] = await Promise.all([
        window.piApi.sendRpcCommand<RpcSessionState>({ type: 'get_state' }),
        window.piApi.sendRpcCommand<SessionStats>({ type: 'get_session_stats' }),
        window.piApi.getGitStatus()
      ]);
      useSettingsStore.getState().setSessionState(state);
      useSettingsStore.getState().setGitStatus(gitStatus);
      useInspectorStore.getState().setSessionStats(stats);
    } catch {
      // ignore if disconnected
    }
  }, []);

  // Subscribe to Main -> Renderer events and bootstrap
  useEffect(() => {
    const unsubRpc = window.piApi.onRpcStream((ev: PiStreamEvent) => {
      const chat = useChatStore.getState();
      const inspector = useInspectorStore.getState();
      const settings = useSettingsStore.getState();

      switch (ev.type) {
        case 'agent_start':
          chat.onAgentStart();
          break;
        case 'message_start':
          chat.onMessageStart((ev as { message: AgentMessage }).message);
          break;
        case 'message_update': {
          const upd = ev as {
            assistantMessageEvent?: Record<string, unknown>;
            usage?: {
              input?: number;
              output?: number;
              cacheRead?: number;
              cacheWrite?: number;
              totalTokens?: number;
              cost?: { total?: number };
            };
          };
          if (upd.assistantMessageEvent) {
            chat.onMessageUpdate(upd.assistantMessageEvent);
          }
          if (upd.usage) {
            inspector.setLiveUsage({
              input: upd.usage.input ?? 0,
              output: upd.usage.output ?? 0,
              cacheRead: upd.usage.cacheRead ?? 0,
              cacheWrite: upd.usage.cacheWrite ?? 0,
              totalTokens: upd.usage.totalTokens ?? 0,
              costTotal: upd.usage.cost?.total ?? 0
            });
          }
          break;
        }
        case 'message_end':
          chat.onMessageEnd((ev as { message: AgentMessage }).message);
          break;
        case 'tool_execution_start': {
          const t = ev as {
            toolCallId: string;
            toolName: string;
            args?: Record<string, unknown>;
          };
          inspector.onToolExecutionStart(t.toolCallId, t.toolName, t.args ?? {});
          break;
        }
        case 'tool_execution_update': {
          const t = ev as { toolCallId: string; partialResult?: unknown };
          inspector.onToolExecutionUpdate(t.toolCallId, t.partialResult);
          break;
        }
        case 'tool_execution_end': {
          const t = ev as {
            toolCallId: string;
            result?: unknown;
            isError?: boolean;
            durationMs?: number;
          };
          inspector.onToolExecutionEnd(t.toolCallId, t.result, Boolean(t.isError), t.durationMs);
          break;
        }
        case 'turn_end':
          void syncSessionStateAndStats();
          break;
        case 'agent_settled':
          chat.onAgentSettled();
          void syncSessionStateAndStats();
          void useSessionStore.getState().refreshSessions();
          break;
        case 'queue_update': {
          const q = ev as { steering?: string[]; followUp?: string[] };
          chat.onQueueUpdate(q.steering ?? [], q.followUp ?? []);
          break;
        }
        case 'compaction_start':
          chat.onCompactionStart();
          break;
        case 'compaction_end':
          chat.onCompactionEnd();
          void syncSessionStateAndStats();
          break;
        case 'auto_retry_start': {
          const r = ev as {
            attempt: number;
            maxAttempts: number;
            delayMs: number;
            errorMessage: string;
          };
          chat.onAutoRetryStart(r);
          break;
        }
        case 'auto_retry_end':
          chat.onAutoRetryEnd();
          break;
        case 'session_info_changed': {
          const info = ev as { name?: string };
          const cur = settings.sessionState;
          if (cur) settings.setSessionState({ ...cur, sessionName: info.name });
          void useSessionStore.getState().refreshSessions();
          break;
        }
        case 'thinking_level_changed': {
          const tl = ev as { level: ThinkingLevel };
          const cur = settings.sessionState;
          if (cur) settings.setSessionState({ ...cur, thinkingLevel: tl.level });
          break;
        }
        default:
          break;
      }
    });

    const unsubExtUI = window.piApi.onExtensionUIRequest((req) => {
      useInspectorStore
        .getState()
        .handleExtensionUIRequest(req, (text) => useChatStore.getState().setComposerText(text));
    });

    const unsubStatus = window.piApi.onAgentStatus((info) => {
      useSettingsStore.getState().setProcessInfo(info);
    });

    const unsubFs = window.piApi.onFsChanged(() => {
      const ws = useWorkspaceStore.getState();
      ws.markFileIndexDirty();
      void ws.refreshTree();
    });

    const unsubDiff = window.piApi.onDiffUpdated((diffs) => {
      useInspectorStore.getState().setDiffs(diffs);
    });

    const unsubGit = window.piApi.onGitStatus((gitStatus) => {
      useSettingsStore.getState().setGitStatus(gitStatus);
    });

    const unsubLog = window.piApi.onLogAppended((entry) => {
      useInspectorStore.getState().appendLog(entry);
    });

    const unsubWorkspace = window.piApi.onWorkspaceChanged((data) => {
      void applyBootstrap(data);
    });

    void window.piApi.bootstrap().then((data) => applyBootstrap(data));

    return () => {
      unsubRpc();
      unsubExtUI();
      unsubStatus();
      unsubFs();
      unsubDiff();
      unsubGit();
      unsubLog();
      unsubWorkspace();
    };
  }, [applyBootstrap, syncSessionStateAndStats]);

  // Workspace & Agent lifecycle actions
  const handleSelectWorkspace = async () => {
    const data = await window.piApi.selectWorkspace();
    if (data) await applyBootstrap(data);
  };

  const handleRestartAgent = async () => {
    const data = await window.piApi.restartAgent();
    await applyBootstrap(data);
  };

  // Session actions
  const syncAfterSessionChange = async () => {
    const [state, msgsRes, stats] = await Promise.all([
      window.piApi.sendRpcCommand<RpcSessionState>({ type: 'get_state' }),
      window.piApi.sendRpcCommand<{ messages: AgentMessage[] }>({ type: 'get_messages' }),
      window.piApi.sendRpcCommand<SessionStats>({ type: 'get_session_stats' })
    ]);
    const messages = msgsRes?.messages ?? [];
    useSettingsStore.getState().setSessionState(state);
    useChatStore.getState().resetForSession(messages);
    useInspectorStore.getState().restoreToolCallsFromMessages(messages);
    useInspectorStore.getState().setSessionStats(stats);
    await useSessionStore.getState().refreshSessions();
  };

  const handleNewSession = async () => {
    await window.piApi.sendRpcCommand({ type: 'new_session' });
    await syncAfterSessionChange();
  };

  const handleSwitchSession = async (sessionPath: string) => {
    await window.piApi.sendRpcCommand({ type: 'switch_session', sessionPath });
    await syncAfterSessionChange();
  };

  const handleCloneSession = async () => {
    await window.piApi.sendRpcCommand({ type: 'clone' });
    await syncAfterSessionChange();
    useInspectorStore.getState().pushToast('セッションを複製しました', 'info');
  };

  const handleRenameSession = async (name: string) => {
    await window.piApi.sendRpcCommand({ type: 'set_session_name', name });
    await syncSessionStateAndStats();
    await useSessionStore.getState().refreshSessions();
  };

  const handleDeleteSession = async (session: SessionSummary) => {
    const isActive =
      session.isActive || useSettingsStore.getState().sessionState?.sessionId === session.id;
    await window.piApi.deleteSession(session.path);
    if (isActive) {
      await handleNewSession();
    } else {
      await useSessionStore.getState().refreshSessions();
    }
  };

  const handleExportSession = async (format: 'html' | 'md' | 'json') => {
    const title = useSettingsStore.getState().sessionState?.sessionName || 'pi-session';
    const safeName = title.replace(/[^a-zA-Z0-9_-]/g, '_');

    let content = '';
    if (format === 'md') {
      const msgs = useChatStore.getState().messages;
      content = formatSessionAsMarkdown(title, msgs);
    } else if (format === 'json') {
      const entries = await window.piApi.sendRpcCommand({ type: 'get_entries' });
      content = JSON.stringify(entries, null, 2);
    }

    const savedPath = await window.piApi.saveExportFile(`${safeName}.${format}`, content, format);
    if (savedPath) {
      useInspectorStore.getState().pushToast(`エクスポート完了: ${savedPath}`, 'info');
    }
  };

  const handleDownloadAssistantMessage = async (message: AgentMessage, assistantIndex: number) => {
    const content = formatAssistantMessageAsMarkdown(message);
    if (!content.trim()) return;

    const title = useSettingsStore.getState().sessionState?.sessionName;
    const defaultFileName = buildAssistantMessageFileName(title, assistantIndex);

    try {
      const savedPath = await window.piApi.saveExportFile(defaultFileName, content, 'md');
      if (savedPath) {
        useInspectorStore.getState().pushToast(`Markdownを保存しました: ${savedPath}`, 'info');
      }
    } catch (err) {
      useInspectorStore
        .getState()
        .pushToast(`Markdownの保存に失敗しました: ${(err as Error).message}`, 'error');
    }
  };

  // Prompt & Queue & Abort actions
  const handleSendPrompt = async (mode: 'normal' | 'steer' | 'followUp') => {
    const chat = useChatStore.getState();
    const text = chat.composerText.trim();
    const images = chat.attachedImages.map((i) => i.image);
    if (!text && images.length === 0) return;

    // Handle GUI built-in slash shortcuts
    if (mode === 'normal' && text === '/new') {
      chat.setComposerText('');
      await handleNewSession();
      return;
    }
    if (mode === 'normal' && text.startsWith('/compact')) {
      chat.setComposerText('');
      const instructions = text.slice('/compact'.length).trim() || undefined;
      await handleCompact(instructions);
      return;
    }

    chat.setComposerText('');
    chat.clearAttachedImages();
    chat.setErrorBanner(null);

    try {
      if (mode === 'steer') {
        await window.piApi.sendRpcCommand({
          type: 'steer',
          message: text,
          images: images.length > 0 ? images : undefined
        });
      } else if (mode === 'followUp') {
        await window.piApi.sendRpcCommand({
          type: 'follow_up',
          message: text,
          images: images.length > 0 ? images : undefined
        });
      } else {
        await window.piApi.sendRpcCommand({
          type: 'prompt',
          message: text,
          images: images.length > 0 ? images : undefined
        });
      }
    } catch (err) {
      chat.setErrorBanner((err as Error).message);
      chat.setComposerText(text);
    }
  };

  const handleAbort = async () => {
    try {
      const cleared = await window.piApi.sendRpcCommand<{
        steering: string[];
        followUp: string[];
      }>({ type: 'clear_queue' });
      const restored = [...(cleared?.steering ?? []), ...(cleared?.followUp ?? [])].join('\n');
      if (restored) {
        const cur = useChatStore.getState().composerText;
        useChatStore.getState().setComposerText(cur ? `${cur}\n${restored}` : restored);
      }
      await window.piApi.sendRpcCommand({ type: 'abort' });
    } catch (err) {
      useChatStore.getState().setErrorBanner((err as Error).message);
    }
  };

  const handleClearQueue = async () => {
    try {
      const cleared = await window.piApi.sendRpcCommand<{
        steering: string[];
        followUp: string[];
      }>({ type: 'clear_queue' });
      const restored = [...(cleared?.steering ?? []), ...(cleared?.followUp ?? [])].join('\n');
      if (restored) {
        useChatStore.getState().setComposerText(restored);
      }
      useChatStore.getState().onQueueUpdate([], []);
    } catch {
      // ignore
    }
  };

  const handleForkEntry = async (entryId: string) => {
    const res = await window.piApi.sendRpcCommand<{ text: string; cancelled: boolean }>({
      type: 'fork',
      entryId
    });
    if (!res?.cancelled) {
      await syncAfterSessionChange();
      if (res?.text) {
        useChatStore.getState().setComposerText(res.text);
      }
    }
  };

  const handleEditAndResubmit = async (userText: string) => {
    try {
      const forkRes = await window.piApi.sendRpcCommand<{
        messages: Array<{ entryId: string; text: string }>;
      }>({ type: 'get_fork_messages' });
      const match = [...(forkRes?.messages ?? [])]
        .reverse()
        .find((m) => m.text.trim() === userText.trim());
      if (match) {
        await handleForkEntry(match.entryId);
      } else {
        useChatStore.getState().setComposerText(userText);
      }
    } catch {
      useChatStore.getState().setComposerText(userText);
    }
  };

  const handleRegenerateLast = async () => {
    try {
      const forkRes = await window.piApi.sendRpcCommand<{
        messages: Array<{ entryId: string; text: string }>;
      }>({ type: 'get_fork_messages' });
      const last = forkRes?.messages?.[forkRes.messages.length - 1];
      if (!last) return;
      const res = await window.piApi.sendRpcCommand<{ text: string; cancelled: boolean }>({
        type: 'fork',
        entryId: last.entryId
      });
      if (!res?.cancelled) {
        await syncAfterSessionChange();
        await window.piApi.sendRpcCommand({ type: 'prompt', message: res.text || last.text });
      }
    } catch (err) {
      useChatStore.getState().setErrorBanner((err as Error).message);
    }
  };

  const handleCompact = async (customInstructions?: string) => {
    try {
      await window.piApi.sendRpcCommand({ type: 'compact', customInstructions });
      await syncSessionStateAndStats();
      useInspectorStore.getState().pushToast('コンパクションが完了しました', 'info');
    } catch (err) {
      useInspectorStore.getState().pushToast(`コンパクション失敗: ${(err as Error).message}`, 'error');
    }
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-surface-0 text-slate-900 dark:text-slate-100 overflow-hidden">
      <HeaderBar
        onSelectWorkspace={() => void handleSelectWorkspace()}
        onRestartAgent={() => void handleRestartAgent()}
      />

      <SplitPaneLayout
        leftTop={<FileTreePanel />}
        leftBottom={
          <SessionListPanel
            onNewSession={handleNewSession}
            onSwitchSession={handleSwitchSession}
            onCloneSession={handleCloneSession}
            onRenameSession={handleRenameSession}
            onDeleteSession={handleDeleteSession}
            onExportSession={handleExportSession}
          />
        }
        center={
          <div className="flex-1 flex flex-col min-h-0">
            <SessionTitleBar
              onRenameSession={handleRenameSession}
              onExportHtml={() => handleExportSession('html')}
            />
            <ChatHistory
              onEditAndResubmit={handleEditAndResubmit}
              onRegenerateLast={handleRegenerateLast}
              onDownloadMessage={handleDownloadAssistantMessage}
            />
            <PromptComposer
              onSendPrompt={handleSendPrompt}
              onAbort={handleAbort}
              onClearQueue={handleClearQueue}
            />
          </div>
        }
        right={
          <InspectorTabs
            onRefreshStats={syncSessionStateAndStats}
            onCompact={() => handleCompact()}
            onRestartAgent={() => void handleRestartAgent()}
          />
        }
      />

      <ExtensionStatusBar />

      <SettingsModal onRestartAgent={() => void handleRestartAgent()} />
      <SessionTreeModal onForkEntry={handleForkEntry} />
      <ExtensionUIDialogModal />
    </div>
  );
};
