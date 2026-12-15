import { spawn, execFileSync, type ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AgentProcessInfo,
  AppSettings,
  DiagnosticLogEntry,
  ShellPreference
} from '@shared/domain-types';
import type {
  PiStreamEvent,
  RpcCommand,
  RpcExtensionUIRequest,
  RpcExtensionUIResponse,
  RpcSessionState
} from '@shared/rpc-types';
import { PiRpcClient } from './rpc-client';

function findExistingFile(candidates: string[]): string | null {
  for (const c of candidates) {
    try {
      if (c && fs.existsSync(c) && fs.statSync(c).isFile()) {
        return c;
      }
    } catch {
      // ignore
    }
  }
  return null;
}

/**
 * Resolve the real Pi CLI entry point on Windows/POSIX.
 * Prefers the local node_modules bundle or global npm installation via node.exe
 * to avoid Windows `.ps1`/`.cmd` spawn issues and orphan processes.
 */
export function resolvePiLaunchCommand(customPath?: string): { command: string; baseArgs: string[] } {
  if (customPath && customPath.trim()) {
    const trimmed = customPath.trim();
    if (trimmed.endsWith('.js') || trimmed.endsWith('.mjs') || trimmed.endsWith('.cjs')) {
      return { command: process.execPath, baseArgs: [trimmed] };
    }
    return { command: trimmed, baseArgs: [] };
  }

  // 1. Local project node_modules/@earendil-works/pi-coding-agent
  const localCli = path.resolve(
    process.cwd(),
    'node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js'
  );
  if (fs.existsSync(localCli)) {
    return { command: 'node', baseArgs: [localCli] };
  }

  // 2. Global npm root on Windows / POSIX
  try {
    const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const globalRoot = execFileSync(npmCmd, ['root', '-g'], {
      encoding: 'utf8',
      timeout: 5000,
      windowsHide: true
    }).trim();
    const globalCli = path.join(globalRoot, '@earendil-works', 'pi-coding-agent', 'dist', 'bundle', 'cli.js');
    if (fs.existsSync(globalCli)) {
      return { command: 'node', baseArgs: [globalCli] };
    }
  } catch {
    // ignore
  }

  // 3. Fallback common Windows AppData path
  if (process.platform === 'win32' && process.env.APPDATA) {
    const appDataCli = path.join(
      process.env.APPDATA,
      'npm',
      'node_modules',
      '@earendil-works',
      'pi-coding-agent',
      'dist',
      'bundle',
      'cli.js'
    );
    if (fs.existsSync(appDataCli)) {
      return { command: 'node', baseArgs: [appDataCli] };
    }
  }

  // 4. Direct PATH fallback
  return { command: process.platform === 'win32' ? 'pi.cmd' : 'pi', baseArgs: [] };
}

export function resolveShellEnv(
  preference: ShellPreference,
  customShellPath: string
): Record<string, string> {
  const env: Record<string, string> = {};
  if (preference === 'custom' && customShellPath.trim()) {
    env.PI_SHELL = customShellPath.trim();
    env.SHELL = customShellPath.trim();
    return env;
  }

  if (process.platform === 'win32') {
    if (preference === 'pwsh') {
      const pwsh = findExistingFile([
        'C:\\Program Files\\PowerShell\\7\\pwsh.exe',
        'C:\\Program Files (x86)\\PowerShell\\7\\pwsh.exe'
      ]);
      if (pwsh) env.PI_SHELL = pwsh;
    } else if (preference === 'powershell') {
      env.PI_SHELL = 'powershell.exe';
    } else if (preference === 'cmd') {
      env.PI_SHELL = process.env.COMSPEC || 'cmd.exe';
    } else if (preference === 'git-bash') {
      const gitBash = findExistingFile([
        'C:\\Program Files\\Git\\bin\\bash.exe',
        'C:\\Program Files\\Git\\usr\\bin\\bash.exe',
        'C:\\Program Files (x86)\\Git\\bin\\bash.exe'
      ]);
      if (gitBash) {
        env.PI_SHELL = gitBash;
        env.SHELL = gitBash;
      }
    }
  }
  return env;
}

