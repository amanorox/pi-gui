import path from 'node:path';

export const MAX_RECENT_PROJECTS = 5;

function normalizeForCompare(p: string, platform: NodeJS.Platform = process.platform): string {
  const resolved = path.resolve(p.trim());
  return platform === 'win32' ? resolved.toLowerCase() : resolved;
}

/**
 * Adds a project path to the front of the recent projects list,
 * deduplicating existing entries and capping the list at `max` items.
 */
export function recordRecentProject(
  existing: readonly string[],
  projectPath: string,
  max: number = MAX_RECENT_PROJECTS,
  platform: NodeJS.Platform = process.platform
): string[] {
  const trimmed = projectPath.trim();
  if (!trimmed) {
    return existing.slice(0, max);
  }

  const normalizedTarget = normalizeForCompare(trimmed, platform);
  const resolvedTarget = path.resolve(trimmed);

  const filtered = existing.filter((item) => {
    if (!item || !item.trim()) return false;
    return normalizeForCompare(item, platform) !== normalizedTarget;
  });

  return [resolvedTarget, ...filtered].slice(0, max);
}

/**
 * Removes a project path from the recent projects list.
 */
export function removeRecentProject(
  existing: readonly string[],
  projectPath: string,
  platform: NodeJS.Platform = process.platform
): string[] {
  const trimmed = projectPath.trim();
  if (!trimmed) return [...existing];
  const normalizedTarget = normalizeForCompare(trimmed, platform);
  return existing.filter((item) => normalizeForCompare(item, platform) !== normalizedTarget);
}
