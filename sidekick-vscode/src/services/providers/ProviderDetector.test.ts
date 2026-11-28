import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  detectSharedProvider: vi.fn(),
  getAllDetectedProviders: vi.fn<() => string[]>(() => []),
  preference: 'auto',
}));

vi.mock('sidekick-shared', () => ({
  detectProvider: mocks.detectSharedProvider,
  getAllDetectedProviders: mocks.getAllDetectedProviders,
}));

vi.mock('vscode', () => ({
  workspace: {
    getConfiguration: () => ({ get: () => mocks.preference }),
  },
}));

vi.mock('./ClaudeCodeSessionProvider', () => ({
  ClaudeCodeSessionProvider: class ClaudeCodeSessionProvider {},
}));
vi.mock('./OpenCodeSessionProvider', () => ({
  OpenCodeSessionProvider: class OpenCodeSessionProvider {},
}));
vi.mock('./CodexSessionProvider', () => ({
  CodexSessionProvider: class CodexSessionProvider {},
}));
vi.mock('./GeminiSessionProvider', () => ({
  GeminiSessionProvider: class GeminiSessionProvider {},
}));
vi.mock('./AntigravitySessionProvider', () => ({
  AntigravitySessionProvider: class AntigravitySessionProvider {},
}));
vi.mock('../Logger', () => ({ log: vi.fn() }));

import { detectInferenceProvider, detectProvider } from './ProviderDetector';

describe('ProviderDetector', () => {
  beforeEach(() => {
    mocks.preference = 'auto';
    mocks.detectSharedProvider.mockReset();
    mocks.getAllDetectedProviders.mockReset().mockReturnValue([]);
  });

  it('delegates configured and automatic session detection to sidekick-shared', () => {
    mocks.preference = 'opencode';
    mocks.detectSharedProvider.mockReturnValue('opencode');

    expect(detectProvider().constructor.name).toBe('OpenCodeSessionProvider');
    expect(mocks.detectSharedProvider).toHaveBeenCalledWith('opencode');
  });

  it('creates GeminiSessionProvider and AntigravitySessionProvider when configured', () => {
    mocks.preference = 'gemini';
    mocks.detectSharedProvider.mockReturnValue('gemini');
    expect(detectProvider().constructor.name).toBe('GeminiSessionProvider');

    mocks.preference = 'antigravity';
    mocks.detectSharedProvider.mockReturnValue('antigravity');
    expect(detectProvider().constructor.name).toBe('AntigravitySessionProvider');
  });

  it('maps the shared Claude provider to Claude Max inference', () => {
    mocks.detectSharedProvider.mockReturnValue('claude-code');

    expect(detectInferenceProvider()).toBe('claude-max');
    expect(mocks.detectSharedProvider).toHaveBeenCalledWith('auto');
  });

  it('skips gemini and antigravity when auto-detecting an inference provider', () => {
    mocks.detectSharedProvider.mockReturnValue('gemini');
    mocks.getAllDetectedProviders.mockReturnValue(['gemini', 'codex']);
    expect(detectInferenceProvider()).toBe('codex');

    mocks.detectSharedProvider.mockReturnValue('antigravity');
    mocks.getAllDetectedProviders.mockReturnValue(['antigravity']);
    expect(detectInferenceProvider()).toBe('claude-max');
  });
});
