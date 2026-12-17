import type {
  AgentProcessInfo,
  AppSettings,
  DiagnosticLogEntry,
  DiffFile,
  ExtensionItem,
  FileNode,
  GitStatusInfo,
  SessionSummary,
  WorkspaceBootstrapData
} from './domain-types';
import type {
  PiStreamEvent,
  RpcCommand,
  RpcExtensionUIRequest,
  RpcExtensionUIResponse
} from './rpc-types';

export const IPC_CHANNELS = {
  // Lifecycle & workspace
  APP_BOOTSTRAP: 'app:bootstrap',
  WORKSPACE_SELECT: 'workspace:select',
  WORKSPACE_SET: 'workspace:set',
  AGENT_RESTART: 'agent:restart',
  AGENT_STATUS: 'agent:status',

  // RPC commands
  RPC_COMMAND: 'rpc:command',
  RPC_EXTENSION_UI_RESPONSE: 'rpc:extension-ui-response',

  // File tree & File I/O
  FS_GET_TREE: 'fs:get-tree',
  FS_LIST_FILES: 'fs:list-files',
  FS_READ_FILE: 'fs:read-file',
  FS_APPLY_CODE: 'fs:apply-code',

  // Diff & Git
  DIFF_GET_ALL: 'diff:get-all',
  DIFF_ACCEPT_FILE: 'diff:accept-file',
  DIFF_REVERT_FILE: 'diff:revert-file',
  DIFF_ACCEPT_HUNK: 'diff:accept-hunk',
  DIFF_REVERT_HUNK: 'diff:revert-hunk',
  GIT_STATUS: 'git:status',

  // Sessions
  SESSIONS_LIST: 'sessions:list',
  SESSIONS_DELETE: 'sessions:delete',
  SESSIONS_EXPORT_FILE: 'sessions:export-file',

  // Settings & Pi Config / Extensions / MCP
  SETTINGS_GET: 'settings:get',
  SETTINGS_UPDATE: 'settings:update',
  EXTENSIONS_LIST: 'extensions:list',
  EXTENSIONS_TOGGLE: 'extensions:toggle',
  EXTENSIONS_ADD_MCP: 'extensions:add-mcp',
  EXTENSIONS_ADD_PACKAGE: 'extensions:add-package',
  LOGS_GET: 'logs:get',
  LOGS_CLEAR: 'logs:clear',

  // Shell / External
  OPEN_EXTERNAL: 'shell:open-external',

  // Main -> Renderer push events
  EVENT_RPC_STREAM: 'event:rpc-stream',
  EVENT_EXTENSION_UI_REQUEST: 'event:extension-ui-request',
  EVENT_AGENT_STATUS: 'event:agent-status',
  EVENT_FS_CHANGED: 'event:fs-changed',
  EVENT_DIFF_UPDATED: 'event:diff-updated',
  EVENT_GIT_STATUS: 'event:git-status',
  EVENT_LOG_APPENDED: 'event:log-appended',
  EVENT_WORKSPACE_CHANGED: 'event:workspace-changed'
} as const;

export interface PiDesktopApi {
  // Bootstrap & workspace
  bootstrap: () => Promise<WorkspaceBootstrapData>;
  selectWorkspace: () => Promise<WorkspaceBootstrapData | null>;
  setWorkspace: (dirPath: string) => Promise<WorkspaceBootstrapData>;
  restartAgent: () => Promise<WorkspaceBootstrapData>;
  getAgentStatus: () => Promise<AgentProcessInfo>;

  // RPC
  sendRpcCommand: <T = unknown>(command: RpcCommand) => Promise<T>;
  respondExtensionUI: (response: RpcExtensionUIResponse) => Promise<void>;

  // Files
  getFileTree: (dirPath?: string) => Promise<FileNode[]>;
  listWorkspaceFiles: () => Promise<string[]>;
  readFile: (relativePath: string) => Promise<{ content: string; lineEnding: '\r\n' | '\n'; absolutePath: string }>;
  applyCodeToFile: (relativePath: string, content: string) => Promise<{ ok: boolean; path: string }>;

  // Diff & Git
  getDiffs: () => Promise<DiffFile[]>;
  acceptDiffFile: (relativePath: string) => Promise<DiffFile[]>;
  revertDiffFile: (relativePath: string) => Promise<DiffFile[]>;
  acceptDiffHunk: (relativePath: string, hunkIndex: number) => Promise<DiffFile[]>;
  revertDiffHunk: (relativePath: string, hunkIndex: number) => Promise<DiffFile[]>;
  getGitStatus: () => Promise<GitStatusInfo>;

  // Sessions
  listSessions: () => Promise<SessionSummary[]>;
  deleteSession: (sessionPath: string) => Promise<void>;
  saveExportFile: (defaultFileName: string, content: string, format: 'md' | 'json' | 'html') => Promise<string | null>;

  // Settings & Extensions
  getSettings: () => Promise<AppSettings>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>;
  listExtensions: () => Promise<ExtensionItem[]>;
  toggleExtension: (item: ExtensionItem, enabled: boolean) => Promise<ExtensionItem[]>;
  addMcpServer: (input: {
    name: string;
    scope: 'global' | 'project';
    transport: 'stdio' | 'http';
    command?: string;
    args?: string[];
    url?: string;
  }) => Promise<ExtensionItem[]>;
  addExtensionPath: (input: { pathOrSpec: string; scope: 'global' | 'project' }) => Promise<ExtensionItem[]>;
  getLogs: () => Promise<DiagnosticLogEntry[]>;
  clearLogs: () => Promise<void>;

  // External
  openExternal: (url: string) => Promise<void>;

  // Subscriptions (return unsubscribe fn)
  onRpcStream: (listener: (event: PiStreamEvent) => void) => () => void;
  onExtensionUIRequest: (listener: (req: RpcExtensionUIRequest) => void) => () => void;
  onAgentStatus: (listener: (info: AgentProcessInfo) => void) => () => void;
  onFsChanged: (listener: (payload: { event: string; path: string }) => void) => () => void;
  onDiffUpdated: (listener: (diffs: DiffFile[]) => void) => () => void;
  onGitStatus: (listener: (status: GitStatusInfo) => void) => () => void;
  onLogAppended: (listener: (entry: DiagnosticLogEntry) => void) => () => void;
  onWorkspaceChanged: (listener: (data: WorkspaceBootstrapData) => void) => () => void;
}
