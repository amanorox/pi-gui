import { create } from 'zustand';
import {
  DEFAULT_APP_SETTINGS,
  type AgentProcessInfo,
  type AppSettings,
  type GitStatusInfo
} from '@shared/domain-types';
import type { Model, RpcSessionState, RpcSlashCommand, ThinkingLevel } from '@shared/rpc-types';

interface SettingsState {
  settings: AppSettings;
  processInfo: AgentProcessInfo;
  sessionState: RpcSessionState | null;
  availableModels: Model<any>[];
  availableThinkingLevels: ThinkingLevel[];
  slashCommands: RpcSlashCommand[];
  gitStatus: GitStatusInfo;
  settingsModalOpen: boolean;

  setSettings: (settings: AppSettings) => void;
  setProcessInfo: (info: AgentProcessInfo) => void;
  setSessionState: (state: RpcSessionState | null) => void;
  setAvailableModels: (models: Model<any>[]) => void;
  setAvailableThinkingLevels: (levels: ThinkingLevel[]) => void;
  setSlashCommands: (commands: RpcSlashCommand[]) => void;
  setGitStatus: (git: GitStatusInfo) => void;
  setSettingsModalOpen: (open: boolean) => void;

  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  selectModel: (provider: string, modelId: string) => Promise<void>;
  selectThinkingLevel: (level: ThinkingLevel) => Promise<void>;
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  settings: { ...DEFAULT_APP_SETTINGS },
  processInfo: { status: 'disconnected', cwd: '' },
  sessionState: null,
  availableModels: [],
  availableThinkingLevels: ['off'],
  slashCommands: [],
  gitStatus: { isGitRepo: false, branch: null, changedFiles: [] },
  settingsModalOpen: false,

  setSettings: (settings) => set({ settings }),
  setProcessInfo: (processInfo) => set({ processInfo }),
  setSessionState: (sessionState) => set({ sessionState }),
  setAvailableModels: (availableModels) => set({ availableModels }),
  setAvailableThinkingLevels: (availableThinkingLevels) => set({ availableThinkingLevels }),
  setSlashCommands: (slashCommands) => set({ slashCommands }),
  setGitStatus: (gitStatus) => set({ gitStatus }),
  setSettingsModalOpen: (settingsModalOpen) => set({ settingsModalOpen }),

  updateSettings: async (patch) => {
    const updated = await window.piApi.updateSettings(patch);
    set({ settings: updated });
  },

  selectModel: async (provider, modelId) => {
    const model = await window.piApi.sendRpcCommand<Model<any>>({
      type: 'set_model',
      provider,
      modelId
    });
    const levelsRes = await window.piApi.sendRpcCommand<{ levels: ThinkingLevel[] }>({
      type: 'get_available_thinking_levels'
    });
    const current = get().sessionState;
    set({
      sessionState: current ? { ...current, model } : current,
      availableThinkingLevels: levelsRes?.levels ?? ['off']
    });
  },

  selectThinkingLevel: async (level) => {
    await window.piApi.sendRpcCommand({ type: 'set_thinking_level', level });
    const current = get().sessionState;
    if (current) {
      set({ sessionState: { ...current, thinkingLevel: level } });
    }
  }
}));
