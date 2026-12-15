import fs from 'node:fs/promises';
import path from 'node:path';
import { resolveWorkspacePath } from '../security';

export type LineEnding = '\r\n' | '\n';

export function detectLineEnding(text: string): LineEnding {
  const crlfCount = (text.match(/\r\n/g) ?? []).length;
  const lfOnlyCount = (text.match(/(?<!\r)\n/g) ?? []).length;
  if (crlfCount > 0 && crlfCount >= lfOnlyCount) {
    return '\r\n';
  }
  return '\n';
}

export function normalizeLineEnding(text: string, target: LineEnding): string {
  const normalizedLf = text.replace(/\r\n/g, '\n');
  return target === '\r\n' ? normalizedLf.replace(/\n/g, '\r\n') : normalizedLf;
}

export async function readWorkspaceFile(
  workspaceRoot: string,
  targetPath: string
): Promise<{ content: string; lineEnding: LineEnding; absolutePath: string }> {
  const absolutePath = await resolveWorkspacePath(workspaceRoot, targetPath);
  const content = await fs.readFile(absolutePath, 'utf8');
  return {
    content,
    lineEnding: detectLineEnding(content),
    absolutePath
  };
}

export async function writeWorkspaceFilePreservingEOL(
  workspaceRoot: string,
  targetPath: string,
  newContent: string
): Promise<string> {
  const absolutePath = await resolveWorkspacePath(workspaceRoot, targetPath, {
    allowNonExistent: true
  });

  let lineEnding: LineEnding = process.platform === 'win32' ? '\r\n' : '\n';
  try {
    const existing = await fs.readFile(absolutePath, 'utf8');
    lineEnding = detectLineEnding(existing);
  } catch {
    lineEnding = detectLineEnding(newContent);
  }

  await fs.mkdir(path.dirname(absolutePath), { recursive: true });
  const output = normalizeLineEnding(newContent, lineEnding);
  await fs.writeFile(absolutePath, output, 'utf8');
  return absolutePath;
}
