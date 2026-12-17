import { create } from 'zustand';
import type { FileNode } from '@shared/domain-types';

let workspaceSeq = 0;

interface WorkspaceState {
  rootPath: string;
  rootNodes: FileNode[];
  childrenByDir: Record<string, FileNode[]>;
  expandedDirs: Record<string, boolean>;
  allFiles: string[];
  fileIndexDirty: boolean;
  fileIndexLoading: boolean;
  searchQuery: string;
  hideIgnored: boolean;
  loading: boolean;

  setRootPath: (path: string) => void;
  setSearchQuery: (q: string) => void;
  toggleHideIgnored: () => void;
  loadRoot: () => Promise<void>;
  toggleDir: (dirPath: string) => Promise<void>;
  refreshTree: () => Promise<void>;
  markFileIndexDirty: () => void;
  ensureFileIndex: () => Promise<void>;
  refreshFileIndex: () => Promise<void>;
}

export const useWorkspaceStore = create<WorkspaceState>((set, get) => ({
  rootPath: '',
  rootNodes: [],
  childrenByDir: {},
  expandedDirs: {},
  allFiles: [],
  fileIndexDirty: true,
  fileIndexLoading: false,
  searchQuery: '',
  hideIgnored: false,
  loading: false,

  setRootPath: (rootPath) => {
    workspaceSeq++;
    set({
      rootPath,
      rootNodes: [],
      childrenByDir: {},
      expandedDirs: {},
      allFiles: [],
      fileIndexDirty: true,
      fileIndexLoading: false
    });
  },

  setSearchQuery: (searchQuery) => set({ searchQuery }),

  toggleHideIgnored: () => set((s) => ({ hideIgnored: !s.hideIgnored })),

  loadRoot: async () => {
    const seq = workspaceSeq;
    set({ loading: true });
    try {
      const nodes = await window.piApi.getFileTree();
      if (seq !== workspaceSeq) return;
      set({ rootNodes: nodes, loading: false });
    } catch {
      if (seq !== workspaceSeq) return;
      set({ loading: false });
    }
  },

  toggleDir: async (dirPath) => {
    const seq = workspaceSeq;
    const expanded = get().expandedDirs[dirPath];
    if (expanded) {
      set((s) => ({ expandedDirs: { ...s.expandedDirs, [dirPath]: false } }));
      return;
    }
    const children = await window.piApi.getFileTree(dirPath);
    if (seq !== workspaceSeq) return;
    set((s) => ({
      expandedDirs: { ...s.expandedDirs, [dirPath]: true },
      childrenByDir: { ...s.childrenByDir, [dirPath]: children }
    }));
  },

  refreshTree: async () => {
    const seq = workspaceSeq;
    try {
      const rootNodes = await window.piApi.getFileTree();
      if (seq !== workspaceSeq) return;
      const expanded = Object.entries(get().expandedDirs)
        .filter(([, open]) => open)
        .map(([dir]) => dir);

      const updatedChildren: Record<string, FileNode[]> = { ...get().childrenByDir };
      await Promise.all(
        expanded.map(async (dir) => {
          try {
            const children = await window.piApi.getFileTree(dir);
            if (seq === workspaceSeq) {
              updatedChildren[dir] = children;
            }
          } catch {
            delete updatedChildren[dir];
          }
        })
      );

      if (seq !== workspaceSeq) return;
      set({ rootNodes, childrenByDir: updatedChildren });
    } catch {
      // ignore transient FS refresh errors
    }
  },

  markFileIndexDirty: () => set({ fileIndexDirty: true }),

  ensureFileIndex: async () => {
    const { fileIndexDirty, fileIndexLoading } = get();
    if (!fileIndexDirty || fileIndexLoading) return;
    await get().refreshFileIndex();
  },

  refreshFileIndex: async () => {
    const seq = workspaceSeq;
    if (get().fileIndexLoading) return;
    set({ fileIndexLoading: true });
    try {
      const allFiles = await window.piApi.listWorkspaceFiles();
      if (seq !== workspaceSeq) return;
      set({ allFiles, fileIndexDirty: false, fileIndexLoading: false });
    } catch {
      if (seq !== workspaceSeq) return;
      set({ fileIndexLoading: false });
    }
  }
}));
