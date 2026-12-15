import { spawn } from 'node:child_process';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { PiRpcClient } from '../../src/main/rpc/rpc-client';
import { resolvePiLaunchCommand } from '../../src/main/rpc/agent-supervisor';
import type { RpcSessionState } from '../../src/shared/rpc-types';

describe('Real Pi --mode rpc integration (Windows)', () => {
  it('launches real Pi with gui-approval-guard extension, queries state/models/commands, and shuts down cleanly', async () => {
    const { command, baseArgs } = resolvePiLaunchCommand();
    const guardExt = path.resolve(process.cwd(), 'resources/extensions/gui-approval-guard.ts');

    const child = spawn(command, [...baseArgs, '--mode', 'rpc', '--no-session', '--extension', guardExt], {
      cwd: process.cwd(),
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true
    });

    expect(child.stdin).toBeTruthy();
    expect(child.stdout).toBeTruthy();

    const client = new PiRpcClient(child.stdin!, child.stdout!);

    try {
      const state = await client.sendCommand<RpcSessionState>({ type: 'get_state' }, 20_000);
      expect(typeof state.sessionId).toBe('string');
      expect(typeof state.isStreaming).toBe('boolean');

      const modelsRes = await client.sendCommand<{ models: unknown[] }>(
        { type: 'get_available_models' },
        15_000
      );
      expect(Array.isArray(modelsRes.models)).toBe(true);

      const levelsRes = await client.sendCommand<{ levels: string[] }>(
        { type: 'get_available_thinking_levels' },
        15_000
      );
      expect(Array.isArray(levelsRes.levels)).toBe(true);

      const cmdsRes = await client.sendCommand<{ commands: unknown[] }>(
        { type: 'get_commands' },
        15_000
      );
      expect(Array.isArray(cmdsRes.commands)).toBe(true);
    } finally {
      const exitPromise = new Promise<number | null>((resolve) => {
        if (child.exitCode !== null) resolve(child.exitCode);
        else child.once('exit', (code) => resolve(code));
      });
      child.stdin?.end();
      const code = await exitPromise;
      client.dispose();
      expect(code).toBe(0);
    }
  }, 35_000);
});
