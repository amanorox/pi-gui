import { EventEmitter } from 'node:events';
import type { Readable, Writable } from 'node:stream';
import {
  isExtensionUIRequest,
  isRpcResponse,
  type PiStreamEvent,
  type RpcCommand,
  type RpcExtensionUIRequest,
  type RpcExtensionUIResponse,
  type RpcResponse
} from '@shared/rpc-types';
import { attachStrictJsonlReader, writeStrictJsonl } from './jsonl-stream';

interface PendingRequest {
  command: string;
  resolve: (data: unknown) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

export interface PiRpcClientEvents {
  event: (ev: PiStreamEvent) => void;
  extensionUIRequest: (req: RpcExtensionUIRequest) => void;
  protocolError: (message: string, rawLine?: string) => void;
}

export class PiRpcClient extends EventEmitter {
  private readonly stdin: Writable;
  private readonly detachReader: () => void;
  private readonly pending = new Map<string, PendingRequest>();
  private nextId = 1;
  private disposed = false;

  constructor(stdin: Writable, stdout: Readable) {
    super();
    this.stdin = stdin;
    this.detachReader = attachStrictJsonlReader(stdout, (line) => this.handleLine(line));
  }

  private handleLine(line: string): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch (err) {
      this.emit(
        'protocolError',
        `Failed to parse JSONL from Pi stdout: ${(err as Error).message}`,
        line.slice(0, 500)
      );
      return;
    }

    if (isRpcResponse(parsed)) {
      this.handleResponse(parsed);
      return;
    }

    if (isExtensionUIRequest(parsed)) {
      this.emit('extensionUIRequest', parsed);
      return;
    }

    if (typeof parsed === 'object' && parsed !== null && typeof (parsed as { type?: unknown }).type === 'string') {
      this.emit('event', parsed as PiStreamEvent);
      return;
    }

    this.emit('protocolError', 'Received unrecognized JSON record from Pi stdout', line.slice(0, 500));
  }

  private handleResponse(resp: RpcResponse): void {
    if (!resp.id) {
      if (!resp.success) {
        this.emit('protocolError', `Pi RPC error (${resp.command}): ${resp.error}`);
      }
      return;
    }

    const entry = this.pending.get(resp.id);
    if (!entry) {
      this.emit('protocolError', `Received response for unknown request id: ${resp.id}`);
      return;
    }

    clearTimeout(entry.timer);
    this.pending.delete(resp.id);

    if (resp.success) {
      entry.resolve('data' in resp ? resp.data : undefined);
    } else {
      entry.reject(new Error(resp.error || `RPC command '${resp.command}' failed`));
    }
  }

  async sendCommand<T = unknown>(command: RpcCommand, timeoutMs = 120_000): Promise<T> {
    if (this.disposed) {
      throw new Error('RPC client is disposed');
    }

    const id = command.id ?? `req-${this.nextId++}`;
    const payload = { ...command, id };

    const promise = new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`RPC command '${command.type}' timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      this.pending.set(id, {
        command: command.type,
        resolve: resolve as (data: unknown) => void,
        reject,
        timer
      });
    });

    try {
      await writeStrictJsonl(this.stdin, payload);
    } catch (err) {
      const entry = this.pending.get(id);
      if (entry) {
        clearTimeout(entry.timer);
        this.pending.delete(id);
      }
      throw err;
    }

    return promise;
  }

  async sendExtensionUIResponse(response: RpcExtensionUIResponse): Promise<void> {
    if (this.disposed) {
      throw new Error('RPC client is disposed');
    }
    await writeStrictJsonl(this.stdin, response);
  }

  rejectAllPending(reason: string): void {
    for (const [, entry] of this.pending) {
      clearTimeout(entry.timer);
      entry.reject(new Error(reason));
    }
    this.pending.clear();
  }

  dispose(reason = 'RPC client disposed'): void {
    if (this.disposed) return;
    this.disposed = true;
    this.detachReader();
    this.rejectAllPending(reason);
    this.removeAllListeners();
  }
}
