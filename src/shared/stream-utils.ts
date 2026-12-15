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
