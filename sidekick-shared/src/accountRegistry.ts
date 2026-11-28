import * as fs from 'fs';
import * as path from 'path';
import { getConfigDir } from './paths';
import { atomicWriteJsonSync, withFileLockSync } from './writers/atomic';
import type { AccountProviderId } from './providerIds';
import { _emitAccountsChanged } from './accountChangeSignal';

export { ACCOUNT_PROVIDER_IDS } from './providerIds';
export type { AccountProviderId } from './providerIds';

/** How a saved profile came to exist. */
export type AccountProfileOrigin = 'login' | 'manual' | 'live-sync' | 'migration';

export interface AccountIdentityMetadata {
  email?: string;
  workspaceId?: string;
  planType?: string;
  authMode?: 'chatgpt' | 'api-key' | 'oauth' | 'unknown';
  /** `live-sync` marks accounts sidekick registered from a login it observed. */
  origin?: AccountProfileOrigin;
}

export interface SavedAccountProfile {
  id: string;
  providerId: AccountProviderId;
  addedAt: string;
  label?: string;
  email?: string;
  providerAccountId?: string;
  metadata?: AccountIdentityMetadata;
}

export interface SavedAccountRegistry {
  version: 2;
  activeByProvider: Record<AccountProviderId, string | null>;
  accounts: SavedAccountProfile[];
}

/**
 * The currently active account resolved from the *live* provider auth, with the
 * saved registry used only to enrich the display label.
 *
 * - `source: 'live'`   — identity came from the provider's live auth file. This
 *   is the source of truth; `label` is filled in only when the live identity
 *   matches a saved profile.
 * - `source: 'registry'` — no usable live identity (logged out, api-key auth,
 *   unparseable token); fell back to the saved active pointer.
 * - `source: 'none'`   — neither a live identity nor a saved active account.
 */
export interface ResolvedActiveAccount {
  email?: string;
  label?: string;
  providerAccountId?: string;
  /** Stable Sidekick registry ID used by cache/history stores. */
  registryAccountId?: string;
  source: 'live' | 'registry' | 'none';
}

interface LegacyAccountEntry {
  uuid: string;
  email: string;
  label?: string;
  addedAt: string;
}

interface LegacyAccountRegistry {
  version: 1;
  activeAccountUuid: string | null;
  accounts: LegacyAccountEntry[];
}

export function getAccountsDir(): string {
  return path.join(getConfigDir(), 'accounts');
}

function getRegistryPath(): string {
  return path.join(getAccountsDir(), 'accounts.json');
}

function getRegistryLockPath(): string {
  return getRegistryPath() + '.lock';
}

function ensureAccountsDir(): void {
  fs.mkdirSync(getAccountsDir(), { recursive: true, mode: 0o700 });
}

interface RegistryWriteOptions {
  /**
   * Skip the local change notification. Only for writes that change no
   * observable account state, such as re-pointing the active pointer at the
   * profile that already matches the live login (self-heal): a read path
   * must not wake every subscriber.
   */
  silent?: boolean;
}

function writeRegistryUnlocked(
  registry: SavedAccountRegistry,
  options: RegistryWriteOptions = {},
): void {
  atomicWriteJsonSync(getRegistryPath(), normalizeRegistry(registry));
  if (!options.silent) _emitAccountsChanged('local');
}

/**
 * Run `operation` while holding the registry lock. For callers that need a
 * read-modify-write across several steps (the legacy Claude facade's
 * add/remove); inside it use the `*Unlocked` writers, never the locking ones:
 * the lock is not re-entrant.
 */
export function withSavedAccountRegistryLock<T>(operation: () => T): T {
  ensureAccountsDir();
  return withFileLockSync(getRegistryLockPath(), operation);
}

/**
 * Serializes registry read-modify-write cycles across processes. Without the
 * lock, two concurrent mutators (CLI, editor extension, external consumers)
 * read the same base state and the second write silently drops the first
 * mutation. Lock ordering: callers that also hold a provider auth-swap lock
 * take that lock first and this one inside it, never the reverse.
 */
