import { PassThrough } from 'node:stream';
import { describe, it, expect } from 'vitest';
import { attachStrictJsonlReader, writeStrictJsonl } from '../../src/main/rpc/jsonl-stream';
import { detectLineEnding, normalizeLineEnding } from '../../src/main/fs/file-io-service';
import { revertSingleHunk, acceptSingleHunk } from '../../src/main/fs/diff-service';
import { applyAssistantDelta, isRenderableAgentMessage } from '../../src/shared/stream-utils';
import {
  MAX_RECENT_PROJECTS,
  recordRecentProject,
  removeRecentProject
} from '../../src/main/config/recent-projects';

describe('Strict JSONL stream reader', () => {
  it('splits ONLY on LF and preserves U+2028 / U+2029 inside JSON strings', async () => {
    const stream = new PassThrough();
    const lines: string[] = [];
    attachStrictJsonlReader(stream, (line) => lines.push(line));

    const payload = {
      type: 'message_update',
      delta: 'line1\u2028line2\u2029line3'
    };

    await writeStrictJsonl(stream, payload);
    stream.write('{"a":1}\r\n{"b":2}\n');
    stream.end();

    expect(lines).toHaveLength(3);
    const parsed0 = JSON.parse(lines[0]) as { delta: string };
    expect(parsed0.delta).toBe('line1\u2028line2\u2029line3');
    expect(JSON.parse(lines[1])).toEqual({ a: 1 });
    expect(JSON.parse(lines[2])).toEqual({ b: 2 });
  });
});

describe('CRLF / LF preservation', () => {
  it('detects and normalizes CRLF and LF correctly', () => {
    expect(detectLineEnding('a\r\nb\r\nc')).toBe('\r\n');
    expect(detectLineEnding('a\nb\nc')).toBe('\n');
    expect(normalizeLineEnding('a\nb\nc', '\r\n')).toBe('a\r\nb\r\nc');
    expect(normalizeLineEnding('a\r\nb\r\nc', '\n')).toBe('a\nb\nc');
  });
});

describe('Diff hunk revert and accept', () => {
  it('reverts a single hunk cleanly without disturbing other hunks', () => {
    const original = ['l1', 'l2', 'l3', 'l4', 'l5', 'l6', 'l7', 'l8', 'l9', 'l10'].join('\n');
    const modified = ['l1-mod', 'l2', 'l3', 'l4', 'l5', 'l6', 'l7', 'l8', 'l9', 'l10-mod'].join('\n');

    const revertedFirst = revertSingleHunk('test.txt', original, modified, 0);
    expect(revertedFirst).toBe(['l1', 'l2', 'l3', 'l4', 'l5', 'l6', 'l7', 'l8', 'l9', 'l10-mod'].join('\n'));

    const acceptedFirst = acceptSingleHunk('test.txt', original, modified, 0);
    expect(acceptedFirst).toBe(['l1-mod', 'l2', 'l3', 'l4', 'l5', 'l6', 'l7', 'l8', 'l9', 'l10'].join('\n'));
  });
});

describe('Delta-only message_update reconstruction', () => {
  it('reconstructs thinking, text, and toolcall blocks by contentIndex', () => {
    let msg = applyAssistantDelta(null, { type: 'thinking_start', contentIndex: 0 });
    msg = applyAssistantDelta(msg, { type: 'thinking_delta', contentIndex: 0, delta: 'plan ' });
    msg = applyAssistantDelta(msg, { type: 'thinking_delta', contentIndex: 0, delta: 'ok' });
    msg = applyAssistantDelta(msg, { type: 'text_start', contentIndex: 1 });
    msg = applyAssistantDelta(msg, { type: 'text_delta', contentIndex: 1, delta: 'Hello ' });
    msg = applyAssistantDelta(msg, { type: 'text_delta', contentIndex: 1, delta: 'World' });
    msg = applyAssistantDelta(msg, {
      type: 'toolcall_start',
      contentIndex: 2,
      id: 'tc-1',
      toolName: 'read'
    });
    msg = applyAssistantDelta(msg, {
      type: 'toolcall_end',
      contentIndex: 2,
      toolCall: { id: 'tc-1', name: 'read', arguments: { path: 'SPEC.md' } }
    });

    expect(msg.blocks[0]).toEqual({ type: 'thinking', thinking: 'plan ok' });
    expect(msg.blocks[1]).toEqual({ type: 'text', text: 'Hello World' });
    expect(msg.blocks[2]).toMatchObject({
      type: 'toolCall',
      id: 'tc-1',
      name: 'read',
      arguments: { path: 'SPEC.md' }
    });
  });
});

describe('Chat history message filtering', () => {
  it('rejects empty assistant messages while preserving rendered messages', () => {
    const emptyAssistant = { role: 'assistant', content: [] } as any;
    const hello = { role: 'assistant', content: [{ type: 'text', text: 'Hello' }] } as any;
    expect(isRenderableAgentMessage(emptyAssistant)).toBe(false);
    expect(isRenderableAgentMessage(hello)).toBe(true);
  });
});

describe('Recent projects history', () => {
  it('records most recent project first, deduplicates, and caps at 5', () => {
    let recent: string[] = [];
    const projects = [
      'C:\\proj\\one',
      'C:\\proj\\two',
      'C:\\proj\\three',
      'C:\\proj\\four',
      'C:\\proj\\five',
      'C:\\proj\\six'
    ];

    for (const p of projects) {
      recent = recordRecentProject(recent, p, MAX_RECENT_PROJECTS, 'win32');
    }

    expect(recent).toHaveLength(5);
    expect(recent).toEqual([
      'C:\\proj\\six',
      'C:\\proj\\five',
      'C:\\proj\\four',
      'C:\\proj\\three',
      'C:\\proj\\two'
    ]);

    // Re-opening an existing entry (with different casing on win32) moves it to front without duplicating
    recent = recordRecentProject(recent, 'c:\\proj\\three', MAX_RECENT_PROJECTS, 'win32');
    expect(recent).toHaveLength(5);
    expect(recent[0]).toBe('c:\\proj\\three');
    expect(recent.slice(1)).toEqual([
      'C:\\proj\\six',
      'C:\\proj\\five',
      'C:\\proj\\four',
      'C:\\proj\\two'
    ]);
  });

  it('removes a project path case-insensitively on win32', () => {
    const recent = ['C:\\proj\\alpha', 'C:\\proj\\beta'];
    expect(removeRecentProject(recent, 'c:\\proj\\ALPHA', 'win32')).toEqual(['C:\\proj\\beta']);
  });
});
