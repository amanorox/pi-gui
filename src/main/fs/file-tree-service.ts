import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import chokidar, { type FSWatcher } from 'chokidar';
import ignore, { type Ignore } from 'ignore';
import type { FileNode } from '@shared/domain-types';
import { toPosixRelativePath } from '../security';

const ALWAYS_SKIP_DIRS = new Set(['.git']);
const WATCH_IGNORED = [
  '**/node_modules/**',
  '**/.git/**',
  '**/dist/**',
  '**/out/**',
  '**/.vite/**'
];

export class FileTreeService extends EventEmitter {
  private workspaceRoot = '';
  private watcher: FSWatcher | null = null;
  private ig: Ignore = ignore();
  private debounceTimer: NodeJS.Timeout | null = null;

  async setWorkspace(rootDir: string): Promise<void> {
    await this.dispose();
    this.workspaceRoot = path.resolve(rootDir);
    await this.loadGitignore();

    this.watcher = chokidar.watch(this.workspaceRoot, {
      ignored: WATCH_IGNORED,
      ignoreInitial: true,
      persistent: true,
      depth: 8,
      awaitWriteFinish: {
        stabilityThreshold: 120,
        pollInterval: 50
      }
    });

    const emitDebounced = (event: string, changedPath: string) => {
      if (path.basename(changedPath) === '.gitignore') {
        void this.loadGitignore();
      }
      if (this.debounceTimer) clearTimeout(this.debounceTimer);
      this.debounceTimer = setTimeout(() => {
        this.emit('changed', {
          event,
          path: toPosixRelativePath(this.workspaceRoot, changedPath)
        });
      }, 150);
    };

    this.watcher
      .on('add', (p) => emitDebounced('add', p))
      .on('unlink', (p) => emitDebounced('unlink', p))
      .on('addDir', (p) => emitDebounced('addDir', p))
      .on('unlinkDir', (p) => emitDebounced('unlinkDir', p))
      .on('change', (p) => emitDebounced('change', p));
  }

  private async loadGitignore(): Promise<void> {
    this.ig = ignore();
    try {
      const content = await fs.readFile(path.join(this.workspaceRoot, '.gitignore'), 'utf8');
      this.ig.add(content);
    } catch {
      // No .gitignore
    }
  }

  private isIgnoredPath(relPosix: string, isDir: boolean): boolean {
    if (!relPosix) return false;
    try {
      const check = isDir ? `${relPosix}/` : relPosix;
      return this.ig.ignores(check);
    } catch {
      return false;
    }
  }

  async readDirectory(targetDir?: string): Promise<FileNode[]> {
    if (!this.workspaceRoot) return [];
    const dir = targetDir ? path.resolve(targetDir) : this.workspaceRoot;

    // Boundary check
    const rel = path.relative(this.workspaceRoot, dir);
    if (rel.startsWith('..') || path.isAbsolute(rel)) {
      throw new Error('Directory outside workspace');
    }

    const entries = await fs.readdir(dir, { withFileTypes: true });
    const nodes: FileNode[] = [];

    for (const entry of entries) {
      if (ALWAYS_SKIP_DIRS.has(entry.name)) continue;
      const absPath = path.join(dir, entry.name);
      const relPosix = toPosixRelativePath(this.workspaceRoot, absPath);
      const isDirectory = entry.isDirectory();
      const isIgnored = this.isIgnoredPath(relPosix, isDirectory);

      nodes.push({
        name: entry.name,
        path: absPath,
        relativePath: relPosix,
        isDirectory,
        isIgnored
      });
    }

    nodes.sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    });

    return nodes;
  }

  async listAllFiles(maxFiles = 5000): Promise<string[]> {
    if (!this.workspaceRoot) return [];
    const results: string[] = [];

    const walk = async (dir: string, depth: number): Promise<void> => {
      if (depth > 10 || results.length >= maxFiles) return;
      let entries;
      try {
        entries = await fs.readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }

      for (const entry of entries) {
        if (results.length >= maxFiles) return;
        if (ALWAYS_SKIP_DIRS.has(entry.name) || entry.name === 'node_modules') continue;
        const abs = path.join(dir, entry.name);
        const relPosix = toPosixRelativePath(this.workspaceRoot, abs);
        const isDir = entry.isDirectory();
        if (this.isIgnoredPath(relPosix, isDir)) continue;

        if (isDir) {
          await walk(abs, depth + 1);
        } else {
          results.push(relPosix);
        }
      }
    };

    await walk(this.workspaceRoot, 0);
    return results;
  }

  async dispose(): Promise<void> {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (this.watcher) {
      await this.watcher.close();
      this.watcher = null;
    }
  }
}
