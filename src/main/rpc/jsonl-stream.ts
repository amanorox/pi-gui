import { StringDecoder } from 'node:string_decoder';
import type { Readable, Writable } from 'node:stream';

/**
 * Strict JSONL line reader that splits ONLY on LF ('\n') and strips a trailing '\r'.
 * Never uses Node.js `readline`, which erroneously splits on Unicode U+2028 / U+2029.
 */
export function attachStrictJsonlReader(
  stream: Readable,
  onLine: (line: string) => void
): () => void {
  const decoder = new StringDecoder('utf8');
  let buffer = '';

  const processBuffer = () => {
    let idx: number;
    while ((idx = buffer.indexOf('\n')) !== -1) {
      let line = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 1);
      if (line.endsWith('\r')) {
        line = line.slice(0, -1);
      }
      if (line.length > 0) {
        onLine(line);
      }
    }
  };

  const onData = (chunk: Buffer | string) => {
    buffer += typeof chunk === 'string' ? chunk : decoder.write(chunk);
    processBuffer();
  };

  const onEnd = () => {
    buffer += decoder.end();
    processBuffer();
    let remaining = buffer;
    buffer = '';
    if (remaining.endsWith('\r')) {
      remaining = remaining.slice(0, -1);
    }
    if (remaining.length > 0) {
      onLine(remaining);
    }
  };

  stream.on('data', onData);
  stream.on('end', onEnd);

  return () => {
    stream.off('data', onData);
    stream.off('end', onEnd);
  };
}

/**
 * Serialize a record as a single LF-terminated JSON line and write with backpressure handling.
 */
export async function writeStrictJsonl(stream: Writable, record: unknown): Promise<void> {
  if (stream.destroyed || stream.writableEnded) {
    throw new Error('Cannot write to closed RPC stdin stream');
  }
  const line = `${JSON.stringify(record)}\n`;
  const ok = stream.write(line, 'utf8');
  if (!ok) {
    await new Promise<void>((resolve, reject) => {
      const onDrain = () => {
        cleanup();
        resolve();
      };
      const onError = (err: Error) => {
        cleanup();
        reject(err);
      };
      const onClose = () => {
        cleanup();
        reject(new Error('RPC stdin stream closed while waiting for drain'));
      };
      const cleanup = () => {
        stream.off('drain', onDrain);
        stream.off('error', onError);
        stream.off('close', onClose);
      };
      stream.once('drain', onDrain);
      stream.once('error', onError);
      stream.once('close', onClose);
    });
  }
}
