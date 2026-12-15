import type { AgentMessage } from '@shared/rpc-types';

export function extractMessageText(message: AgentMessage): string {
  const m = message as { content?: unknown };
  if (typeof m.content === 'string') return m.content;
  if (!Array.isArray(m.content)) return '';
  return m.content
    .map((block: Record<string, unknown>) => {
      if (block.type === 'text' && typeof block.text === 'string') return block.text;
      if (block.type === 'thinking' && typeof block.thinking === 'string') {
        return `<details><summary>Thinking</summary>\n\n${block.thinking}\n\n</details>`;
      }
      if (block.type === 'toolCall') {
        return `> Tool Call: \`${String(block.name ?? 'unknown')}\`\n\`\`\`json\n${JSON.stringify(block.arguments ?? {}, null, 2)}\n\`\`\``;
      }
      return '';
    })
    .filter(Boolean)
    .join('\n\n');
}

export function formatSessionAsMarkdown(title: string, messages: AgentMessage[]): string {
  const lines: string[] = [`# ${title || 'Pi Coding Agent Session'}`, ''];
  for (const msg of messages) {
    const role = String((msg as { role?: string }).role ?? 'unknown');
    if (role === 'toolResult') continue;
    const heading = role === 'user' ? '## User' : role === 'assistant' ? '## Assistant' : `## ${role}`;
    lines.push(heading, '', extractMessageText(msg), '', '---', '');
  }
  return lines.join('\n');
}
