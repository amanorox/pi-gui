import fs from 'node:fs/promises';
import path from 'node:path';
import { structuredPatch } from 'diff';
import type { DiffFile, DiffFileStatus, DiffHunk } from '@shared/domain-types';
import { resolveWorkspacePath, toPosixRelativePath } from '../security';
import { detectLineEnding, normalizeLineEnding, type LineEnding } from './file-io-service';
import { GitService } from './git-service';

interface TrackedBaseline {
  existed: boolean;
  content: string;
  lineEnding: LineEnding;
}

const EXT_TO_LANG: Record<string, string> = {
  '.ts': 'typescript',
  '.tsx': 'typescript',
  '.js': 'javascript',
  '.jsx': 'javascript',
  '.mjs': 'javascript',
  '.cjs': 'javascript',
  '.json': 'json',
  '.md': 'markdown',
  '.css': 'css',
  '.scss': 'scss',
  '.html': 'html',
  '.xml': 'xml',
  '.yml': 'yaml',
  '.yaml': 'yaml',
  '.py': 'python',
  '.rs': 'rust',
  '.go': 'go',
  '.java': 'java',
  '.c': 'c',
  '.cpp': 'cpp',
  '.h': 'cpp',
  '.cs': 'csharp',
  '.sh': 'shell',
  '.ps1': 'powershell',
  '.sql': 'sql'
};

export function inferLanguage(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  return EXT_TO_LANG[ext] ?? 'plaintext';
}

export function buildDiffHunks(
  relativePath: string,
  original: string,
  modified: string
): { hunks: DiffHunk[]; additions: number; deletions: number } {
  const origLf = original.replace(/\r\n/g, '\n');
  const modLf = modified.replace(/\r\n/g, '\n');
  const patch = structuredPatch(relativePath, relativePath, origLf, modLf, 'original', 'modified', {
    context: 3
  });

  let additions = 0;
  let deletions = 0;
  const hunks: DiffHunk[] = patch.hunks.map((h, index) => {
    for (const line of h.lines) {
      if (line.startsWith('+')) additions++;
      else if (line.startsWith('-')) deletions++;
    }
    return {
      id: `${relativePath}#hunk-${index}`,
      index,
      oldStart: h.oldStart,
      oldLines: h.oldLines,
      newStart: h.newStart,
      newLines: h.newLines,
      header: `@@ -${h.oldStart},${h.oldLines} +${h.newStart},${h.newLines} @@`,
      lines: h.lines
    };
  });

  return { hunks, additions, deletions };
}

/**
 * Revert a single hunk by index from modifiedContent back toward originalContent.
 */
export function revertSingleHunk(
  relativePath: string,
  originalContent: string,
  modifiedContent: string,
  hunkIndex: number
): string {
  const origLf = originalContent.replace(/\r\n/g, '\n');
  const modLf = modifiedContent.replace(/\r\n/g, '\n');
  const patch = structuredPatch(relativePath, relativePath, origLf, modLf, 'original', 'modified', {
    context: 3
  });

  const targetHunk = patch.hunks[hunkIndex];
  if (!targetHunk) {
    return modifiedContent;
  }

  const modLines = modLf.split('\n');
  const startIdx = Math.max(0, targetHunk.newStart - 1);
  const replacement: string[] = [];
  let consumedNew = 0;

  for (const line of targetHunk.lines) {
    if (line.startsWith(' ')) {
      replacement.push(line.slice(1));
      consumedNew++;
    } else if (line.startsWith('-')) {
      replacement.push(line.slice(1));
    } else if (line.startsWith('+')) {
      consumedNew++;
    }
  }

  modLines.splice(startIdx, consumedNew, ...replacement);
  return modLines.join('\n');
}

/**
 * Accept a single hunk by advancing the baseline content to include that hunk's change.
 */
export function acceptSingleHunk(
  relativePath: string,
  originalContent: string,
  modifiedContent: string,
  hunkIndex: number
): string {
  const origLf = originalContent.replace(/\r\n/g, '\n');
  const modLf = modifiedContent.replace(/\r\n/g, '\n');
  const patch = structuredPatch(relativePath, relativePath, origLf, modLf, 'original', 'modified', {
    context: 3
  });

  const targetHunk = patch.hunks[hunkIndex];
  if (!targetHunk) {
    return originalContent;
  }

  const origLines = origLf.split('\n');
  const startIdx = Math.max(0, targetHunk.oldStart - 1);
  const replacement: string[] = [];
  let consumedOld = 0;

  for (const line of targetHunk.lines) {
    if (line.startsWith(' ')) {
      replacement.push(line.slice(1));
      consumedOld++;
    } else if (line.startsWith('+')) {
      replacement.push(line.slice(1));
    } else if (line.startsWith('-')) {
      consumedOld++;
    }
  }

  origLines.splice(startIdx, consumedOld, ...replacement);
  return origLines.join('\n');
}

export class DiffService {
  private workspaceRoot = '';
  private baselines = new Map<string, TrackedBaseline>();
  private readonly gitService = new GitService();

  setWorkspace(rootDir: string): void {
    this.workspaceRoot = path.resolve(rootDir);
    this.baselines.clear();
  }

