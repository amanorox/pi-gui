import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { describe, it, expect } from 'vitest';
import { attachStrictJsonlReader, writeStrictJsonl } from '../../src/main/rpc/jsonl-stream';
import { detectLineEnding, normalizeLineEnding } from '../../src/main/fs/file-io-service';
import { revertSingleHunk, acceptSingleHunk } from '../../src/main/fs/diff-service';
import { FileTreeService, hasIgnoredPathSegment } from '../../src/main/fs/file-tree-service';
import { parseGitPorcelainStatus } from '../../src/main/fs/git-service';
import {
  applyAssistantDelta,
  extractToolCallsFromMessages,
  isRenderableAgentMessage
} from '../../src/shared/stream-utils';
import {
  MAX_RECENT_PROJECTS,
  recordRecentProject,
  removeRecentProject
} from '../../src/main/config/recent-projects';
import {
  buildAssistantMessageFileName,
  formatAssistantMessageAsMarkdown
} from '../../src/shared/export-utils';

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

describe('Tool call restoration from session messages', () => {
  it('pairs assistant toolCall blocks with toolResult messages and handles errors/missing results', () => {
    const messages = [
      { role: 'user', content: 'Check files', timestamp: 1000 },
      {
        role: 'assistant',
        content: [
          { type: 'text', text: 'Let me check.' },
          { type: 'toolCall', id: 'tc-1', name: 'read', arguments: { path: 'SPEC.md' } },
          { type: 'toolCall', id: 'tc-2', name: 'bash', arguments: { command: 'exit 1' } },
          { type: 'toolCall', id: 'tc-3', name: 'write', arguments: { path: 'out.txt' } }
        ],
        timestamp: 2000
      },
      {
        role: 'toolResult',
        toolCallId: 'tc-1',
        toolName: 'read',
        content: [{ type: 'text', text: '# Spec' }],
        details: { lines: 10 },
        isError: false,
        timestamp: 2050,
        durationMs: 50
      },
      {
        role: 'toolResult',
        toolCallId: 'tc-2',
        toolName: 'bash',
        content: [{ type: 'text', text: 'Command failed' }],
        isError: true,
        timestamp: 2100,
        durationMs: 40
      }
    ] as any;

    const restored = extractToolCallsFromMessages(messages);
    expect(restored).toHaveLength(3);

    expect(restored[0]).toEqual({
      toolCallId: 'tc-1',
      toolName: 'read',
      args: { path: 'SPEC.md' },
      status: 'success',
      startedAt: 2000,
      endedAt: 2050,
      durationMs: 50,
      result: { content: [{ type: 'text', text: '# Spec' }], details: { lines: 10 } },
      isError: false
    });

    expect(restored[1]).toEqual({
      toolCallId: 'tc-2',
      toolName: 'bash',
      args: { command: 'exit 1' },
      status: 'error',
      startedAt: 2000,
      endedAt: 2100,
      durationMs: 40,
      result: { content: [{ type: 'text', text: 'Command failed' }] },
      isError: true
    });

    expect(restored[2]).toEqual({
      toolCallId: 'tc-3',
      toolName: 'write',
      args: { path: 'out.txt' },
      status: 'error',
      startedAt: 2000
    });
  });

  it('restores orphan toolResult messages when preceding assistant toolCall is absent', () => {
    const messages = [
      {
        role: 'toolResult',
        toolCallId: 'tc-orphan',
        toolName: 'grep',
        content: [{ type: 'text', text: 'match' }],
        isError: false,
        timestamp: 3000,
        durationMs: 12
      }
    ] as any;

    const restored = extractToolCallsFromMessages(messages);
    expect(restored).toEqual([
      {
        toolCallId: 'tc-orphan',
        toolName: 'grep',
        args: {},
        status: 'success',
        startedAt: 3000,
        endedAt: 3000,
        durationMs: 12,
        result: { content: [{ type: 'text', text: 'match' }] },
        isError: false
      }
    ]);
  });
});

