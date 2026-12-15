import path from 'node:path';
import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';

const DANGEROUS_COMMAND_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'recursive forced delete (rm -rf)', regex: /\brm\s+-[a-zA-Z]*r[a-zA-Z]*f|\brm\s+-[a-zA-Z]*f[a-zA-Z]*r/i },
  { label: 'PowerShell recursive forced delete', regex: /\bRemove-Item\b.*(-Recurse|-Force)/i },
  { label: 'Windows rmdir /s /q', regex: /\b(rmdir|rd)\s+.*\/s/i },
  { label: 'git reset --hard', regex: /\bgit\s+reset\s+--hard\b/i },
  { label: 'git clean -fd', regex: /\bgit\s+clean\s+-[a-zA-Z]*f/i },
  { label: 'git push --force', regex: /\bgit\s+push\b.*(--force|-f\b)/i },
  { label: 'disk/partition write (dd/format/mkfs)', regex: /\b(dd\s+if=|format\s+[a-z]:|mkfs\b)/i },
  { label: 'pipe remote script to shell', regex: /\b(curl|wget|Invoke-WebRequest|iwr|irm)\b.*\|\s*(sh|bash|pwsh|powershell|iex)/i }
];

function isPathInsideWorkspace(workspaceRoot: string, targetPath: string): boolean {
  const resolvedRoot = path.resolve(workspaceRoot);
  const resolvedTarget = path.resolve(resolvedRoot, targetPath);
  const rel = path.relative(resolvedRoot, resolvedTarget);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function detectDangerousCommand(command: string): string | null {
  for (const item of DANGEROUS_COMMAND_PATTERNS) {
    if (item.regex.test(command)) {
      return item.label;
    }
  }
  return null;
}

export default function guiApprovalGuard(pi: ExtensionAPI): void {
  const alwaysApproveTools = process.env.PI_GUI_HITL_ALWAYS === '1';
  const guardDangerous = process.env.PI_GUI_HITL_DANGEROUS !== '0';

  pi.on('tool_call', async (event, ctx) => {
    const toolName = event.toolName;
    const input = (event.input ?? {}) as Record<string, unknown>;
    const workspaceRoot = ctx.cwd || process.cwd();

    let reason: string | null = null;
    let details = '';

    if (toolName === 'write' || toolName === 'edit') {
      const targetPath = typeof input.path === 'string' ? input.path : '';
      if (guardDangerous && targetPath && !isPathInsideWorkspace(workspaceRoot, targetPath)) {
        reason = `ワークスペース外へのファイル書き込み (${toolName})`;
        details = `対象パス: ${path.resolve(workspaceRoot, targetPath)}\nワークスペース: ${workspaceRoot}`;
      } else if (alwaysApproveTools) {
        reason = `ファイル変更の承認 (${toolName})`;
        details = `対象パス: ${targetPath || '(不明)'}`;
      }
    } else if (toolName === 'bash' || toolName === 'powershell') {
      const command = typeof input.command === 'string' ? input.command : '';
      const danger = guardDangerous ? detectDangerousCommand(command) : null;
      if (danger) {
        reason = `危険なコマンドの実行検知: ${danger}`;
        details = `コマンド:\n${command}`;
      } else if (alwaysApproveTools) {
        reason = `シェルコマンド実行の承認 (${toolName})`;
        details = `コマンド:\n${command}`;
      }
    }

    if (!reason) {
      return;
    }

    if (!ctx.hasUI) {
      return {
        block: true,
        reason: `GUI 承認 UI が利用できないためブロックしました: ${reason}`
      };
    }

    const approved = await ctx.ui.confirm(
      `[Approval Required] ${reason}`,
      `${details}\n\nこのツール実行を許可しますか？`,
      { timeout: 120_000 }
    );

    if (!approved) {
      return {
        block: true,
        reason: 'ユーザーにより拒否されました'
      };
    }
  });
}
