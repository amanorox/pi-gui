import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { ExtensionItem } from '@shared/domain-types';

interface PiSettingsFile {
  extensions?: string[];
  packages?: Array<string | { source: string; [key: string]: unknown }>;
  disabledExtensions?: string[];
  [key: string]: unknown;
}

interface PiMcpConfigFile {
  mcpServers?: Record<
    string,
    {
      command?: string;
      args?: string[];
      url?: string;
      disabled?: boolean;
      [key: string]: unknown;
    }
  >;
  [key: string]: unknown;
}

async function readJsonSafe<T>(filePath: string): Promise<T | null> {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

async function writeJsonSafe(filePath: string, data: unknown): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf8');
}

export class PiConfigService {
  private getGlobalDir(): string {
    return path.join(os.homedir(), '.pi', 'agent');
  }

  private getProjectDir(workspaceRoot: string): string {
    return path.join(workspaceRoot, '.pi');
  }

  async listExtensions(workspaceRoot: string): Promise<ExtensionItem[]> {
    const items: ExtensionItem[] = [];
    const scopes: Array<{ scope: 'global' | 'project'; dir: string }> = [
      { scope: 'global', dir: this.getGlobalDir() },
      { scope: 'project', dir: this.getProjectDir(workspaceRoot) }
    ];

    for (const { scope, dir } of scopes) {
      // 1. settings.json (extensions & packages)
      const settingsPath = path.join(dir, 'settings.json');
      const settings = await readJsonSafe<PiSettingsFile>(settingsPath);
      const disabledSet = new Set(settings?.disabledExtensions ?? []);

      if (Array.isArray(settings?.extensions)) {
        for (const ext of settings.extensions) {
          if (typeof ext !== 'string') continue;
          const enabled = !disabledSet.has(ext);
          items.push({
            id: `${scope}:ext:${ext}`,
            name: path.basename(ext),
            kind: 'extension',
            scope,
            enabled,
            source: ext,
            status: enabled ? 'configured' : 'disabled'
          });
        }
      }

      if (Array.isArray(settings?.packages)) {
        for (const pkg of settings.packages) {
          const source = typeof pkg === 'string' ? pkg : pkg?.source;
          if (!source) continue;
          const enabled = !disabledSet.has(source);
          items.push({
            id: `${scope}:pkg:${source}`,
            name: source,
            kind: 'package',
            scope,
            enabled,
            source,
            status: enabled ? 'configured' : 'disabled'
          });
        }
      }

      // 2. mcp.json
      const mcpPath = path.join(dir, 'mcp.json');
      const mcp = await readJsonSafe<PiMcpConfigFile>(mcpPath);
      if (mcp?.mcpServers && typeof mcp.mcpServers === 'object') {
        for (const [name, cfg] of Object.entries(mcp.mcpServers)) {
          const enabled = cfg?.disabled !== true;
          items.push({
            id: `${scope}:mcp:${name}`,
            name,
            kind: 'mcp',
            scope,
            enabled,
            command: cfg?.command,
            args: cfg?.args,
            url: cfg?.url,
            status: enabled ? 'connected' : 'disabled'
          });
        }
      }
    }

    return items;
  }

  async toggleExtension(
    workspaceRoot: string,
    item: ExtensionItem,
    enabled: boolean
  ): Promise<ExtensionItem[]> {
    const dir = item.scope === 'global' ? this.getGlobalDir() : this.getProjectDir(workspaceRoot);

    if (item.kind === 'mcp') {
      const mcpPath = path.join(dir, 'mcp.json');
      const mcp = (await readJsonSafe<PiMcpConfigFile>(mcpPath)) ?? { mcpServers: {} };
      if (!mcp.mcpServers) mcp.mcpServers = {};
      if (mcp.mcpServers[item.name]) {
        mcp.mcpServers[item.name].disabled = !enabled;
        await writeJsonSafe(mcpPath, mcp);
      }
    } else if (item.source) {
      const settingsPath = path.join(dir, 'settings.json');
      const settings = (await readJsonSafe<PiSettingsFile>(settingsPath)) ?? {};
      const disabled = new Set(settings.disabledExtensions ?? []);
      if (enabled) {
        disabled.delete(item.source);
      } else {
        disabled.add(item.source);
      }
      settings.disabledExtensions = Array.from(disabled);
      await writeJsonSafe(settingsPath, settings);
    }

    return this.listExtensions(workspaceRoot);
  }

  async addMcpServer(
    workspaceRoot: string,
    input: {
      name: string;
      scope: 'global' | 'project';
      transport: 'stdio' | 'http';
      command?: string;
      args?: string[];
      url?: string;
    }
  ): Promise<ExtensionItem[]> {
    const dir = input.scope === 'global' ? this.getGlobalDir() : this.getProjectDir(workspaceRoot);
    const mcpPath = path.join(dir, 'mcp.json');
    const mcp = (await readJsonSafe<PiMcpConfigFile>(mcpPath)) ?? { mcpServers: {} };
    if (!mcp.mcpServers) mcp.mcpServers = {};

    mcp.mcpServers[input.name] =
      input.transport === 'http'
        ? { url: input.url ?? '' }
        : { command: input.command ?? '', args: input.args ?? [] };

    await writeJsonSafe(mcpPath, mcp);
    return this.listExtensions(workspaceRoot);
  }

  async addExtensionPath(
    workspaceRoot: string,
    input: { pathOrSpec: string; scope: 'global' | 'project' }
  ): Promise<ExtensionItem[]> {
    const dir = input.scope === 'global' ? this.getGlobalDir() : this.getProjectDir(workspaceRoot);
    const settingsPath = path.join(dir, 'settings.json');
    const settings = (await readJsonSafe<PiSettingsFile>(settingsPath)) ?? {};
    const list = Array.isArray(settings.extensions) ? [...settings.extensions] : [];
    if (!list.includes(input.pathOrSpec)) {
      list.push(input.pathOrSpec);
    }
    settings.extensions = list;
    await writeJsonSafe(settingsPath, settings);
    return this.listExtensions(workspaceRoot);
  }
}
