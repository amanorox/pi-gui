import type {
  JsonAgentSessionEvent,
  RpcCommand,
  RpcExtensionUIRequest,
  RpcExtensionUIResponse,
  RpcResponse,
  RpcSessionState,
  SessionStats,
  SessionEntry,
  SessionTreeNode,
  CompactionResult,
  SourceInfo
} from '@earendil-works/pi-coding-agent';
import type { AgentMessage, ThinkingLevel } from '@earendil-works/pi-agent-core';
import type { ImageContent, Model } from '@earendil-works/pi-ai';

export type RpcCommandType = RpcCommand['type'];

export interface RpcSlashCommand {
  name: string;
  description?: string;
  source: 'extension' | 'prompt' | 'skill';
  sourceInfo?: SourceInfo;
}

export type {
  AgentMessage,
  CompactionResult,
  ImageContent,
  JsonAgentSessionEvent,
  Model,
  RpcCommand,
  RpcExtensionUIRequest,
  RpcExtensionUIResponse,
  RpcResponse,
  RpcSessionState,
  SessionEntry,
  SessionStats,
  SessionTreeNode,
  ThinkingLevel
};

/**
 * RPC-specific session events that may arrive on stdout alongside JsonAgentSessionEvent
 */
export interface RpcBashExecutionUpdateEvent {
  type: 'bash_execution_update';
  id?: string;
  delta: string;
}

export interface RpcExtensionErrorEvent {
  type: 'extension_error';
  extensionPath: string;
  event: string;
  error: string;
}

export interface RpcQueueUpdateEvent {
  type: 'queue_update';
  steering: string[];
  followUp: string[];
}

export interface RpcAgentSettledEvent {
  type: 'agent_settled';
  aborted: boolean;
}

export interface RpcSessionInfoChangedEvent {
  type: 'session_info_changed';
  name?: string;
}

export interface RpcThinkingLevelChangedEvent {
  type: 'thinking_level_changed';
  level: ThinkingLevel;
}

export type PiStreamEvent =
  | JsonAgentSessionEvent
  | RpcBashExecutionUpdateEvent
  | RpcExtensionErrorEvent
  | RpcQueueUpdateEvent
  | RpcAgentSettledEvent
  | RpcSessionInfoChangedEvent
  | RpcThinkingLevelChangedEvent;

export type PiStdoutRecord = RpcResponse | RpcExtensionUIRequest | PiStreamEvent;

export function isRpcResponse(record: unknown): record is RpcResponse {
  return (
    typeof record === 'object' &&
    record !== null &&
    (record as Record<string, unknown>).type === 'response'
  );
}

export function isExtensionUIRequest(record: unknown): record is RpcExtensionUIRequest {
  return (
    typeof record === 'object' &&
    record !== null &&
    (record as Record<string, unknown>).type === 'extension_ui_request'
  );
}

export function isDialogUIRequest(
  req: RpcExtensionUIRequest
): req is Extract<RpcExtensionUIRequest, { method: 'select' | 'confirm' | 'input' | 'editor' }> {
  return (
    req.method === 'select' ||
    req.method === 'confirm' ||
    req.method === 'input' ||
    req.method === 'editor'
  );
}
