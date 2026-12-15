import fs from 'node:fs/promises';
import path from 'node:path';
import { app } from 'electron';
import { DEFAULT_APP_SETTINGS, type AppSettings } from '@shared/domain-types';
import { MAX_RECENT_PROJECTS } from './recent-projects';

export class SettingsStore {
  private settings: AppSettings = { ...DEFAULT_APP_SETTINGS };
  private loaded = false;

  private get filePath(): string {
    return path.join(app.getPath('userData'), 'pi-gui-settings.json');
  }

  async load(): Promise<AppSettings> {
    if (this.loaded) return this.get();
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<AppSettings>;
      this.settings = { ...DEFAULT_APP_SETTINGS, ...parsed };
    } catch {
      this.settings = { ...DEFAULT_APP_SETTINGS };
    }
    if (!this.settings.workspacePath) {
      this.settings.workspacePath = process.cwd();
    }
    this.settings.recentProjects = Array.isArray(this.settings.recentProjects)
      ? this.settings.recentProjects
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .slice(0, MAX_RECENT_PROJECTS)
      : [];
    this.loaded = true;
    return this.get();
  }

  get(): AppSettings {
    return {
      ...this.settings,
      recentProjects: [...this.settings.recentProjects]
    };
  }

  async update(patch: Partial<AppSettings>): Promise<AppSettings> {
    this.settings = { ...this.settings, ...patch };
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    await fs.writeFile(this.filePath, JSON.stringify(this.settings, null, 2), 'utf8');
    return this.get();
  }
}
