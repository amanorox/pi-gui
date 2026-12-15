import fs from 'node:fs/promises';
import path from 'node:path';
import type { SessionSummary } from '@shared/domain-types';

type PiCodingAgentModule = typeof import('@earendil-works/pi-coding-agent');

let cachedPiModule: PiCodingAgentModule | null = null;

async function loadPiCodingAgent(): Promise<PiCodingAgentModule> {
  if (cachedPiModule) return cachedPiModule;
  // Use native ESM dynamic import because @earendil-works/pi-coding-agent is ESM-only
  const dynamicImport = new Function('specifier', 'return import(specifier)') as (
    specifier: string
  ) => Promise<PiCodingAgentModule>;
  cachedPiModule = await dynamicImport('@earendil-works/pi-coding-agent');
  return cachedPiModule;
}

export class SessionService {
  async listSessions(cwd: string, activeSessionFile?: string): Promise<SessionSummary[]> {
    try {
      const { SessionManager } = await loadPiCodingAgent();
      const infos = await SessionManager.list(cwd);
      const activeNorm = activeSessionFile ? path.resolve(activeSessionFile).toLowerCase() : '';

      return infos
        .map((info) => ({
          id: info.id,
          path: info.path,
          cwd: info.cwd,
          name: info.name,
          firstMessage: info.firstMessage,
          messageCount: info.messageCount,
          created: info.created instanceof Date ? info.created.toISOString() : String(info.created),
          modified: info.modified instanceof Date ? info.modified.toISOString() : String(info.modified),
          isActive: activeNorm !== '' && path.resolve(info.path).toLowerCase() === activeNorm
        }))
        .sort((a, b) => new Date(b.modified).getTime() - new Date(a.modified).getTime());
    } catch {
      return [];
    }
  }

  async deleteSession(sessionPath: string): Promise<void> {
    if (!sessionPath.endsWith('.jsonl')) {
      throw new Error('Only .jsonl session files can be deleted');
    }
    await fs.unlink(sessionPath);
  }
}
