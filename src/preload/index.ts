import { contextBridge, ipcRenderer } from 'electron';
import { IPC_CHANNELS, type PiDesktopApi } from '@shared/ipc-channels';
import type {
  AgentProcessInfo,
  AppSettings,
  DiagnosticLogEntry,
  DiffFile,
  ExtensionItem,
  GitStatusInfo,
  WorkspaceBootstrapData
} from '@shared/domain-types';
import type {
  PiStreamEvent,
  RpcCommand,
  RpcExtensionUIRequest,
  RpcExtensionUIResponse
} from '@shared/rpc-types';

function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
  const wrapped = (_event: Electron.IpcRendererEvent, payload: T) => listener(payload);
  ipcRenderer.on(channel, wrapped);
  return () => {
    ipcRenderer.removeListener(channel, wrapped);
  };
}

const piApi: PiDesktopApi = {
  bootstrap: () => ipcRenderer.invoke(IPC_CHANNELS.APP_BOOTSTRAP),
  selectWorkspace: () => ipcRenderer.invoke(IPC_CHANNELS.WORKSPACE_SELECT),
  setWorkspace: (dirPath: string) => ipcRenderer.invoke(IPC_CHANNELS.WORKSPACE_SET, dirPath),
  restartAgent: () => ipcRenderer.invoke(IPC_CHANNELS.AGENT_RESTART),
  getAgentStatus: () => ipcRenderer.invoke(IPC_CHANNELS.AGENT_STATUS),

  sendRpcCommand: <T = unknown>(command: RpcCommand) =>
    ipcRenderer.invoke(IPC_CHANNELS.RPC_COMMAND, command) as Promise<T>,
  respondExtensionUI: (response: RpcExtensionUIResponse) =>
    ipcRenderer.invoke(IPC_CHANNELS.RPC_EXTENSION_UI_RESPONSE, response),

  getFileTree: (dirPath?: string) => ipcRenderer.invoke(IPC_CHANNELS.FS_GET_TREE, dirPath),
  listWorkspaceFiles: () => ipcRenderer.invoke(IPC_CHANNELS.FS_LIST_FILES),
  readFile: (relativePath: string) => ipcRenderer.invoke(IPC_CHANNELS.FS_READ_FILE, relativePath),
  applyCodeToFile: (relativePath: string, content: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.FS_APPLY_CODE, relativePath, content),

  getDiffs: () => ipcRenderer.invoke(IPC_CHANNELS.DIFF_GET_ALL),
  acceptDiffFile: (relativePath: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.DIFF_ACCEPT_FILE, relativePath),
  revertDiffFile: (relativePath: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.DIFF_REVERT_FILE, relativePath),
  acceptDiffHunk: (relativePath: string, hunkIndex: number) =>
    ipcRenderer.invoke(IPC_CHANNELS.DIFF_ACCEPT_HUNK, relativePath, hunkIndex),
  revertDiffHunk: (relativePath: string, hunkIndex: number) =>
    ipcRenderer.invoke(IPC_CHANNELS.DIFF_REVERT_HUNK, relativePath, hunkIndex),
  getGitStatus: () => ipcRenderer.invoke(IPC_CHANNELS.GIT_STATUS),

  listSessions: () => ipcRenderer.invoke(IPC_CHANNELS.SESSIONS_LIST),
  deleteSession: (sessionPath: string) => ipcRenderer.invoke(IPC_CHANNELS.SESSIONS_DELETE, sessionPath),
  saveExportFile: (defaultFileName: string, content: string, format: 'md' | 'json' | 'html') =>
    ipcRenderer.invoke(IPC_CHANNELS.SESSIONS_EXPORT_FILE, defaultFileName, content, format),

  getSettings: () => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_GET),
  updateSettings: (patch: Partial<AppSettings>) =>
    ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_UPDATE, patch),
  listExtensions: () => ipcRenderer.invoke(IPC_CHANNELS.EXTENSIONS_LIST),
  toggleExtension: (item: ExtensionItem, enabled: boolean) =>
    ipcRenderer.invoke(IPC_CHANNELS.EXTENSIONS_TOGGLE, item, enabled),
  addMcpServer: (input) => ipcRenderer.invoke(IPC_CHANNELS.EXTENSIONS_ADD_MCP, input),
  addExtensionPath: (input) => ipcRenderer.invoke(IPC_CHANNELS.EXTENSIONS_ADD_PACKAGE, input),
  getLogs: () => ipcRenderer.invoke(IPC_CHANNELS.LOGS_GET),
  clearLogs: () => ipcRenderer.invoke(IPC_CHANNELS.LOGS_CLEAR),

  openExternal: (url: string) => ipcRenderer.invoke(IPC_CHANNELS.OPEN_EXTERNAL, url),

  onRpcStream: (listener) => subscribe<PiStreamEvent>(IPC_CHANNELS.EVENT_RPC_STREAM, listener),
  onExtensionUIRequest: (listener) =>
    subscribe<RpcExtensionUIRequest>(IPC_CHANNELS.EVENT_EXTENSION_UI_REQUEST, listener),
  onAgentStatus: (listener) =>
    subscribe<AgentProcessInfo>(IPC_CHANNELS.EVENT_AGENT_STATUS, listener),
  onFsChanged: (listener) =>
    subscribe<{ event: string; path: string }>(IPC_CHANNELS.EVENT_FS_CHANGED, listener),
  onDiffUpdated: (listener) => subscribe<DiffFile[]>(IPC_CHANNELS.EVENT_DIFF_UPDATED, listener),
  onGitStatus: (listener) => subscribe<GitStatusInfo>(IPC_CHANNELS.EVENT_GIT_STATUS, listener),
  onLogAppended: (listener) =>
    subscribe<DiagnosticLogEntry>(IPC_CHANNELS.EVENT_LOG_APPENDED, listener),
  onWorkspaceChanged: (listener) =>
    subscribe<WorkspaceBootstrapData>(IPC_CHANNELS.EVENT_WORKSPACE_CHANGED, listener)
};

contextBridge.exposeInMainWorld('piApi', piApi);
