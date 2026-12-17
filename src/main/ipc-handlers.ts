import fs from 'node:fs/promises';
import { BrowserWindow, dialog, ipcMain, nativeTheme, shell } from 'electron';
import { IPC_CHANNELS } from '@shared/ipc-channels';
import type {
  AppSettings,
  ExtensionItem,
  WorkspaceBootstrapData
} from '@shared/domain-types';
import type {
  AgentMessage,
  Model,
  PiStreamEvent,
  RpcCommand,
  RpcExtensionUIRequest,
  RpcExtensionUIResponse,
  RpcSessionState,
  RpcSlashCommand,
  SessionStats,
  ThinkingLevel
} from '@shared/rpc-types';
import { SettingsStore } from './config/settings-store';
import { recordRecentProject, removeRecentProject } from './config/recent-projects';
import { PiConfigService } from './config/pi-config-service';
import { updateApplicationMenu } from './menu';
import { DiffService } from './fs/diff-service';
import { readWorkspaceFile, writeWorkspaceFilePreservingEOL } from './fs/file-io-service';
import { FileTreeService } from './fs/file-tree-service';
import { GitService } from './fs/git-service';
import { AgentSupervisor } from './rpc/agent-supervisor';
import { isAllowedExternalUrl } from './security';
import { SessionService } from './sessions/session-service';

export interface MainServices {
  settingsStore: SettingsStore;
  supervisor: AgentSupervisor;
  fileTreeService: FileTreeService;
  diffService: DiffService;
  gitService: GitService;
  sessionService: SessionService;
  piConfigService: PiConfigService;
}

