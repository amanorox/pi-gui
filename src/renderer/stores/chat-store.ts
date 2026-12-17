import { create } from 'zustand';
import type { AgentMessage, ImageContent } from '@shared/rpc-types';
import {
  applyAssistantDelta,
  isRenderableAgentMessage,
  type StreamingContentBlock,
  type StreamingMessage
} from '@shared/stream-utils';

export type { StreamingContentBlock, StreamingMessage };
export { applyAssistantDelta, isRenderableAgentMessage };

export interface RetryStatus {
  attempt: number;
  maxAttempts: number;
  delayMs: number;
  errorMessage: string;
}

interface ChatState {
  messages: AgentMessage[];
  streamingMessage: StreamingMessage | null;
  isStreaming: boolean;
  isCompacting: boolean;
  retryStatus: RetryStatus | null;
  steeringQueue: string[];
  followUpQueue: string[];
  composerText: string;
  attachedImages: Array<{ id: string; name: string; image: ImageContent }>;
  errorBanner: string | null;

  setMessages: (messages: AgentMessage[]) => void;
  setComposerText: (text: string) => void;
  appendMention: (relativePath: string) => void;
  addAttachedImage: (name: string, image: ImageContent) => void;
  removeAttachedImage: (id: string) => void;
  clearAttachedImages: () => void;
  setErrorBanner: (msg: string | null) => void;

  // Stream event handlers
  onAgentStart: () => void;
  onMessageStart: (message: AgentMessage) => void;
  onMessageUpdate: (assistantMessageEvent: Record<string, unknown>) => void;
  onMessageEnd: (message: AgentMessage) => void;
  onAgentSettled: () => void;
  onQueueUpdate: (steering: string[], followUp: string[]) => void;
  onCompactionStart: () => void;
  onCompactionEnd: () => void;
  onAutoRetryStart: (status: RetryStatus) => void;
  onAutoRetryEnd: () => void;
  resetForSession: (messages?: AgentMessage[]) => void;
}

export const useChatStore = create<ChatState>((set) => ({
  messages: [],
  streamingMessage: null,
  isStreaming: false,
  isCompacting: false,
  retryStatus: null,
  steeringQueue: [],
  followUpQueue: [],
  composerText: '',
  attachedImages: [],
  errorBanner: null,

  setMessages: (messages) => set({ messages }),
  setComposerText: (composerText) => set({ composerText }),

  appendMention: (relativePath) =>
    set((s) => {
      const mention = `@${relativePath}`;
      const trimmed = s.composerText;
      if (!trimmed) return { composerText: `${mention} ` };
      const sep = /\s$/.test(trimmed) ? '' : ' ';
      return { composerText: `${trimmed}${sep}${mention} ` };
    }),

  addAttachedImage: (name, image) =>
    set((s) => ({
      attachedImages: [
        ...s.attachedImages,
        { id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, name, image }
      ]
    })),

  removeAttachedImage: (id) =>
    set((s) => ({
      attachedImages: s.attachedImages.filter((item) => item.id !== id)
    })),

  clearAttachedImages: () => set({ attachedImages: [] }),
  setErrorBanner: (errorBanner) => set({ errorBanner }),

  onAgentStart: () => set({ isStreaming: true, errorBanner: null }),

  onMessageStart: (message) =>
    set((s) => {
      if ((message as { role?: string }).role === 'assistant') {
        return {
          isStreaming: true,
          streamingMessage: { role: 'assistant', blocks: {}, timestamp: Date.now() }
        };
      }
      // User or custom message — append immediately if not duplicate
      if (!isRenderableAgentMessage(message)) return {};
      const last = s.messages[s.messages.length - 1];
      if (
        last &&
        (last as { role?: string }).role === (message as { role?: string }).role &&
        JSON.stringify(last) === JSON.stringify(message)
      ) {
        return {};
      }
      return { messages: [...s.messages, message] };
    }),

  onMessageUpdate: (assistantMessageEvent) =>
    set((s) => ({
      isStreaming: true,
      streamingMessage: applyAssistantDelta(s.streamingMessage, assistantMessageEvent)
    })),

  onMessageEnd: (message) =>
    set((s) => {
      const role = (message as { role?: string }).role;
      if (role === 'assistant') {
        if (!isRenderableAgentMessage(message)) {
          return { streamingMessage: s.streamingMessage };
        }
        const next = [...s.messages];
        const duplicateIndex = next.findIndex((existing) =>
          JSON.stringify(existing) === JSON.stringify(message)
        );
        if (duplicateIndex >= 0) {
          return { messages: next, streamingMessage: null };
        }
        return {
          messages: [...s.messages, message],
          streamingMessage: null
        };
      }
      if (role === 'toolResult') {
        if (!isRenderableAgentMessage(message)) return {};
        return {
          messages: [...s.messages, message]
        };
      }
      // Replace last matching user message if already added on message_start
      if (!isRenderableAgentMessage(message)) return {};
      const next = [...s.messages];
      for (let i = next.length - 1; i >= 0; i -= 1) {
        if ((next[i] as { role?: string }).role === role) {
          next[i] = message;
          return { messages: next };
        }
      }
      return { messages: [...next, message] };
    }),

  onAgentSettled: () =>
    set({
      isStreaming: false,
      streamingMessage: null,
      retryStatus: null
    }),

  onQueueUpdate: (steeringQueue, followUpQueue) => set({ steeringQueue, followUpQueue }),
  onCompactionStart: () => set({ isCompacting: true }),
  onCompactionEnd: () => set({ isCompacting: false }),
  onAutoRetryStart: (retryStatus) => set({ retryStatus }),
  onAutoRetryEnd: () => set({ retryStatus: null }),

  resetForSession: (messages = []) =>
    set((s) => {
      const incomingMessages = messages.filter(isRenderableAgentMessage);
      if (
        incomingMessages.length === 0 &&
        (s.isStreaming || s.streamingMessage)
      ) {
        return {
          messages: s.messages,
          streamingMessage: s.streamingMessage,
          isStreaming: s.isStreaming,
          isCompacting: false,
          retryStatus: null,
          steeringQueue: [],
          followUpQueue: [],
          errorBanner: null
        };
      }
      return {
      messages: incomingMessages,
      streamingMessage: null,
      isStreaming: false,
      isCompacting: false,
      retryStatus: null,
      steeringQueue: [],
      followUpQueue: [],
      errorBanner: null
      };
    })
}));
