import { create } from 'zustand';
import type { FileNode } from '@shared/domain-types';

interface WorkspaceState {
  rootPath: string;
  rootNodes: FileNode[];
  childrenByDir: Record<string, FileNode[]>;
  expandedDirs: Record<string, boolean>;
  allFiles: string[];
  searchQuery: string;
  hideIgnored: boolean;
  loading: boolean;

  setRootPath: (path: string) => void;
  setSearchQuery: (q: string) => void;
  toggleHideIgnored: () => void;
  loadRoot: () => Promise<void>;
  toggleDir: (dirPath: string) => Promise<void>;
  refreshTree: () => Promise<void>;
  refreshFileIndex: () => Promise<void>;
}

export const useWorkspaceStore = create<WorkspaceState>((set, get) => ({
  rootPath: '',
  rootNodes: [],
  childrenByDir: {},
  expandedDirs: {},
  allFiles: [],
  searchQuery: '',
  hideIgnored: false,
  loading: false,

  setRootPath: (rootPath) =>
    set({ rootPath, rootNodes: [], childrenByDir: {}, expandedDirs: {}, allFiles: [] }),

  setSearchQuery: (searchQuery) => set({ searchQuery }),

  toggleHideIgnored: () => set((s) => ({ hideIgnored: !s.hideIgnored })),

  loadRoot: async () => {
    set({ loading: true });
    try {
      const [nodes, files] = await Promise.all([
        window.piApi.getFileTree(),
        window.piApi.listWorkspaceFiles()
      ]);
      set({ rootNodes: nodes, allFiles: files, loading: false });
    } catch {
      set({ loading: false });
    }
  },

  toggleDir: async (dirPath) => {
    const expanded = get().expandedDirs[dirPath];
    if (expanded) {
      set((s) => ({ expandedDirs: { ...s.expandedDirs, [dirPath]: false } }));
      return;
    }
    const children = await window.piApi.getFileTree(dirPath);
    set((s) => ({
      expandedDirs: { ...s.expandedDirs, [dirPath]: true },
      childrenByDir: { ...s.childrenByDir, [dirPath]: children }
    }));
  },

  refreshTree: async () => {
    try {
      const rootNodes = await window.piApi.getFileTree();
      const expanded = Object.entries(get().expandedDirs)
        .filter(([, open]) => open)
        .map(([dir]) => dir);

      const updatedChildren: Record<string, FileNode[]> = { ...get().childrenByDir };
      await Promise.all(
        expanded.map(async (dir) => {
          try {
            updatedChildren[dir] = await window.piApi.getFileTree(dir);
          } catch {
            delete updatedChildren[dir];
          }
        })
      );

      set({ rootNodes, childrenByDir: updatedChildren });
    } catch {
      // ignore transient FS refresh errors
    }
  },

  refreshFileIndex: async () => {
    try {
      const allFiles = await window.piApi.listWorkspaceFiles();
      set({ allFiles });
    } catch {
      // ignore
    }
  }
}));
