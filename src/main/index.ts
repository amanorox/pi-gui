import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, nativeTheme, session } from 'electron';
import type { AppTheme } from '@shared/domain-types';
import { PiConfigService } from './config/pi-config-service';
import { SettingsStore } from './config/settings-store';
import { DiffService } from './fs/diff-service';
import { FileTreeService } from './fs/file-tree-service';
import { GitService } from './fs/git-service';
import { registerIpcHandlers, type MainServices } from './ipc-handlers';
import { AgentSupervisor } from './rpc/agent-supervisor';
import { SessionService } from './sessions/session-service';

let mainWindow: BrowserWindow | null = null;
let services: MainServices | null = null;
let isQuitting = false;

function getWindowBackgroundColor(theme: AppTheme): string {
  return theme === 'light' ? '#ffffff' : '#0d1117';
}

function resolveAppIconPath(): string | undefined {
  const fileName = process.platform === 'win32' ? 'icon.ico' : 'icon.png';
  const candidates = [
    path.join(app.getAppPath(), 'resources', 'icons', fileName),
    path.join(__dirname, '../../resources/icons', fileName),
    path.join(process.resourcesPath, 'icons', fileName)
  ];
  return candidates.find((candidate) => fs.existsSync(candidate));
}

function createWindow(theme: AppTheme): BrowserWindow {
  nativeTheme.themeSource = theme;
  const iconPath = resolveAppIconPath();
  const win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 680,
    title: 'Pi Coding Agent GUI',
    ...(iconPath ? { icon: iconPath } : {}),
    backgroundColor: getWindowBackgroundColor(theme),
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true
    }
  });

  if (process.env.ELECTRON_RENDERER_URL) {
    void win.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    void win.loadFile(path.join(__dirname, '../renderer/index.html'));
  }

  win.on('closed', () => {
    mainWindow = null;
  });

  return win;
}

app.whenReady().then(async () => {
  // Apply CSP in production; in dev allow Vite HMR
  const isDev = Boolean(process.env.ELECTRON_RENDERER_URL);
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const csp = isDev
      ? "default-src 'self' http://localhost:* ws://localhost:* data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval' http://localhost:* blob:; style-src 'self' 'unsafe-inline' http://localhost:*; img-src 'self' data: blob:; font-src 'self' data:; worker-src 'self' blob:;"
      : "default-src 'self' data: blob:; script-src 'self' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; worker-src 'self' blob:;";
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [csp]
      }
    });
  });

  const settingsStore = new SettingsStore();
  const initialSettings = await settingsStore.load();

  services = {
    settingsStore,
    supervisor: new AgentSupervisor(initialSettings),
    fileTreeService: new FileTreeService(),
    diffService: new DiffService(),
    gitService: new GitService(),
    sessionService: new SessionService(),
    piConfigService: new PiConfigService()
  };

  registerIpcHandlers(() => mainWindow, services);
  if (process.platform === 'darwin' && app.dock) {
    const dockIconPath = resolveAppIconPath();
    if (dockIconPath) {
      app.dock.setIcon(dockIconPath);
    }
  }
  mainWindow = createWindow(initialSettings.theme);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createWindow(settingsStore.get().theme);
    }
  });
});

app.on('before-quit', (event) => {
  if (isQuitting || !services) return;
  event.preventDefault();
  isQuitting = true;

  Promise.allSettled([
    services.supervisor.stop(4000),
    services.fileTreeService.dispose()
  ]).finally(() => {
    app.quit();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