export function resolveGuardExtensionPath(): string | null {
  const candidates = [
    path.resolve(process.cwd(), 'resources/extensions/gui-approval-guard.ts'),
    path.resolve(process.resourcesPath ?? '', 'extensions/gui-approval-guard.ts')
  ];
  return findExistingFile(candidates);
}

export class AgentSupervisor extends EventEmitter {
  private child: ChildProcess | null = null;
  private rpcClient: PiRpcClient | null = null;
  private statusInfo: AgentProcessInfo = {
    status: 'disconnected',
    cwd: process.cwd()
  };
  private intentionalStop = false;
  private settings: AppSettings;
  private logs: DiagnosticLogEntry[] = [];
  private logSeq = 1;

  constructor(settings: AppSettings) {
    super();
    this.settings = settings;
    this.statusInfo.cwd = settings.workspacePath || process.cwd();
  }

  updateSettings(settings: AppSettings): void {
    this.settings = settings;
  }

  getStatus(): AgentProcessInfo {
    return { ...this.statusInfo };
  }

  getLogs(): DiagnosticLogEntry[] {
    return [...this.logs];
  }

  clearLogs(): void {
    this.logs = [];
  }

  private appendLog(
    source: DiagnosticLogEntry['source'],
    level: DiagnosticLogEntry['level'],
    message: string,
    detail?: string
  ): void {
    const entry: DiagnosticLogEntry = {
      id: `log-${this.logSeq++}`,
      timestamp: Date.now(),
      source,
      level,
      message,
      detail
    };
    this.logs.push(entry);
    if (this.logs.length > 2000) {
      this.logs.splice(0, this.logs.length - 2000);
    }
    this.emit('log', entry);
  }

  private setStatus(patch: Partial<AgentProcessInfo>): void {
    this.statusInfo = { ...this.statusInfo, ...patch };
    this.emit('status', this.getStatus());
  }

  async start(cwd: string): Promise<RpcSessionState> {
    await this.stop();
    this.intentionalStop = false;

    const targetCwd = path.resolve(cwd);
    this.setStatus({
      status: 'starting',
      cwd: targetCwd,
      error: undefined,
      exitCode: undefined,
      signal: undefined
    });

    const { command, baseArgs } = resolvePiLaunchCommand(this.settings.piCliPath);
    const args = [...baseArgs, '--mode', 'rpc'];

    const guardExt = resolveGuardExtensionPath();
    if (guardExt) {
      args.push('--extension', guardExt);
    }

    const shellEnv = resolveShellEnv(this.settings.shellPreference, this.settings.customShellPath);
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      ...shellEnv,
      PI_GUI_HITL_ALWAYS: this.settings.hitlAlwaysApproveTools ? '1' : '0',
      PI_GUI_HITL_DANGEROUS: this.settings.hitlGuardDangerous ? '1' : '0'
    };

    this.appendLog('system', 'info', `Starting Pi RPC: ${command} ${args.join(' ')}`, `cwd=${targetCwd}`);

    const child = spawn(command, args, {
      cwd: targetCwd,
      env,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true
    });

    this.child = child;
    this.setStatus({ pid: child.pid });

    if (!child.stdin || !child.stdout || !child.stderr) {
      throw new Error('Failed to open stdio pipes for Pi process');
    }

    const client = new PiRpcClient(child.stdin, child.stdout);
    this.rpcClient = client;

    client.on('event', (ev: PiStreamEvent) => {
      if (ev.type === 'agent_start') {
        this.setStatus({ status: 'streaming' });
      } else if (ev.type === 'compaction_start') {
        this.setStatus({ status: 'compacting' });
      } else if (ev.type === 'compaction_end') {
        if (this.statusInfo.status === 'compacting') {
          this.setStatus({ status: 'connected' });
        }
      } else if (ev.type === 'agent_settled') {
        this.setStatus({ status: 'connected' });
      } else if (ev.type === 'extension_error') {
        const extEv = ev as { extensionPath?: string; event?: string; error?: string };
        this.appendLog(
          'extension_error',
          'error',
          `Extension error (${extEv.event ?? 'unknown'}): ${extEv.error ?? 'Unknown error'}`,
          extEv.extensionPath
        );
      }
      this.emit('rpcEvent', ev);
    });

    client.on('extensionUIRequest', (req: RpcExtensionUIRequest) => {
      this.emit('extensionUIRequest', req);
    });

