import { EventEmitter } from 'node:events';
import { execFile } from 'node:child_process';
import { watch as fsWatch, type FSWatcher as NodeFSWatcher } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import chokidar, { type FSWatcher as ChokidarFSWatcher } from 'chokidar';
import ignore, { type Ignore } from 'ignore';
import type { FileNode } from '@shared/domain-types';
import { toPosixRelativePath } from '../security';

const execFileAsync = promisify(execFile);

const ALWAYS_SKIP_DIRS = new Set(['.git']);
const HEAVY_IGNORED_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'out',
  '.vite',
  '.next',
  '.nuxt',
  'build',
  'target',
  '.venv',
  'venv',
  '__pycache__',
  '.cache',
  'vendor',
  'coverage'
]);

const WALK_CONCURRENCY = 16;

export function hasIgnoredPathSegment(relPosix: string): boolean {
  if (!relPosix) return false;
  const parts = relPosix.split('/');
  for (const part of parts) {
    if (HEAVY_IGNORED_DIRS.has(part)) return true;
  }
  return false;
}

export class FileTreeService extends EventEmitter {
  private workspaceRoot = '';
  private workspaceVersion = 0;
  private nativeWatcher: NodeFSWatcher | null = null;
  private chokidarWatcher: ChokidarFSWatcher | null = null;
  private ig: Ignore = ignore();
  private debounceTimer: NodeJS.Timeout | null = null;
  private fileListCache: { version: number; maxFiles: number; files: string[] } | null = null;
  private fileListInFlight: { version: number; maxFiles: number; promise: Promise<string[]> } | null = null;

  async setWorkspace(rootDir: string): Promise<void> {
    const version = ++this.workspaceVersion;
    this.invalidateFileListCache();
    this.detachWatchersAsync();

    this.workspaceRoot = path.resolve(rootDir);
    await this.loadGitignore();
    if (this.workspaceVersion !== version) return;

    this.startWatcher(this.workspaceRoot, version);
  }

  private invalidateFileListCache(): void {
    this.fileListCache = null;
    this.fileListInFlight = null;
  }

  private detachWatchersAsync(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (this.nativeWatcher) {
      try {
        this.nativeWatcher.close();
      } catch {
        // ignore
      }
      this.nativeWatcher = null;
    }
    if (this.chokidarWatcher) {
      const oldWatcher = this.chokidarWatcher;
      this.chokidarWatcher = null;
      void oldWatcher.close().catch(() => {});
    }
  }

  private shouldIgnoreRelativePath(relPosix: string, isDir: boolean): boolean {
    if (!relPosix) return false;
    if (hasIgnoredPathSegment(relPosix)) return true;
    return this.isIgnoredPath(relPosix, isDir);
  }

