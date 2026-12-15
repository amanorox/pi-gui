import { Menu, type MenuItemConstructorOptions } from 'electron';

export interface AppMenuHandlers {
  recentProjects: readonly string[];
  onOpenProject: () => void;
  onOpenRecentProject: (projectPath: string) => void;
  onClearRecentProjects: () => void;
}

function escapeMenuLabel(label: string): string {
  return label.replace(/&/g, '&&');
}

export function buildApplicationMenu(handlers: AppMenuHandlers): Menu {
  const isMac = process.platform === 'darwin';
  const { recentProjects, onOpenProject, onOpenRecentProject, onClearRecentProjects } = handlers;

  const recentSubmenu: MenuItemConstructorOptions[] =
    recentProjects.length > 0
      ? recentProjects.map((projectPath) => ({
          label: escapeMenuLabel(projectPath),
          click: () => onOpenRecentProject(projectPath)
        }))
      : [{ label: 'No Recent Projects', enabled: false }];

  recentSubmenu.push(
    { type: 'separator' },
    {
      label: 'Clear Recent Projects',
      enabled: recentProjects.length > 0,
      click: () => onClearRecentProjects()
    }
  );

  const template: MenuItemConstructorOptions[] = [
    ...(isMac ? ([{ role: 'appMenu' }] as MenuItemConstructorOptions[]) : []),
    {
      label: 'File',
      submenu: [
        {
          label: 'Open Project...',
          accelerator: 'CmdOrCtrl+O',
          click: () => onOpenProject()
        },
        {
          label: 'Recent Project',
          submenu: recentSubmenu
        },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' }
      ]
    },
    { role: 'editMenu' },
    { role: 'viewMenu' },
    { role: 'windowMenu' }
  ];

  return Menu.buildFromTemplate(template);
}

export function updateApplicationMenu(handlers: AppMenuHandlers): void {
  Menu.setApplicationMenu(buildApplicationMenu(handlers));
}
