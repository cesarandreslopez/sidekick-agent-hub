/**
 * Quota poller with exponential backoff and cached fallback.
 *
 * Wraps fetchQuota() with automatic polling, retry logic,
 * and cached state for transient failures.
 *
 * @module quotaPoller
 */

import { fetchQuota } from './quota';
import type { ClaudePlanInfo, QuotaState } from './quota';
import { onAccountsChanged, type AccountsChangedEvent } from './accountChanges';

/** Disposable subscription handle. */
export interface Disposable {
  dispose(): void;
}

/** Options for QuotaPoller construction. */
/** Credential fields the poller reads when `getAccessToken` returns a record. */
export interface QuotaPollerCredentials extends ClaudePlanInfo {
  accessToken: string;
  /**
   * Organization of the same login (`oauthAccount.organizationUuid`, see
   * `readLiveClaudeOrganizationUuid()`). When set, plans with usage credits also
   * get their prepaid balance in `extraUsage.balance`.
   */
  organizationUuid?: string | null;
}

export interface QuotaPollerOptions {
  /** Polling interval when actively monitored (ms). Default: 60_000 (1 minute). */
  activeIntervalMs?: number;
  /** Polling interval when idle (ms). Default: 300_000 (5 minutes). */
  idleIntervalMs?: number;
  /** Maximum backoff delay for retries (ms). Default: 120_000 (2 minutes). */
  maxBackoffMs?: number;
  /**
   * Returns the current access token, or the credentials record itself so the
   * poller can also stamp the subscription plan (`planLabel`, e.g. `Ultra`).
   * Called before each fetch.
   */
  getAccessToken: () => Promise<string | QuotaPollerCredentials | null | undefined>;
  getIdentity?: () => string | undefined;
  /** Optional cheap account-presence check performed before credential access. */
  hasAccount?: () => boolean | Promise<boolean>;
  /** Override the process-wide login/logout signal (primarily for embedded hosts/tests). */
  subscribeAccountsChanged?: (listener: (event: AccountsChangedEvent) => void) => Disposable;
}

/**
 * Polls Claude Max quota usage with exponential backoff on transient errors,
 * cached fallback, and configurable active/idle intervals.
 *
 * @example
 * ```typescript
 * const poller = new QuotaPoller({
 *   getAccessToken: async () => readClaudeMaxAccessTokenSync()!,
 *   activeIntervalMs: 30_000,
 * });
 *
 * poller.onUpdate(state => {
 *   console.log(`5h: ${state.fiveHour.utilization}%`);
 * });
 *
 * poller.start();
 * // later...
 * poller.stop();
 * ```
 */
export class QuotaPoller {
  private generation = 0;
  private identity?: string;
  private readonly getIdentity?: () => string | undefined;
  private readonly activeIntervalMs: number;
  private readonly idleIntervalMs: number;
  private readonly maxBackoffMs: number;
  private readonly getAccessToken: QuotaPollerOptions['getAccessToken'];
  private readonly hasAccount?: () => boolean | Promise<boolean>;
  private readonly subscribeAccountsChanged: NonNullable<
    QuotaPollerOptions['subscribeAccountsChanged']
  >;

  private timer: ReturnType<typeof setTimeout> | null = null;
  private listeners: Array<(state: QuotaState) => void> = [];
  private latest: QuotaState | null = null;
  private isActive = false;
  private consecutiveFailures = 0;
  private stopped = false;
  private polling = false;
  private pendingWake = false;
  private dormant = false;
  private accountSubscription: Disposable | null = null;

  constructor(options: QuotaPollerOptions) {
    this.getIdentity = options.getIdentity;
    this.activeIntervalMs = options.activeIntervalMs ?? 60_000;
    this.idleIntervalMs = options.idleIntervalMs ?? 300_000;
    this.maxBackoffMs = options.maxBackoffMs ?? 120_000;
    this.getAccessToken = options.getAccessToken;
    this.hasAccount = options.hasAccount;
    this.subscribeAccountsChanged = options.subscribeAccountsChanged ?? onAccountsChanged;
  }

  /**
   * Starts polling. First poll is immediate.
   */
  start(): void {
    this.stopped = false;
    this.isActive = true;
    this.accountSubscription ??= this.subscribeAccountsChanged(() => {
      this.generation++;
      this.latest = null;
      this.consecutiveFailures = 0;
      this.wake();
    });
    this.wake();
  }

  /**
   * Stops polling and clears timers.
   */
  stop(): void {
    this.stopped = true;
    this.generation++;
    this.latest = null;
    this.dormant = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.accountSubscription?.dispose();
    this.accountSubscription = null;
  }

  /**
   * Switches to active polling interval.
   */
  setActive(): void {
    this.isActive = true;
  }

  /**
   * Switches to idle polling interval.
   */
  setIdle(): void {
    this.isActive = false;
  }