describe('Git porcelain status parser', () => {
  it('parses branch header and changed/renamed files in a single command output', () => {
    const output = [
      '## main...origin/main [ahead 1]',
      ' M src/app.ts',
      '?? new-file.ts',
      'R  old/name.ts -> new/name.ts'
    ].join('\n');

    expect(parseGitPorcelainStatus(output)).toEqual({
      isGitRepo: true,
      branch: 'main',
      changedFiles: ['src/app.ts', 'new-file.ts', 'new/name.ts']
    });
  });

  it('handles unborn and detached HEAD headers', () => {
    expect(parseGitPorcelainStatus('## No commits yet on develop\n')).toEqual({
      isGitRepo: true,
      branch: 'develop',
      changedFiles: []
    });

    expect(parseGitPorcelainStatus('## HEAD (no branch)\n M a.txt\n')).toEqual({
      isGitRepo: true,
      branch: 'HEAD',
      changedFiles: ['a.txt']
    });
  });
});

describe('FileTreeService performance & ignore filtering', () => {
  it('detects heavy ignored path segments accurately', () => {
    expect(hasIgnoredPathSegment('node_modules/pkg/index.js')).toBe(true);
    expect(hasIgnoredPathSegment('apps/web/dist/bundle.js')).toBe(true);
    expect(hasIgnoredPathSegment('.git/objects/ab')).toBe(true);
    expect(hasIgnoredPathSegment('src/components/App.tsx')).toBe(false);
  });

  it('skips heavy ignored and gitignored directories during listAllFiles and caches results', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pi-gui-tree-test-'));
    const svc = new FileTreeService();
    try {
      await fs.writeFile(path.join(tmpDir, '.gitignore'), 'ignored-dir/\n*.log\n', 'utf8');
      await fs.mkdir(path.join(tmpDir, 'src'), { recursive: true });
      await fs.mkdir(path.join(tmpDir, 'node_modules', 'dep'), { recursive: true });
      await fs.mkdir(path.join(tmpDir, 'ignored-dir'), { recursive: true });

      await fs.writeFile(path.join(tmpDir, 'src', 'index.ts'), 'export {};\n', 'utf8');
      await fs.writeFile(path.join(tmpDir, 'debug.log'), 'log\n', 'utf8');
      await fs.writeFile(path.join(tmpDir, 'node_modules', 'dep', 'index.js'), 'module.exports = {};\n', 'utf8');
      await fs.writeFile(path.join(tmpDir, 'ignored-dir', 'secret.txt'), 'x\n', 'utf8');

      await svc.setWorkspace(tmpDir);
      const files = await svc.listAllFiles(100);
      expect(files).toContain('src/index.ts');
      expect(files).not.toContain('node_modules/dep/index.js');
      expect(files).not.toContain('ignored-dir/secret.txt');
      expect(files).not.toContain('debug.log');

      // Second call uses cache
      const cached = await svc.listAllFiles(100);
      expect(cached).toEqual(files);
    } finally {
      await svc.dispose();
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('Assistant message Markdown export', () => {
  it('formats assistant message blocks as Markdown', () => {
    const msg = {
      role: 'assistant',
      content: [
        { type: 'thinking', thinking: 'Check details' },
        { type: 'text', text: '# Summary\n\nAll done.' },
        { type: 'toolCall', id: 'tc-1', name: 'read', arguments: { path: 'README.md' } }
      ]
    } as any;

    const md = formatAssistantMessageAsMarkdown(msg);
    expect(md).toContain('<details><summary>Thinking</summary>\n\nCheck details\n\n</details>');
    expect(md).toContain('# Summary\n\nAll done.');
    expect(md).toContain('> Tool Call: `read`');
  });

  it('builds safe default filenames for Japanese, special-character, and empty session names', () => {
    expect(buildAssistantMessageFileName('設計レビュー / v1:2', 2)).toBe(
      '設計レビュー_v1_2-response-2.md'
    );
    expect(buildAssistantMessageFileName('   ', 1)).toBe('pi-session-response-1.md');
    expect(buildAssistantMessageFileName(undefined, 3)).toBe('pi-session-response-3.md');
    expect(buildAssistantMessageFileName('...', 0)).toBe('pi-session-response-1.md');
  });
});