function mutateSavedAccountRegistry(
  mutator: (registry: SavedAccountRegistry) => SavedAccountRegistry,
  options: RegistryWriteOptions = {},
): SavedAccountRegistry {
  return withSavedAccountRegistryLock(() => mutateSavedAccountRegistryUnlocked(mutator, options));
}

function mutateSavedAccountRegistryUnlocked(
  mutator: (registry: SavedAccountRegistry) => SavedAccountRegistry,
  options: RegistryWriteOptions = {},
): SavedAccountRegistry {
  const next = mutator(readSavedAccountRegistry() ?? createEmptyRegistry());
  writeRegistryUnlocked(next, options);
  return next;
}

function createEmptyRegistry(): SavedAccountRegistry {
  return {
    version: 2,
    activeByProvider: {
      'claude-code': null,
      codex: null,
      gemini: null,
    },
    accounts: [],
  };
}

function normalizeRegistry(registry: Partial<SavedAccountRegistry>): SavedAccountRegistry {
  const normalized = createEmptyRegistry();
  normalized.activeByProvider['claude-code'] = registry.activeByProvider?.['claude-code'] ?? null;
  normalized.activeByProvider.codex = registry.activeByProvider?.codex ?? null;
  normalized.activeByProvider.gemini = registry.activeByProvider?.gemini ?? null;
  normalized.accounts = Array.isArray(registry.accounts)
    ? registry.accounts
        .filter(
          (account): account is SavedAccountProfile =>
            !!account &&
            (account.providerId === 'claude-code' ||
              account.providerId === 'codex' ||
              account.providerId === 'gemini') &&
            typeof account.id === 'string' &&
            typeof account.addedAt === 'string',
        )
        .map((account) => ({
          ...account,
          label: account.label || undefined,
          email: account.email || undefined,
          providerAccountId: account.providerAccountId || undefined,
          metadata: account.metadata
            ? {
                email: account.metadata.email || undefined,
                workspaceId: account.metadata.workspaceId || undefined,
                planType: account.metadata.planType || undefined,
                authMode: account.metadata.authMode || undefined,
                origin: account.metadata.origin || undefined,
              }
            : undefined,
        }))
    : [];
  return normalized;
}

function migrateLegacyRegistry(legacy: LegacyAccountRegistry): SavedAccountRegistry {
  return {
    version: 2,
    activeByProvider: {
      'claude-code': legacy.activeAccountUuid,
      codex: null,
      gemini: null,
    },
    accounts: legacy.accounts.map((account) => ({
      id: account.uuid,
      providerId: 'claude-code' as const,
      providerAccountId: account.uuid,
      email: account.email,
      label: account.label,
      addedAt: account.addedAt,
      metadata: {
        email: account.email,
      },
    })),
  };
}

export function readSavedAccountRegistry(): SavedAccountRegistry | null {
  try {
    const content = fs.readFileSync(getRegistryPath(), 'utf8');
    const parsed = JSON.parse(content) as Partial<SavedAccountRegistry> | LegacyAccountRegistry;

    if (parsed?.version === 2) {
      return normalizeRegistry(parsed as Partial<SavedAccountRegistry>);
    }

    if (parsed?.version === 1 && Array.isArray(parsed.accounts)) {
      return migrateLegacyRegistry(parsed as LegacyAccountRegistry);
    }

    return null;
  } catch {
    return null;
  }
}

export function writeSavedAccountRegistry(registry: SavedAccountRegistry): void {
  ensureAccountsDir();
  withFileLockSync(getRegistryLockPath(), () => writeRegistryUnlocked(registry));
}

export function listSavedAccountProfiles(providerId?: AccountProviderId): SavedAccountProfile[] {
  const registry = readSavedAccountRegistry();
  if (!registry) return [];
  return providerId
    ? registry.accounts.filter((account) => account.providerId === providerId)
    : registry.accounts;
}

export function getActiveSavedAccount(providerId: AccountProviderId): SavedAccountProfile | null {
  const registry = readSavedAccountRegistry();
  if (!registry) return null;
  const activeId = registry.activeByProvider[providerId];
  if (!activeId) return null;
  return (
    registry.accounts.find(
      (account) => account.providerId === providerId && account.id === activeId,
    ) ?? null
  );
}