    client.on('protocolError', (msg: string, raw?: string) => {
      this.appendLog('rpc', 'warn', msg, raw);
    });

    let stderrBuffer = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => {
      stderrBuffer += chunk;
      const lines = stderrBuffer.split(/\r?\n/);
      stderrBuffer = lines.pop() ?? '';
      for (const line of lines) {
        if (line.trim()) {
          this.appendLog('stderr', 'info', line);
        }
      }
    });

    child.on('error', (err) => {
      this.appendLog('system', 'error', `Pi process spawn error: ${err.message}`);
      this.setStatus({ status: 'crashed', error: err.message });
    });

    child.on('exit', (code, signal) => {
      if (stderrBuffer.trim()) {
        this.appendLog('stderr', 'info', stderrBuffer.trim());
        stderrBuffer = '';
      }
      const wasIntentional = this.intentionalStop;
      this.rpcClient?.dispose(`Pi process exited (code=${code}, signal=${signal})`);
      this.rpcClient = null;
      this.child = null;

      if (wasIntentional) {
        this.appendLog('system', 'info', `Pi process stopped cleanly (code=${code})`);
        this.setStatus({ status: 'disconnected', pid: undefined, exitCode: code, signal });
      } else {
        const errMsg = `Pi process exited unexpectedly (code=${code}, signal=${signal})`;
        this.appendLog('system', 'error', errMsg);
        this.setStatus({
          status: 'crashed',
          pid: undefined,
          exitCode: code,
          signal,
          error: errMsg
        });
        if (this.settings.autoRestartOnCrash) {
          this.appendLog('system', 'warn', 'Auto-restarting Pi process in 2s...');
          setTimeout(() => {
            if (this.statusInfo.status === 'crashed') {
              void this.start(targetCwd).catch((e) => {
                this.appendLog('system', 'error', `Auto-restart failed: ${(e as Error).message}`);
              });
            }
          }, 2000);
        }
      }
    });

    // Wait for initial get_state synchronization
    try {
      const state = await client.sendCommand<RpcSessionState>({ type: 'get_state' }, 30_000);
      this.setStatus({
        status: state.isCompacting ? 'compacting' : state.isStreaming ? 'streaming' : 'connected'
      });
      return state;
    } catch (err) {
      this.appendLog('system', 'error', `Initial get_state failed: ${(err as Error).message}`);
      this.setStatus({ status: 'crashed', error: (err as Error).message });
      throw err;
    }
  }

  async sendCommand<T = unknown>(command: RpcCommand, timeoutMs?: number): Promise<T> {
    if (!this.rpcClient) {
      throw new Error('Pi RPC process is not running');
    }
    return this.rpcClient.sendCommand<T>(command, timeoutMs);
  }

  async sendExtensionUIResponse(response: RpcExtensionUIResponse): Promise<void> {
    if (!this.rpcClient) {
      throw new Error('Pi RPC process is not running');
    }
    await this.rpcClient.sendExtensionUIResponse(response);
  }

  async stop(gracefulTimeoutMs = 5000): Promise<void> {
    const child = this.child;
    if (!child) {
      this.setStatus({ status: 'disconnected', pid: undefined });
      return;
    }

    this.intentionalStop = true;
    this.setStatus({ status: 'stopping' });

    const exitPromise = new Promise<void>((resolve) => {
      if (child.exitCode !== null || child.killed) {
        resolve();
        return;
      }
      child.once('exit', () => resolve());
    });

    // Graceful shutdown: close stdin (EOF) so Pi runs dispose()
    try {
      child.stdin?.end();
    } catch {
      // ignore
    }

    const timer = setTimeout(() => {
      if (child.exitCode === null) {
        try {
          child.kill('SIGTERM');
        } catch {
          // ignore
        }
        setTimeout(() => {
          if (child.exitCode === null) {
            try {
              child.kill('SIGKILL');
            } catch {
              // ignore
            }
          }
        }, 1500);
      }
    }, gracefulTimeoutMs);

    await exitPromise;
    clearTimeout(timer);
    this.rpcClient?.dispose('Stopped');
    this.rpcClient = null;
    this.child = null;
    this.setStatus({ status: 'disconnected', pid: undefined });
  }
}
