import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ResolvedActiveAccount } from './accountRegistry';

const mocks = vi.hoisted(() => ({
  resolveActiveClaudeAccount: vi.fn<() => ResolvedActiveAccount>(),
  resolveActiveCodexAccount: vi.fn<() => ResolvedActiveAccount>(),
  resolveActiveGeminiAccount: vi.fn<() => ResolvedActiveAccount>(),
}));

vi.mock('./accounts', () => ({
  resolveActiveClaudeAccount: mocks.resolveActiveClaudeAccount,
}));

vi.mock('./codexProfiles', () => ({
  resolveActiveCodexAccount: mocks.resolveActiveCodexAccount,
}));

vi.mock('./geminiProfiles', () => ({
  resolveActiveGeminiAccount: mocks.resolveActiveGeminiAccount,
}));

import { getActiveAccountStatus } from './accountStatus';
import { activeAccountStatusSchema } from './schemas/accountStatus';

beforeEach(() => {
  mocks.resolveActiveClaudeAccount.mockReset();
  mocks.resolveActiveCodexAccount.mockReset();
  mocks.resolveActiveGeminiAccount.mockReset().mockReturnValue({ source: 'none' });
});

describe('getActiveAccountStatus', () => {
  it('returns provider status for active Claude and Codex accounts', () => {
    mocks.resolveActiveClaudeAccount.mockReturnValue({
      email: 'claude@example.com',
      source: 'live',
    });
    mocks.resolveActiveCodexAccount.mockReturnValue({
      email: 'codex@example.com',
      label: 'Work',
      source: 'live',
    });

    expect(getActiveAccountStatus()).toEqual({
      ok: true,
      claude: {
        present: true,
        email: 'claude@example.com',
        label: 'claude@example.com',
      },
      codex: {
        present: true,
        email: 'codex@example.com',
        label: 'Work',
      },
      gemini: { present: false },
      error: undefined,
    });
  });

  it('keeps the shape stable when accounts are missing', () => {
    mocks.resolveActiveClaudeAccount.mockReturnValue({ source: 'none' });
    mocks.resolveActiveCodexAccount.mockReturnValue({ source: 'none' });

    expect(getActiveAccountStatus()).toEqual({
      ok: false,
      claude: { present: false },
      codex: { present: false },
      gemini: { present: false },
      error: undefined,
    });
  });

  it('can carry a bootstrap error while preserving account details', () => {
    mocks.resolveActiveClaudeAccount.mockReturnValue({
      email: 'claude@example.com',
      source: 'live',
    });
    mocks.resolveActiveCodexAccount.mockReturnValue({ source: 'none' });

    expect(getActiveAccountStatus('bootstrap failed')).toEqual({
      ok: true,
      claude: {
        present: true,
        email: 'claude@example.com',
        label: 'claude@example.com',
      },
      codex: { present: false },
      gemini: { present: false },
      error: 'bootstrap failed',
    });
  });

  it('returns empty provider status if a read throws', () => {
    mocks.resolveActiveClaudeAccount.mockImplementation(() => {
      throw new Error('read failed');
    });

    expect(getActiveAccountStatus()).toEqual({
      ok: false,
      claude: { present: false },
      codex: { present: false },
      gemini: { present: false },
      error: 'read failed',
    });
  });

  it('guarantees exported status is valid against the same-release schema', () => {
    mocks.resolveActiveClaudeAccount.mockReturnValue({
      registryAccountId: 'claude-registry-id',
      email: 'claude@example.com',
      source: 'live',
    });
    mocks.resolveActiveCodexAccount.mockReturnValue({ source: 'none' });

    expect(activeAccountStatusSchema.parse(getActiveAccountStatus())).toMatchObject({
      claude: { present: true, accountId: 'claude-registry-id' },
    });
  });
});
