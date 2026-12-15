import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { GitStatusInfo } from '@shared/domain-types';

const execFileAsync = promisify(execFile);

export class GitService {
  async getStatus(cwd: string): Promise<GitStatusInfo> {
    try {
      const { stdout: branchOut } = await execFileAsync(
        'git',
        ['rev-parse', '--abbrev-ref', 'HEAD'],
        { cwd, timeout: 5000, windowsHide: true }
      );
      const branch = branchOut.trim() || null;

      const { stdout: statusOut } = await execFileAsync(
        'git',
        ['status', '--porcelain'],
        { cwd, timeout: 5000, windowsHide: true }
      );
      const changedFiles = statusOut
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => line.slice(3).trim());

      return { isGitRepo: true, branch, changedFiles };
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
