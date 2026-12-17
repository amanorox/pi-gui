import type { AgentMessage } from './rpc-types';

export interface StreamingContentBlock {
  type: 'text' | 'thinking' | 'toolCall';
  text?: string;
  thinking?: string;
  id?: string;
  name?: string;
  argumentsJson?: string;
  arguments?: Record<string, unknown>;
}

export interface StreamingMessage {
  role: 'assistant';
  blocks: Record<number, StreamingContentBlock>;
  timestamp: number;
}

export function isRenderableAgentMessage(message: AgentMessage): boolean {
  const candidate = message as {
    content?: unknown;
    errorMessage?: unknown;
    stopReason?: unknown;
  };

  if (typeof candidate.errorMessage === 'string' && candidate.errorMessage.trim()) return true;
  if (candidate.stopReason === 'error') return true;

  if (typeof candidate.content === 'string') {
    return candidate.content.trim().length > 0;
  }
  if (!Array.isArray(candidate.content)) return false;

  return candidate.content.some((block: unknown) => {
    if (!block || typeof block !== 'object') return false;
    const item = block as Record<string, unknown>;
    if (item.type === 'text') return typeof item.text === 'string' && item.text.trim().length > 0;
    if (item.type === 'thinking') {
      return typeof item.thinking === 'string' && item.thinking.trim().length > 0;
    }
    if (item.type === 'toolCall') return true;
    if (item.type === 'image') return typeof item.data === 'string' && item.data.length > 0;
    return false;
  });
}

export function applyAssistantDelta(
  prev: StreamingMessage | null,
  ev: Record<string, unknown>
): StreamingMessage {
  const base: StreamingMessage = prev
    ? { ...prev, blocks: { ...prev.blocks } }
    : { role: 'assistant', blocks: {}, timestamp: Date.now() };

  const type = String(ev.type ?? '');
  const idx = typeof ev.contentIndex === 'number' ? ev.contentIndex : 0;
  const existing = base.blocks[idx];

  switch (type) {
    case 'text_start':
      base.blocks[idx] = { type: 'text', text: '' };
      break;
    case 'text_delta': {
      const delta = typeof ev.delta === 'string' ? ev.delta : '';
      base.blocks[idx] = {
        type: 'text',
        text: (existing?.text ?? '') + delta
      };
      break;
    }
    case 'text_end': {
      const content = typeof ev.content === 'string' ? ev.content : existing?.text ?? '';
      base.blocks[idx] = { type: 'text', text: content };
      break;
    }
    case 'thinking_start':
      base.blocks[idx] = { type: 'thinking', thinking: '' };
      break;
    case 'thinking_delta': {
      const delta = typeof ev.delta === 'string' ? ev.delta : '';
      base.blocks[idx] = {
        type: 'thinking',
        thinking: (existing?.thinking ?? '') + delta
      };
      break;
    }
    case 'thinking_end': {
      const content = typeof ev.content === 'string' ? ev.content : existing?.thinking ?? '';
      base.blocks[idx] = { type: 'thinking', thinking: content };
      break;
    }
    case 'toolcall_start':
      base.blocks[idx] = {
        type: 'toolCall',
        id: typeof ev.id === 'string' ? ev.id : undefined,
        name: typeof ev.toolName === 'string' ? ev.toolName : undefined,
        argumentsJson: ''
      };
      break;
    case 'toolcall_delta': {
      const delta = typeof ev.delta === 'string' ? ev.delta : '';
      base.blocks[idx] = {
        type: 'toolCall',
        id: existing?.id,
        name: existing?.name,
        argumentsJson: (existing?.argumentsJson ?? '') + delta
      };
      break;
    }
    case 'toolcall_end': {
      const tc = ev.toolCall as { id?: string; name?: string; arguments?: Record<string, unknown> } | undefined;
      base.blocks[idx] = {
        type: 'toolCall',
        id: tc?.id ?? existing?.id,
        name: tc?.name ?? existing?.name,
        arguments: tc?.arguments,
        argumentsJson: existing?.argumentsJson
      };
      break;
    }
    default:
      break;
  }

  return base;
}