  /**
   * Registers a callback for quota state updates.
   *
   * @param cb - Called with the latest QuotaState after each successful or cached poll
   * @returns Disposable to unsubscribe
   */
  onUpdate(cb: (state: QuotaState) => void): Disposable {
    this.listeners.push(cb);
    return {
      dispose: () => {
        const idx = this.listeners.indexOf(cb);
        if (idx >= 0) this.listeners.splice(idx, 1);
      },
    };
  }

  /**
   * Returns the most recent quota state, or null if never fetched.
   */
  getLatest(): QuotaState | null {
    return this.latest;
  }

  private async poll(): Promise<void> {
    if (this.stopped) return;
    if (this.polling) {
      this.pendingWake = true;
      return;
    }
    this.polling = true;
    this.pendingWake = false;
    this.dormant = false;
    const generation = this.generation;
    let nextDelayOverride: number | undefined;
    let identity: string | undefined;
    const current = () => generation === this.generation && identity === this.getIdentity?.();
    try {
      identity = this.getIdentity?.();
      if (identity !== this.identity) {
        this.latest = null;
        this.identity = identity;
        this.consecutiveFailures = 0;
      }
      if (this.hasAccount && !(await this.hasAccount())) {
        this.dormant = true;
        return;
      }
      const credentials = await this.getAccessToken();
      if (!current()) return;
      const token = typeof credentials === 'string' ? credentials : credentials?.accessToken;
      if (!token) {
        if (this.hasAccount) {
          // The account exists but its token was unreadable (locked keychain,
          // transient credential I/O). That never changes the account
          // fingerprint, so no wake would arrive — retry at the idle cadence
          // instead of parking forever.
          nextDelayOverride = this.idleIntervalMs;
        } else {
          // Without a hasAccount probe, a missing token is the no-account
          // signal; the account-change subscription wakes the poller on login.
          this.dormant = true;
        }
        return;
      }
      const record = typeof credentials === 'object' && credentials !== null ? credentials : null;
      const state = await fetchQuota(token, {
        plan: record,
        organizationUuid: record?.organizationUuid ?? null,
      });

      if (!current()) return;
      if (state.available) {
        state.capturedAt ??= new Date().toISOString();
        this.latest = state;
        this.consecutiveFailures = 0;
        this.notify(state);
      } else if (state.failureKind === 'auth') {
        // Keep polling at the idle cadence so signing in again recovers
        // without an extension/CLI restart.
        this.latest = state;
        this.notify(state);
        this.consecutiveFailures = 0;
        nextDelayOverride = this.idleIntervalMs;
        return;
      } else {
        // Transient error: increment backoff, use cached state
        this.consecutiveFailures++;
        if (state.retryAfterMs)
          nextDelayOverride = Math.max(
            state.retryAfterMs,
            this.isActive ? this.activeIntervalMs : this.idleIntervalMs,
          );
        if (this.latest?.available) {
          // Serve cached value with the error info attached
          const cached: QuotaState = {
            ...this.latest,
            source: 'cache',
            stale: true,
            retryAfterMs: state.retryAfterMs,
            error: state.error,
            failureKind: state.failureKind,
          };
          this.notify(cached);
        } else {
          this.notify(state);
        }
      }
    } catch (error) {
      try {
        if (!current()) return;
      } catch {
        this.latest = null;
        return;
      }
      this.consecutiveFailures++;
      const state: QuotaState = {
        fiveHour: { utilization: 0, resetsAt: '' },
        sevenDay: { utilization: 0, resetsAt: '' },
        available: false,
        error: error instanceof Error ? error.message : String(error),
        failureKind: 'auth',
      };
      this.latest = state;
      this.notify(state);
    } finally {
      this.polling = false;
      if (this.pendingWake) {
        this.pendingWake = false;
        void this.poll();
      } else if (!this.dormant) {
        this.scheduleNext(nextDelayOverride);
      }
    }
  }

  private wake(): void {
    if (this.stopped) return;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.polling) {
      this.pendingWake = true;
      return;
    }
    void this.poll();
  }

  private scheduleNext(overrideMs?: number): void {
    if (this.stopped) return;

    const baseInterval = this.isActive ? this.activeIntervalMs : this.idleIntervalMs;
    const backoff = Math.min(
      baseInterval * Math.pow(2, this.consecutiveFailures),
      Math.max(this.maxBackoffMs, baseInterval),
    );
    const delay = overrideMs ?? (this.consecutiveFailures > 0 ? backoff : baseInterval);

    this.timer = setTimeout(() => void this.poll(), delay);
  }

  private notify(state: QuotaState): void {
    for (const cb of this.listeners) {
      try {
        cb(state);
      } catch {
        // Listener errors should not break the poller
      }
    }
  }
}
