import type {
  AgentMessage,
  Model,
  RpcExtensionUIRequest,
  RpcSessionState,
  RpcSlashCommand,
  SessionStats,
  ThinkingLevel
} from './rpc-types';

export type AgentProcessStatus =
  | 'disconnected'
  | 'starting'
  | 'connected'
  | 'streaming'
  | 'compacting'
  | 'crashed'
  | 'stopping';

export interface AgentProcessInfo {
  status: AgentProcessStatus;
  pid?: number;
  cwd: string;
  error?: string;
  exitCode?: number | null;
  signal?: string | null;
}

export interface FileNode {
  name: string;
  path: string; // absolute OS path
  relativePath: string; // POSIX relative path from workspace root
  isDirectory: boolean;
  isIgnored: boolean;
  children?: FileNode[];
}

export interface SessionSummary {
  id: string;
  path: string;
  cwd: string;
  name?: string;
  firstMessage?: string;
  messageCount: number;
  created: string;
  modified: string;
  isActive?: boolean;
}

export type ToolCallStatus = 'running' | 'success' | 'error';

export interface ToolCallItem {
  toolCallId: string;
  toolName: string;
  args: Record<string, unknown>;
  status: ToolCallStatus;
  startedAt: number;
  endedAt?: number;
  durationMs?: number;
  partialResult?: unknown;
  result?: unknown;
  isError?: boolean;
}

export type DiffFileStatus = 'modified' | 'added' | 'deleted';

export interface DiffHunk {
  id: string;
  index: number;
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  header: string;
  lines: string[];
}

export interface DiffFile {
  path: string; // absolute OS path
  relativePath: string; // POSIX relative path
  status: DiffFileStatus;
  originalContent: string;
  modifiedContent: string;
  language: string;
  additions: number;
  deletions: number;
  hunks: DiffHunk[];
  lineEnding: '\r\n' | '\n';
}

export interface GitStatusInfo {
  isGitRepo: boolean;
  branch: string | null;
  changedFiles: string[];
}

export interface ExtensionItem {
  id: string;
  name: string;
  kind: 'extension' | 'package' | 'mcp';
  scope: 'global' | 'project';
  enabled: boolean;
  source?: string;
  command?: string;
  args?: string[];
  url?: string;
  status: 'connected' | 'configured' | 'disabled' | 'error';
  error?: string;
}

export interface DiagnosticLogEntry {
  id: string;
  timestamp: number;
  source: 'stderr' | 'extension_error' | 'rpc' | 'system';
  level: 'info' | 'warn' | 'error';
  message: string;
  detail?: string;
}

export type ShellPreference = 'auto' | 'powershell' | 'pwsh' | 'cmd' | 'git-bash' | 'custom';

export type AppTheme = 'dark' | 'light';

export interface AppSettings {
  theme: AppTheme;
  workspacePath: string;
  recentProjects: string[];
  piCliPath: string; // empty = auto-detect
  shellPreference: ShellPreference;
  customShellPath: string;
  hitlAlwaysApproveTools: boolean; // true = confirm bash/write/edit
  hitlGuardDangerous: boolean; // true = always guard dangerous commands & out-of-workspace writes
  autoCompaction: boolean;
  autoRetry: boolean;
  autoRestartOnCrash: boolean;
  showIgnoredFiles: boolean;
  hideIgnoredFiles: boolean;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  theme: 'dark',
  workspacePath: '',
  recentProjects: [],
  piCliPath: '',
  shellPreference: 'auto',
  customShellPath: '',
  hitlAlwaysApproveTools: false,
  hitlGuardDangerous: true,
  autoCompaction: true,
  autoRetry: true,
  autoRestartOnCrash: false,
  showIgnoredFiles: true,
  hideIgnoredFiles: false
};

export interface WorkspaceBootstrapData {
  processInfo: AgentProcessInfo;
  settings: AppSettings;
  state?: RpcSessionState;
  models?: Model<any>[];
  thinkingLevels?: ThinkingLevel[];
  commands?: RpcSlashCommand[];
  messages?: AgentMessage[];
  stats?: SessionStats;
  gitStatus?: GitStatusInfo;
}

export interface PendingExtensionDialog {
  request: Extract<RpcExtensionUIRequest, { method: 'select' | 'confirm' | 'input' | 'editor' }>;
  receivedAt: number;
  expiresAt?: number;
}
