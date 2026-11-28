/**
 * Data structures for Gemini CLI chat recordings stored under
 * `~/.gemini/tmp/<projectHash>/chats/session-*.jsonl` and legacy `session-*.json`.
 */

export interface GeminiTokenBreakdown {
  input?: number;
  output?: number;
  cached?: number;
  thoughts?: number;
  tool?: number;
  total?: number;
}

export interface GeminiThought {
  subject?: string;
  description?: string;
  timestamp?: string;
}

export interface GeminiToolCall {
  id?: string;
  name: string;
  args?: Record<string, unknown>;
  arguments?: Record<string, unknown>;
  result?: unknown;
  output?: unknown;
  status?: string;
  timestamp?: string;
  displayName?: string;
}

export interface GeminiMessageRecord {
  id?: string;
  timestamp?: string;
  type: 'user' | 'gemini' | 'info' | 'error' | 'warning' | string;
  model?: string;
  content?: string | Array<{ text?: string; [key: string]: unknown }> | null;
  thoughts?: GeminiThought[];
  toolCalls?: GeminiToolCall[];
  tokens?: GeminiTokenBreakdown;
}

export interface GeminiSessionMetadataRecord {
  sessionId?: string;
  projectHash?: string;
  startTime?: string;
  lastUpdated?: string;
  summary?: string;
  kind?: 'main' | 'subagent' | string;
}

export interface GeminiConversationRecord extends GeminiSessionMetadataRecord {
  messages?: GeminiMessageRecord[];
}
