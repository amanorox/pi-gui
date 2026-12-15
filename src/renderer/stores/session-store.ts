import { create } from 'zustand';
import type { SessionSummary } from '@shared/domain-types';
import type { SessionTreeNode } from '@shared/rpc-types';

interface SessionStoreState {
  sessions: SessionSummary[];
  loading: boolean;
  treeModalOpen: boolean;
  sessionTree: SessionTreeNode[];
  treeLeafId: string | null;

  refreshSessions: () => Promise<void>;
  setTreeModalOpen: (open: boolean) => void;
  loadSessionTree: () => Promise<void>;
}

export const useSessionStore = create<SessionStoreState>((set) => ({
  sessions: [],
  loading: false,
  treeModalOpen: false,
  sessionTree: [],
  treeLeafId: null,

  refreshSessions: async () => {
    set({ loading: true });
    try {
      const sessions = await window.piApi.listSessions();
      set({ sessions, loading: false });
    } catch {
      set({ loading: false });
    }
  },

  setTreeModalOpen: (treeModalOpen) => set({ treeModalOpen }),

  loadSessionTree: async () => {
    try {
      const res = await window.piApi.sendRpcCommand<{
        tree: SessionTreeNode[];
        leafId: string | null;
      }>({ type: 'get_tree' });
      set({ sessionTree: res.tree ?? [], treeLeafId: res.leafId ?? null, treeModalOpen: true });
    } catch {
      set({ sessionTree: [], treeLeafId: null });
    }
  }
}));
