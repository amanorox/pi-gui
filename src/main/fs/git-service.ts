import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { GitStatusInfo } from '@shared/domain-types';

const execFileAsync = promisify(execFile);

export function parseGitPorcelainStatus(stdout: string): GitStatusInfo {
  const lines = stdout.split(/\r?\n/);
  let branch: string | null = null;
  const changedFiles: string[] = [];

  for (const rawLine of lines) {
    if (!rawLine) continue;

    if (rawLine.startsWith('## ')) {
      const header = rawLine.slice(3).trim();
      if (header.startsWith('No commits yet on ')) {
        branch = header.slice('No commits yet on '.length).trim() || null;
      } else if (header.startsWith('Initial commit on ')) {
        branch = header.slice('Initial commit on '.length).trim() || null;
      } else if (header.startsWith('HEAD (')) {
        branch = 'HEAD';
      } else {
        const dotIdx = header.indexOf('...');
        const spaceIdx = header.indexOf(' ');
        const endIdx =
          dotIdx !== -1 ? dotIdx : spaceIdx !== -1 ? spaceIdx : header.length;
        branch = header.slice(0, endIdx).trim() || null;
      }
      continue;
    }

    if (rawLine.length < 4) continue;
    let filePart = rawLine.slice(3).trim();
    if (!filePart) continue;
    // Handle renamed paths: "old/path -> new/path"
    const arrowIdx = filePart.lastIndexOf(' -> ');
    if (arrowIdx !== -1) {
      filePart = filePart.slice(arrowIdx + 4).trim();
    }
    if (filePart.startsWith('"') && filePart.endsWith('"') && filePart.length >= 2) {
      filePart = filePart.slice(1, -1);
    }
    if (filePart) {
      changedFiles.push(filePart);
    }
  }

  return { isGitRepo: true, branch, changedFiles };
}

export class GitService {
  async getStatus(cwd: string): Promise<GitStatusInfo> {
    try {
      const { stdout } = await execFileAsync(
        'git',
        ['status', '--porcelain', '--branch'],
        { cwd, timeout: 5000, maxBuffer: 10 * 1024 * 1024, windowsHide: true }
      );
      return parseGitPorcelainStatus(stdout);
    } catch {
      return { isGitRepo: false, branch: null, changedFiles: [] };
    }
  }

  async getHeadFileContent(cwd: string, relativePosixPath: string): Promise<string | null> {
    try {
      const { stdout } = await execFileAsync(
        'git',
        ['show', `HEAD:${relativePosixPath}`],
        { cwd, timeout: 5000, maxBuffer: 10 * 1024 * 1024, windowsHide: true }
      );
      return stdout;
    } catch {
      return null;
    }
  }
}
