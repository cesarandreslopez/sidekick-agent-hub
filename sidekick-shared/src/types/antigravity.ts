/**
 * Data structures for Antigravity (`agy` / IDE / App) conversation transcripts
 * stored at `~/.gemini/antigravity[-cli]/brain/<conversation-id>/.system_generated/logs/transcript.jsonl`.
 */

export interface AntigravityTranscriptToolCall {
  id?: string;
  name: string;
  args?: Record<string, unknown>;
}

export interface AntigravityTranscriptStep {
  step_index?: number;
  source?: 'USER_EXPLICIT' | 'MODEL' | 'SYSTEM' | string;
  type?: 'USER_INPUT' | 'PLANNER_RESPONSE' | 'GENERIC' | string;
  status?: string;
  created_at?: string;
  model?: string;
  input_tokens?: number;
  cache_read_tokens?: number;
  cache_write_tokens?: number;
  output_tokens?: number;
  content?: string;
  thinking?: string;
  tool_calls?: AntigravityTranscriptToolCall[];
  truncated_fields?: string[];
}