  /**
   * Capture a file's pre-modification snapshot before write/edit tool execution.
   */
  async captureBeforeTool(targetPath: string): Promise<void> {
    if (!this.workspaceRoot || !targetPath) return;
    try {
      const absPath = await resolveWorkspacePath(this.workspaceRoot, targetPath, {
        allowNonExistent: true
      });
      const relPosix = toPosixRelativePath(this.workspaceRoot, absPath);
      if (this.baselines.has(relPosix)) return;

      try {
        const content = await fs.readFile(absPath, 'utf8');
        this.baselines.set(relPosix, {
          existed: true,
          content,
          lineEnding: detectLineEnding(content)
        });
      } catch {
        this.baselines.set(relPosix, {
          existed: false,
          content: '',
          lineEnding: process.platform === 'win32' ? '\r\n' : '\n'
        });
      }
    } catch {
      // Outside workspace or unreadable — skip tracking
    }
  }

  async computeDiffs(): Promise<DiffFile[]> {
    if (!this.workspaceRoot) return [];

    // Also include Git-modified files if not already tracked in baselines
    const gitStatus = await this.gitService.getStatus(this.workspaceRoot);
    if (gitStatus.isGitRepo) {
      for (const rel of gitStatus.changedFiles) {
        const posixRel = rel.replace(/\\/g, '/');
        if (!this.baselines.has(posixRel)) {
          const headContent = await this.gitService.getHeadFileContent(this.workspaceRoot, posixRel);
          if (headContent !== null) {
            this.baselines.set(posixRel, {
              existed: true,
              content: headContent,
              lineEnding: detectLineEnding(headContent)
            });
          } else {
            this.baselines.set(posixRel, {
              existed: false,
              content: '',
              lineEnding: process.platform === 'win32' ? '\r\n' : '\n'
            });
          }
        }
      }
    }

    const diffs: DiffFile[] = [];
    for (const [relPosix, baseline] of this.baselines.entries()) {
      const absPath = path.resolve(this.workspaceRoot, relPosix);
      let existsNow = true;
      let currentContent = '';
      try {
        currentContent = await fs.readFile(absPath, 'utf8');
      } catch {
        existsNow = false;
      }

      if (!baseline.existed && !existsNow) continue;
      if (baseline.existed && existsNow && baseline.content === currentContent) continue;

      let status: DiffFileStatus = 'modified';
      if (!baseline.existed && existsNow) status = 'added';
      else if (baseline.existed && !existsNow) status = 'deleted';

      const { hunks, additions, deletions } = buildDiffHunks(
        relPosix,
        baseline.content,
        currentContent
      );

      diffs.push({
        path: absPath,
        relativePath: relPosix,
        status,
        originalContent: baseline.content,
        modifiedContent: currentContent,
        language: inferLanguage(absPath),
        additions,
        deletions,
        hunks,
        lineEnding: existsNow ? detectLineEnding(currentContent) : baseline.lineEnding
      });
    }

    diffs.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
    return diffs;
  }

  async acceptFile(relativePath: string): Promise<DiffFile[]> {
    const absPath = await resolveWorkspacePath(this.workspaceRoot, relativePath, {
      allowNonExistent: true
    });
    const relPosix = toPosixRelativePath(this.workspaceRoot, absPath);
    try {
      const current = await fs.readFile(absPath, 'utf8');
      this.baselines.set(relPosix, {
        existed: true,
        content: current,
        lineEnding: detectLineEnding(current)
      });
    } catch {
      this.baselines.delete(relPosix);
    }
    return this.computeDiffs();
  }

  async revertFile(relativePath: string): Promise<DiffFile[]> {
    const absPath = await resolveWorkspacePath(this.workspaceRoot, relativePath, {
      allowNonExistent: true
    });
    const relPosix = toPosixRelativePath(this.workspaceRoot, absPath);
    const baseline = this.baselines.get(relPosix);
    if (!baseline) return this.computeDiffs();

    if (!baseline.existed) {
      await fs.rm(absPath, { force: true });
    } else {
      await fs.mkdir(path.dirname(absPath), { recursive: true });
      await fs.writeFile(
        absPath,
        normalizeLineEnding(baseline.content, baseline.lineEnding),
        'utf8'
      );
    }
    return this.computeDiffs();
  }

  async acceptHunk(relativePath: string, hunkIndex: number): Promise<DiffFile[]> {
    const absPath = await resolveWorkspacePath(this.workspaceRoot, relativePath);
    const relPosix = toPosixRelativePath(this.workspaceRoot, absPath);
    const baseline = this.baselines.get(relPosix);
    if (!baseline) return this.computeDiffs();

    const current = await fs.readFile(absPath, 'utf8');
    const updatedBaseline = acceptSingleHunk(relPosix, baseline.content, current, hunkIndex);
    this.baselines.set(relPosix, {
      existed: true,
      content: normalizeLineEnding(updatedBaseline, baseline.lineEnding),
      lineEnding: baseline.lineEnding
    });
    return this.computeDiffs();
  }

  async revertHunk(relativePath: string, hunkIndex: number): Promise<DiffFile[]> {
    const absPath = await resolveWorkspacePath(this.workspaceRoot, relativePath);
    const relPosix = toPosixRelativePath(this.workspaceRoot, absPath);
    const baseline = this.baselines.get(relPosix);
    if (!baseline) return this.computeDiffs();

    const current = await fs.readFile(absPath, 'utf8');
    const lineEnding = detectLineEnding(current);
    const reverted = revertSingleHunk(relPosix, baseline.content, current, hunkIndex);
    await fs.writeFile(absPath, normalizeLineEnding(reverted, lineEnding), 'utf8');
    return this.computeDiffs();
  }
}
