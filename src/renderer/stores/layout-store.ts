import { create } from 'zustand';

export type InspectorTabId = 'tools' | 'diff' | 'status' | 'extensions';

interface LayoutState {
  leftWidth: number;
  rightWidth: number;
  leftTopRatio: number; // 0.2 to 0.8
  activeInspectorTab: InspectorTabId;
  previewFilePath: string | null;
  setLeftWidth: (w: number) => void;
  setRightWidth: (w: number) => void;
  setLeftTopRatio: (r: number) => void;
  setActiveInspectorTab: (tab: InspectorTabId) => void;
  setPreviewFilePath: (path: string | null) => void;
}

const STORAGE_KEY = 'pi-gui-layout-v1';

function loadPersisted(): Partial<LayoutState> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<LayoutState>;
  } catch {
    return {};
  }
}

function savePersisted(state: Pick<LayoutState, 'leftWidth' | 'rightWidth' | 'leftTopRatio' | 'activeInspectorTab'>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

const initial = loadPersisted();

export const useLayoutStore = create<LayoutState>((set, get) => ({
  leftWidth: typeof initial.leftWidth === 'number' ? initial.leftWidth : 270,
  rightWidth: typeof initial.rightWidth === 'number' ? initial.rightWidth : 440,
  leftTopRatio: typeof initial.leftTopRatio === 'number' ? initial.leftTopRatio : 0.56,
  activeInspectorTab: initial.activeInspectorTab ?? 'tools',
  previewFilePath: null,

  setLeftWidth: (leftWidth) => {
    const clamped = Math.max(180, Math.min(520, leftWidth));
    set({ leftWidth: clamped });
    const s = get();
    savePersisted({
      leftWidth: clamped,
      rightWidth: s.rightWidth,
      leftTopRatio: s.leftTopRatio,
      activeInspectorTab: s.activeInspectorTab
    });
  },

  setRightWidth: (rightWidth) => {
    const clamped = Math.max(280, Math.min(820, rightWidth));
    set({ rightWidth: clamped });
    const s = get();
    savePersisted({
      leftWidth: s.leftWidth,
      rightWidth: clamped,
      leftTopRatio: s.leftTopRatio,
      activeInspectorTab: s.activeInspectorTab
    });
  },

  setLeftTopRatio: (leftTopRatio) => {
    const clamped = Math.max(0.2, Math.min(0.8, leftTopRatio));
    set({ leftTopRatio: clamped });
    const s = get();
    savePersisted({
      leftWidth: s.leftWidth,
      rightWidth: s.rightWidth,
      leftTopRatio: clamped,
      activeInspectorTab: s.activeInspectorTab
    });
  },

  setActiveInspectorTab: (activeInspectorTab) => {
    set({ activeInspectorTab });
    const s = get();
    savePersisted({
      leftWidth: s.leftWidth,
      rightWidth: s.rightWidth,
      leftTopRatio: s.leftTopRatio,
      activeInspectorTab
    });
  },

  setPreviewFilePath: (previewFilePath) => set({ previewFilePath })
}));
