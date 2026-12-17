import type { ToolCallItem } from './domain-types';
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

/**
 * Reconstructs ToolCallItem entries from persisted session messages
 * (pairing assistant `toolCall` blocks with subsequent `toolResult` messages).
 */
export function extractToolCallsFromMessages(messages: AgentMessage[]): ToolCallItem[] {
  const items: ToolCallItem[] = [];
  const indexById = new Map<string, number>();

  for (let msgIdx = 0; msgIdx < messages.length; msgIdx += 1) {
    const raw = messages[msgIdx] as Record<string, unknown> | null | undefined;
    if (!raw || typeof raw !== 'object') continue;

    const role = raw.role;
    const msgTimestamp = typeof raw.timestamp === 'number' ? raw.timestamp : 0;

    if (role === 'assistant' && Array.isArray(raw.content)) {
      for (let blockIdx = 0; blockIdx < raw.content.length; blockIdx += 1) {
        const block = raw.content[blockIdx] as Record<string, unknown> | null | undefined;
        if (!block || typeof block !== 'object' || block.type !== 'toolCall') continue;

        const toolCallId =
          typeof block.id === 'string' && block.id.length > 0
            ? block.id
            : `restored-tc-${msgIdx}-${blockIdx}`;
        const toolName =
          typeof block.name === 'string' && block.name.length > 0 ? block.name : 'tool';
        const args =
          block.arguments && typeof block.arguments === 'object' && !Array.isArray(block.arguments)
            ? (block.arguments as Record<string, unknown>)
            : {};

        const entry: ToolCallItem = {
          toolCallId,
          toolName,
          args,
          // Restored calls without a matching toolResult are no longer running
          status: 'error',
          startedAt: msgTimestamp
        };

        const existingIdx = indexById.get(toolCallId);
        if (existingIdx !== undefined) {
          items[existingIdx] = entry;
        } else {
          indexById.set(toolCallId, items.length);
          items.push(entry);
        }
      }
    } else if (role === 'toolResult') {
      const toolCallId = typeof raw.toolCallId === 'string' ? raw.toolCallId : '';
      if (!toolCallId) continue;

      const isError = Boolean(raw.isError);
      const toolName =
        typeof raw.toolName === 'string' && raw.toolName.length > 0 ? raw.toolName : 'tool';
      const result: Record<string, unknown> = {
        content: Array.isArray(raw.content) ? raw.content : []
      };
      if (raw.details !== undefined) {
        result.details = raw.details;
      }
      const endedAt = typeof raw.timestamp === 'number' ? raw.timestamp : undefined;
      const durationMs = typeof raw.durationMs === 'number' ? raw.durationMs : undefined;

      const existingIdx = indexById.get(toolCallId);
      if (existingIdx !== undefined) {
        const existing = items[existingIdx];
        items[existingIdx] = {
          ...existing,
          toolName: existing.toolName === 'tool' ? toolName : existing.toolName,
          status: isError ? 'error' : 'success',
          result,
          isError,
          endedAt,
          durationMs
        };
      } else {
        indexById.set(toolCallId, items.length);
        items.push({
          toolCallId,
          toolName,
          args: {},
          status: isError ? 'error' : 'success',
          startedAt: msgTimestamp,
          endedAt,
          durationMs,
          result,
          isError
        });
      }
    }
  }

  return items;
}