  private emitDebounced(version: number, event: string, changedPath: string): void {
    if (this.workspaceVersion !== version) return;
    const relPosix = toPosixRelativePath(this.workspaceRoot, changedPath);
    if (!relPosix || relPosix.startsWith('..')) return;
    if (relPosix !== '.gitignore' && this.shouldIgnoreRelativePath(relPosix, false)) {
      return;
    }

    if (relPosix === '.gitignore') {
      void this.loadGitignore();
    }
    this.invalidateFileListCache();

    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      if (this.workspaceVersion !== version) return;
      this.emit('changed', {
        event,
        path: relPosix
      });
    }, 250);
  }

  private startWatcher(rootDir: string, version: number): void {
    // Prefer OS-native recursive fs.watch (ReadDirectoryChangesW on Windows, FSEvents on macOS):
    // O(1) startup/shutdown with zero initial directory traversal.
    try {
      const watcher = fsWatch(rootDir, { recursive: true, persistent: true }, (eventType, filename) => {
        if (this.workspaceVersion !== version || !filename) return;
        const absPath = path.join(rootDir, filename);
        this.emitDebounced(version, eventType === 'rename' ? 'change' : eventType, absPath);
      });
      watcher.on('error', () => {
        // Ignore transient watcher errors (e.g., deleted root or permission issues)
      });
      this.nativeWatcher = watcher;
      return;
    } catch {
      // Fallback to chokidar when recursive fs.watch is unavailable
    }

    const watcher = chokidar.watch(rootDir, {
      ignored: (targetPath: string, stats) => {
        const relPosix = toPosixRelativePath(rootDir, targetPath);
        if (!relPosix) return false;
        if (relPosix.startsWith('..')) return true;
        return this.shouldIgnoreRelativePath(relPosix, Boolean(stats?.isDirectory()));
      },
      ignoreInitial: true,
      persistent: true,
      depth: 8
    });

    watcher
      .on('add', (p) => this.emitDebounced(version, 'add', p))
      .on('unlink', (p) => this.emitDebounced(version, 'unlink', p))
      .on('addDir', (p) => this.emitDebounced(version, 'addDir', p))
      .on('unlinkDir', (p) => this.emitDebounced(version, 'unlinkDir', p))
      .on('change', (p) => this.emitDebounced(version, 'change', p))
      .on('error', () => {
        // ignore transient watcher errors
      });

    this.chokidarWatcher = watcher;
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

  private async listFilesWithGit(rootDir: string, maxFiles: number, version: number): Promise<string[] | null> {
    try {
      const { stdout } = await execFileAsync(
        'git',
        ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
        {
          cwd: rootDir,
          timeout: 5000,
          maxBuffer: 16 * 1024 * 1024,
          windowsHide: true
        }
      );
      if (this.workspaceVersion !== version) return [];

      const results: string[] = [];
      let start = 0;
      while (start < stdout.length && results.length < maxFiles) {
        const end = stdout.indexOf('\0', start);
        const entry = end === -1 ? stdout.slice(start) : stdout.slice(start, end);
        if (entry) {
          results.push(entry);
        }
        if (end === -1) break;
        start = end + 1;
      }
      return results;
    } catch {
      return null;
    }
  }

  private async walkWorkspaceFiles(rootDir: string, maxFiles: number, version: number): Promise<string[]> {
    const results: string[] = [];
    const queue: Array<{ dir: string; depth: number }> = [{ dir: rootDir, depth: 0 }];

    while (queue.length > 0 && results.length < maxFiles) {
      if (this.workspaceVersion !== version) return [];
      const batch = queue.splice(0, WALK_CONCURRENCY);

      const batchResults = await Promise.all(
        batch.map(async ({ dir, depth }) => {
          if (depth > 10 || this.workspaceVersion !== version) return null;
          try {
            const entries = await fs.readdir(dir, { withFileTypes: true });
            return { dir, depth, entries };
          } catch {
            return null;
          }
        })
      );

      for (const item of batchResults) {
        if (!item) continue;
        if (this.workspaceVersion !== version) return [];

        for (const entry of item.entries) {
          if (results.length >= maxFiles) break;
          if (HEAVY_IGNORED_DIRS.has(entry.name)) continue;

          const abs = path.join(item.dir, entry.name);
          const relPosix = toPosixRelativePath(rootDir, abs);
          const isDir = entry.isDirectory();
          if (this.isIgnoredPath(relPosix, isDir)) continue;

          if (isDir) {
            if (item.depth < 10) {
              queue.push({ dir: abs, depth: item.depth + 1 });
            }
          } else {
            results.push(relPosix);
          }
        }
      }
    }

    return results;
  }

  async listAllFiles(maxFiles = 5000): Promise<string[]> {
    if (!this.workspaceRoot) return [];
    const version = this.workspaceVersion;
    const rootDir = this.workspaceRoot;

    if (
      this.fileListCache &&
      this.fileListCache.version === version &&
      this.fileListCache.maxFiles >= maxFiles
    ) {
      return this.fileListCache.files.slice(0, maxFiles);
    }

    if (
      this.fileListInFlight &&
      this.fileListInFlight.version === version &&
      this.fileListInFlight.maxFiles === maxFiles
    ) {
      return this.fileListInFlight.promise;
    }

    const promise = (async () => {
      const gitFiles = await this.listFilesWithGit(rootDir, maxFiles, version);
      const files =
        gitFiles !== null
          ? gitFiles
          : await this.walkWorkspaceFiles(rootDir, maxFiles, version);

      if (this.workspaceVersion === version) {
        this.fileListCache = { version, maxFiles, files };
      }
      return files;
    })().finally(() => {
      if (this.fileListInFlight?.promise === promise) {
        this.fileListInFlight = null;
      }
    });

    this.fileListInFlight = { version, maxFiles, promise };
    return promise;
  }

  async dispose(): Promise<void> {
    this.workspaceVersion++;
    this.invalidateFileListCache();
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (this.nativeWatcher) {
      try {
        this.nativeWatcher.close();
      } catch {
        // ignore
      }
      this.nativeWatcher = null;
    }
    if (this.chokidarWatcher) {
      const watcher = this.chokidarWatcher;
      this.chokidarWatcher = null;
      await watcher.close();
    }
  }
}