export function upsertSavedAccountProfile(profile: SavedAccountProfile): SavedAccountRegistry {
  return mutateSavedAccountRegistry(upsertProfile(profile));
}

export function setActiveSavedAccount(
  providerId: AccountProviderId,
  accountId: string | null,
  options: RegistryWriteOptions = {},
): SavedAccountRegistry {
  return mutateSavedAccountRegistry(setActive(providerId, accountId), options);
}

function setActive(
  providerId: AccountProviderId,
  accountId: string | null,
): (registry: SavedAccountRegistry) => SavedAccountRegistry {
  return (registry) => {
    registry.activeByProvider[providerId] = accountId;
    return registry;
  };
}

function upsertProfile(
  profile: SavedAccountProfile,
): (registry: SavedAccountRegistry) => SavedAccountRegistry {
  return (registry) => {
    const index = registry.accounts.findIndex(
      (account) => account.providerId === profile.providerId && account.id === profile.id,
    );
    if (index >= 0) {
      registry.accounts[index] = profile;
    } else {
      registry.accounts.push(profile);
    }
    return registry;
  };
}

/** {@link upsertSavedAccountProfile} for callers already inside {@link withSavedAccountRegistryLock}. */
export function upsertSavedAccountProfileUnlocked(
  profile: SavedAccountProfile,
): SavedAccountRegistry {
  return mutateSavedAccountRegistryUnlocked(upsertProfile(profile));
}

/** {@link setActiveSavedAccount} for callers already inside {@link withSavedAccountRegistryLock}. */
export function setActiveSavedAccountUnlocked(
  providerId: AccountProviderId,
  accountId: string | null,
  options: RegistryWriteOptions = {},
): SavedAccountRegistry {
  return mutateSavedAccountRegistryUnlocked(setActive(providerId, accountId), options);
}

function replaceProfiles(
  providerId: AccountProviderId,
  accounts: SavedAccountProfile[],
  activeId: string | null,
): (registry: SavedAccountRegistry) => SavedAccountRegistry {
  return (registry) => {
    registry.accounts = registry.accounts
      .filter((account) => account.providerId !== providerId)
      .concat(accounts);
    registry.activeByProvider[providerId] = activeId;
    return registry;
  };
}

export function replaceSavedAccountProfiles(
  providerId: AccountProviderId,
  accounts: SavedAccountProfile[],
  activeId: string | null,
): SavedAccountRegistry {
  return mutateSavedAccountRegistry(replaceProfiles(providerId, accounts, activeId));
}

/**
 * Same as {@link replaceSavedAccountProfiles} without taking the registry
 * lock: for callers already inside {@link withSavedAccountRegistryLock}.
 */
export function replaceSavedAccountProfilesUnlocked(
  providerId: AccountProviderId,
  accounts: SavedAccountProfile[],
  activeId: string | null,
): SavedAccountRegistry {
  return mutateSavedAccountRegistryUnlocked(replaceProfiles(providerId, accounts, activeId));
}

export function removeSavedAccountProfile(
  providerId: AccountProviderId,
  accountId: string,
): SavedAccountProfile | null {
  ensureAccountsDir();
  return withFileLockSync(getRegistryLockPath(), () =>
    removeSavedAccountProfileUnlocked(providerId, accountId),
  );
}

/** {@link removeSavedAccountProfile} for callers already inside {@link withSavedAccountRegistryLock}. */
export function removeSavedAccountProfileUnlocked(
  providerId: AccountProviderId,
  accountId: string,
): SavedAccountProfile | null {
  const registry = readSavedAccountRegistry();
  if (!registry) return null;

  const index = registry.accounts.findIndex(
    (account) => account.providerId === providerId && account.id === accountId,
  );
  if (index === -1) return null;

  const [removed] = registry.accounts.splice(index, 1);
  if (registry.activeByProvider[providerId] === accountId) {
    registry.activeByProvider[providerId] =
      registry.accounts.find((account) => account.providerId === providerId)?.id ?? null;
  }
  writeRegistryUnlocked(registry);
  return removed;
}
