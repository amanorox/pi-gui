import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * Resolve a relative or absolute path against workspaceRoot and verify
 * it does not escape the workspace directory (including symlink check via realpath).
 */
export async function resolveWorkspacePath(
  workspaceRoot: string,
  targetPath: string,
  options: { allowNonExistent?: boolean } = {}
): Promise<string> {
  if (!workspaceRoot) {
    throw new Error('Workspace root is not configured');
  }
  const normalizedRoot = path.resolve(workspaceRoot);
  const candidate = path.isAbsolute(targetPath)
    ? path.resolve(targetPath)
    : path.resolve(normalizedRoot, targetPath);

  const rel = path.relative(normalizedRoot, candidate);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`Access denied: path escapes workspace root (${targetPath})`);
  }

  let realRoot = normalizedRoot;
  try {
    realRoot = await fs.realpath(normalizedRoot);
  } catch {
    // Keep normalizedRoot if realpath fails
  }

  try {
    const realCandidate = await fs.realpath(candidate);
    const realRel = path.relative(realRoot, realCandidate);
    if (realRel.startsWith('..') || path.isAbsolute(realRel)) {
      throw new Error(`Access denied: symlink escapes workspace root (${targetPath})`);
    }
    return realCandidate;
  } catch (err) {
    if (options.allowNonExistent && (err as NodeJS.ErrnoException)?.code === 'ENOENT') {
      // Check nearest existing parent directory
      const parent = path.dirname(candidate);
      try {
        const realParent = await fs.realpath(parent);
        const parentRel = path.relative(realRoot, realParent);
        if (parentRel.startsWith('..') || path.isAbsolute(parentRel)) {
          throw new Error(`Access denied: parent symlink escapes workspace root (${targetPath})`);
        }
      } catch (parentErr) {
        if ((parentErr as NodeJS.ErrnoException)?.code !== 'ENOENT') {
          throw parentErr;
        }
      }
      return candidate;
    }
    throw err;
  }
}

export function isAllowedExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function toPosixRelativePath(workspaceRoot: string, absolutePath: string): string {
  const rel = path.relative(workspaceRoot, absolutePath);
  return rel.split(path.sep).join('/');
}