export function registerIpcHandlers(
  getWindow: () => BrowserWindow | null,
  services: MainServices
): void {
  const sendToRenderer = (channel: string, payload: unknown) => {
    const win = getWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send(channel, payload);
    }
  };

  let activeSessionFile: string | undefined;
  let workspaceGeneration = 0;

  // Forward supervisor events to renderer & hook diff snapshots on tool execution
  services.supervisor.on('rpcEvent', (ev: PiStreamEvent) => {
    sendToRenderer(IPC_CHANNELS.EVENT_RPC_STREAM, ev);

    if (ev.type === 'tool_execution_start') {
      const args = (ev as { args?: Record<string, unknown> }).args;
      const toolName = (ev as { toolName?: string }).toolName;
      if ((toolName === 'edit' || toolName === 'write') && typeof args?.path === 'string') {
        void services.diffService.captureBeforeTool(args.path);
      }
    } else if (ev.type === 'tool_execution_end' || ev.type === 'agent_settled') {
      void services.diffService.computeDiffs().then((diffs) => {
        sendToRenderer(IPC_CHANNELS.EVENT_DIFF_UPDATED, diffs);
      });
    }
  });

  services.supervisor.on('extensionUIRequest', (req: RpcExtensionUIRequest) => {
    sendToRenderer(IPC_CHANNELS.EVENT_EXTENSION_UI_REQUEST, req);
  });

  services.supervisor.on('status', (info) => {
    sendToRenderer(IPC_CHANNELS.EVENT_AGENT_STATUS, info);
  });

  services.supervisor.on('log', (entry) => {
    sendToRenderer(IPC_CHANNELS.EVENT_LOG_APPENDED, entry);
  });

  services.fileTreeService.on('changed', (payload) => {
    sendToRenderer(IPC_CHANNELS.EVENT_FS_CHANGED, payload);
  });

  async function openProjectFolderDialog(): Promise<string | null> {
    const win = getWindow();
    const opts: Electron.OpenDialogOptions = {
      properties: ['openDirectory'],
      title: 'プロジェクトフォルダを選択'
    };
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    if (res.canceled || res.filePaths.length === 0) {
      return null;
    }
    return res.filePaths[0];
  }

  function refreshMenu(recentProjects: readonly string[]): void {
    updateApplicationMenu({
      recentProjects,
      onOpenProject: () => {
        void (async () => {
          const selectedPath = await openProjectFolderDialog();
          if (!selectedPath) return;
          const data = await startWorkspace(selectedPath);
          sendToRenderer(IPC_CHANNELS.EVENT_WORKSPACE_CHANGED, data);
        })();
      },
      onOpenRecentProject: (projectPath: string) => {
        void (async () => {
          try {
            const stat = await fs.stat(projectPath);
            if (!stat.isDirectory()) {
              throw new Error('Not a directory');
            }
          } catch {
            const updated = removeRecentProject(
              services.settingsStore.get().recentProjects,
              projectPath
            );
            await services.settingsStore.update({ recentProjects: updated });
            refreshMenu(updated);
            dialog.showErrorBox(
              'Project Not Found',
              `The project directory could not be found:\n${projectPath}`
            );
            return;
          }

          const data = await startWorkspace(projectPath);
          sendToRenderer(IPC_CHANNELS.EVENT_WORKSPACE_CHANGED, data);
        })();
      },
      onClearRecentProjects: () => {
        void (async () => {
          await services.settingsStore.update({ recentProjects: [] });
          refreshMenu([]);
        })();
      }
    });
  }

  refreshMenu(services.settingsStore.get().recentProjects);

  async function startWorkspace(workspacePath: string): Promise<WorkspaceBootstrapData> {
    const generation = ++workspaceGeneration;
    const currentSettings = services.settingsStore.get();
    const recentProjects = recordRecentProject(currentSettings.recentProjects, workspacePath);
    const settings = await services.settingsStore.update({ workspacePath, recentProjects });
    refreshMenu(settings.recentProjects);
    services.supervisor.updateSettings(settings);
    services.diffService.setWorkspace(workspacePath);
    sendToRenderer(IPC_CHANNELS.EVENT_DIFF_UPDATED, []);
    await services.fileTreeService.setWorkspace(workspacePath);

    // Kick off git status in parallel with Pi RPC startup; do not block workspace readiness if slow.
    let resolvedGitStatus: Awaited<ReturnType<GitService['getStatus']>> | undefined;
    const gitStatusPromise = services.gitService.getStatus(workspacePath).then((status) => {
      resolvedGitStatus = status;
      return status;
    });

    let state: RpcSessionState | undefined;
    let models: Model<any>[] = [];
    let thinkingLevels: ThinkingLevel[] = ['off'];
    let commands: RpcSlashCommand[] = [];
    let messages: AgentMessage[] = [];
    let stats: SessionStats | undefined;

    try {
      state = await services.supervisor.start(workspacePath);
      activeSessionFile = state.sessionFile;

      const [modelsRes, levelsRes, cmdsRes, msgsRes, statsRes] = await Promise.allSettled([
        services.supervisor.sendCommand<{ models: Model<any>[] }>({ type: 'get_available_models' }),
        services.supervisor.sendCommand<{ levels: ThinkingLevel[] }>({ type: 'get_available_thinking_levels' }),
        services.supervisor.sendCommand<{ commands: RpcSlashCommand[] }>({ type: 'get_commands' }),
        services.supervisor.sendCommand<{ messages: AgentMessage[] }>({ type: 'get_messages' }),
        services.supervisor.sendCommand<SessionStats>({ type: 'get_session_stats' })
      ]);

      if (modelsRes.status === 'fulfilled' && modelsRes.value?.models) models = modelsRes.value.models;
      if (levelsRes.status === 'fulfilled' && levelsRes.value?.levels) thinkingLevels = levelsRes.value.levels;
      if (cmdsRes.status === 'fulfilled' && cmdsRes.value?.commands) commands = cmdsRes.value.commands;
      if (msgsRes.status === 'fulfilled' && msgsRes.value?.messages) messages = msgsRes.value.messages;
      if (statsRes.status === 'fulfilled') stats = statsRes.value;

      // Sync persisted auto-compaction / auto-retry preferences
      void services.supervisor
        .sendCommand({ type: 'set_auto_compaction', enabled: settings.autoCompaction })
        .catch(() => {});
      void services.supervisor
        .sendCommand({ type: 'set_auto_retry', enabled: settings.autoRetry })
        .catch(() => {});
    } catch {
      // Supervisor status is already updated to 'crashed' with error details
    }

    // Compute git status (if still pending) & diffs in background so large repos never block switching.
    void gitStatusPromise
      .then(async (gitStatus) => {
        if (workspaceGeneration !== generation) return;
        sendToRenderer(IPC_CHANNELS.EVENT_GIT_STATUS, gitStatus);
        const diffs = await services.diffService.computeDiffs(gitStatus);
        if (workspaceGeneration !== generation) return;
        sendToRenderer(IPC_CHANNELS.EVENT_DIFF_UPDATED, diffs);
      })
      .catch(() => {
        // ignore transient git/diff errors
      });

    return {
      processInfo: services.supervisor.getStatus(),
      settings,
      state,
      models,
      thinkingLevels,
      commands,
      messages,
      stats,
      gitStatus: resolvedGitStatus
    };
  }

  // Lifecycle & workspace
  ipcMain.handle(IPC_CHANNELS.APP_BOOTSTRAP, async () => {
    const settings = await services.settingsStore.load();
    return startWorkspace(settings.workspacePath || process.cwd());
  });

  ipcMain.handle(IPC_CHANNELS.WORKSPACE_SELECT, async () => {
    const selectedPath = await openProjectFolderDialog();
    if (!selectedPath) {
      return null;
    }
    return startWorkspace(selectedPath);
  });

  ipcMain.handle(IPC_CHANNELS.WORKSPACE_SET, async (_ev, dirPath: string) => {
    return startWorkspace(dirPath);
  });

  ipcMain.handle(IPC_CHANNELS.AGENT_RESTART, async () => {
    const settings = services.settingsStore.get();
    return startWorkspace(settings.workspacePath || process.cwd());
  });

  ipcMain.handle(IPC_CHANNELS.AGENT_STATUS, () => services.supervisor.getStatus());

  // RPC commands
  ipcMain.handle(IPC_CHANNELS.RPC_COMMAND, async (_ev, command: RpcCommand) => {
    const res = await services.supervisor.sendCommand(command);
    if (
      command.type === 'new_session' ||
      command.type === 'switch_session' ||
      command.type === 'fork' ||
      command.type === 'clone'
    ) {
      try {
        const state = await services.supervisor.sendCommand<RpcSessionState>({ type: 'get_state' });
        activeSessionFile = state.sessionFile;
      } catch {
        // ignore
      }
    }
    return res;
  });

  ipcMain.handle(IPC_CHANNELS.RPC_EXTENSION_UI_RESPONSE, async (_ev, response: RpcExtensionUIResponse) => {
    await services.supervisor.sendExtensionUIResponse(response);
  });

  // File tree & File I/O
  ipcMain.handle(IPC_CHANNELS.FS_GET_TREE, async (_ev, dirPath?: string) => {
    return services.fileTreeService.readDirectory(dirPath);
  });

  ipcMain.handle(IPC_CHANNELS.FS_LIST_FILES, async () => {
    return services.fileTreeService.listAllFiles();
  });

  ipcMain.handle(IPC_CHANNELS.FS_READ_FILE, async (_ev, relativePath: string) => {
    const root = services.settingsStore.get().workspacePath;
    return readWorkspaceFile(root, relativePath);
  });

  ipcMain.handle(IPC_CHANNELS.FS_APPLY_CODE, async (_ev, relativePath: string, content: string) => {
    const root = services.settingsStore.get().workspacePath;
    await services.diffService.captureBeforeTool(relativePath);
    const writtenPath = await writeWorkspaceFilePreservingEOL(root, relativePath, content);
    const diffs = await services.diffService.computeDiffs();
    sendToRenderer(IPC_CHANNELS.EVENT_DIFF_UPDATED, diffs);
    return { ok: true, path: writtenPath };
  });

  // Diff & Git
  ipcMain.handle(IPC_CHANNELS.DIFF_GET_ALL, () => services.diffService.computeDiffs());
  ipcMain.handle(IPC_CHANNELS.DIFF_ACCEPT_FILE, (_ev, rel: string) =>
    services.diffService.acceptFile(rel)
  );
  ipcMain.handle(IPC_CHANNELS.DIFF_REVERT_FILE, (_ev, rel: string) =>
    services.diffService.revertFile(rel)
  );
  ipcMain.handle(IPC_CHANNELS.DIFF_ACCEPT_HUNK, (_ev, rel: string, idx: number) =>
    services.diffService.acceptHunk(rel, idx)
  );
  ipcMain.handle(IPC_CHANNELS.DIFF_REVERT_HUNK, (_ev, rel: string, idx: number) =>
    services.diffService.revertHunk(rel, idx)
  );
  ipcMain.handle(IPC_CHANNELS.GIT_STATUS, () =>
    services.gitService.getStatus(services.settingsStore.get().workspacePath)
  );

  // Sessions
  ipcMain.handle(IPC_CHANNELS.SESSIONS_LIST, async () => {
    const root = services.settingsStore.get().workspacePath;
    return services.sessionService.listSessions(root, activeSessionFile);
  });

  ipcMain.handle(IPC_CHANNELS.SESSIONS_DELETE, async (_ev, sessionPath: string) => {
    await services.sessionService.deleteSession(sessionPath);
  });

  ipcMain.handle(
    IPC_CHANNELS.SESSIONS_EXPORT_FILE,
    async (_ev, defaultFileName: string, content: string, format: 'md' | 'json' | 'html') => {
      const win = getWindow();
      const filters =
        format === 'html'
          ? [{ name: 'HTML', extensions: ['html'] }]
          : format === 'json'
            ? [{ name: 'JSON', extensions: ['json'] }]
            : [{ name: 'Markdown', extensions: ['md'] }];

      const saveOpts: Electron.SaveDialogOptions = {
        defaultPath: defaultFileName,
        filters
      };
      const res = win
        ? await dialog.showSaveDialog(win, saveOpts)
        : await dialog.showSaveDialog(saveOpts);
      if (res.canceled || !res.filePath) return null;

      if (format === 'html') {
        const rpcRes = await services.supervisor.sendCommand<{ path: string }>({
          type: 'export_html',
          outputPath: res.filePath
        });
        return rpcRes.path;
      }

      await fs.writeFile(res.filePath, content, 'utf8');
      return res.filePath;
    }
  );

  // Settings & Extensions
  ipcMain.handle(IPC_CHANNELS.SETTINGS_GET, () => services.settingsStore.get());

  ipcMain.handle(IPC_CHANNELS.SETTINGS_UPDATE, async (_ev, patch: Partial<AppSettings>) => {
    const updated = await services.settingsStore.update(patch);
    services.supervisor.updateSettings(updated);
    if (patch.theme !== undefined) {
      nativeTheme.themeSource = updated.theme;
      const win = getWindow();
      if (win && !win.isDestroyed()) {
        win.setBackgroundColor(updated.theme === 'light' ? '#ffffff' : '#0d1117');
      }
    }
    if (patch.autoCompaction !== undefined) {
      void services.supervisor
        .sendCommand({ type: 'set_auto_compaction', enabled: patch.autoCompaction })
        .catch(() => {});
    }
    if (patch.autoRetry !== undefined) {
      void services.supervisor
        .sendCommand({ type: 'set_auto_retry', enabled: patch.autoRetry })
        .catch(() => {});
    }
    return updated;
  });

  ipcMain.handle(IPC_CHANNELS.EXTENSIONS_LIST, () =>
    services.piConfigService.listExtensions(services.settingsStore.get().workspacePath)
  );

  ipcMain.handle(
    IPC_CHANNELS.EXTENSIONS_TOGGLE,
    (_ev, item: ExtensionItem, enabled: boolean) =>
      services.piConfigService.toggleExtension(
        services.settingsStore.get().workspacePath,
        item,
        enabled
      )
  );

  ipcMain.handle(
    IPC_CHANNELS.EXTENSIONS_ADD_MCP,
    (
      _ev,
      input: {
        name: string;
        scope: 'global' | 'project';
        transport: 'stdio' | 'http';
        command?: string;
        args?: string[];
        url?: string;
      }
    ) => services.piConfigService.addMcpServer(services.settingsStore.get().workspacePath, input)
  );

  ipcMain.handle(
    IPC_CHANNELS.EXTENSIONS_ADD_PACKAGE,
    (_ev, input: { pathOrSpec: string; scope: 'global' | 'project' }) =>
      services.piConfigService.addExtensionPath(services.settingsStore.get().workspacePath, input)
  );

  ipcMain.handle(IPC_CHANNELS.LOGS_GET, () => services.supervisor.getLogs());
  ipcMain.handle(IPC_CHANNELS.LOGS_CLEAR, () => services.supervisor.clearLogs());

  ipcMain.handle(IPC_CHANNELS.OPEN_EXTERNAL, async (_ev, rawUrl: string) => {
    if (!isAllowedExternalUrl(rawUrl)) {
      throw new Error(`Blocked disallowed URL scheme: ${rawUrl}`);
    }
    await shell.openExternal(rawUrl);
  });
}
