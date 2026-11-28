/**
 * @fileoverview VS Code adapter for shared provider auto-detection.
 *
 * Filesystem heuristics live in sidekick-shared so the extension and CLI cannot
 * drift on platform paths, rotated Codex databases, or activity ordering.
 */

import * as vscode from 'vscode';
import {
  detectProvider as detectSharedProvider,
  getAllDetectedProviders,
  type ProviderId,
} from 'sidekick-shared';
import { ClaudeCodeSessionProvider } from './ClaudeCodeSessionProvider';
import { OpenCodeSessionProvider } from './OpenCodeSessionProvider';
import { CodexSessionProvider } from './CodexSessionProvider';
import { GeminiSessionProvider } from './GeminiSessionProvider';
import { AntigravitySessionProvider } from './AntigravitySessionProvider';
import type { SessionProvider } from '../../types/sessionProvider';
import type { InferenceProviderId } from '../../types/inferenceProvider';
import { log } from '../Logger';

function createSessionProvider(providerId: ProviderId): SessionProvider {
  switch (providerId) {
    case 'opencode':
      return new OpenCodeSessionProvider();
    case 'codex':
      // Codex compresses older rollouts (`.jsonl.zst`); read them too.
      return new CodexSessionProvider({ includeCompressedRollouts: true });
    case 'gemini':
      return new GeminiSessionProvider();
    case 'antigravity':
      return new AntigravitySessionProvider();
    case 'claude-code':
    default:
      return new ClaudeCodeSessionProvider();
  }
}

function configuredProvider(value: string): ProviderId | 'auto' {
  return value === 'claude-code' ||
    value === 'opencode' ||
    value === 'codex' ||
    value === 'gemini' ||
    value === 'antigravity'
    ? value
    : 'auto';
}

/** Resolves the configured or most recently active session provider. */
export function detectProvider(): SessionProvider {
  const preference = configuredProvider(
    vscode.workspace.getConfiguration('sidekick').get<string>('sessionProvider', 'auto'),
  );
  const providerId = detectSharedProvider(preference);
  log(
    `Session provider: ${providerId}${preference === 'auto' ? ' (shared auto-detection)' : ' (configured)'}`,
  );
  return createSessionProvider(providerId);
}

/** Maps shared session-provider detection to the equivalent inference provider. */
export function detectInferenceProvider(): InferenceProviderId {
  const providerId = detectSharedProvider('auto');
  let inferenceProvider: InferenceProviderId;
  if (providerId === 'claude-code') {
    inferenceProvider = 'claude-max';
  } else if (providerId === 'opencode' || providerId === 'codex') {
    inferenceProvider = providerId;
  } else {
    // Gemini CLI and Antigravity are session/quota-only in 0.34.0; fall back to
    // the first detected inference-capable provider, or claude-max.
    const detected = getAllDetectedProviders();
    const fallback = detected.find(
      (id): id is 'claude-code' | 'opencode' | 'codex' =>
        id === 'claude-code' || id === 'opencode' || id === 'codex',
    );
    inferenceProvider = fallback === 'opencode' || fallback === 'codex' ? fallback : 'claude-max';
  }
  log(`Inference provider auto-detect: ${inferenceProvider} (shared auto-detection)`);
  return inferenceProvider;
}
