/**
 * Polling watcher for Gemini CLI subscription quota.
 *
 * Stays dormant (zero network calls) when no Gemini OAuth credentials exist
 * and wakes on `onAccountsChanged` or manual `refreshNow()`.
 */

import { onAccountsChanged, type AccountsChangedEvent } from './accountChanges';
import { hasGeminiOauthCredentials } from './geminiCredentials';
import {
  enrichGeminiQuota,
  resolveGeminiQuota,
  type GeminiQuotaResolveOptions,
} from './geminiQuota';
import type { ProviderQuotaState } from './providerQuota';
import type { Disposable } from './quotaPoller';
import { describeQuotaFailure } from './quotaPresentation';

const DEFAULT_POLL_INTERVAL_MS = 300_000;

export interface GeminiQuotaWatcherOptions extends GeminiQuotaResolveOptions {
  pollIntervalMs?: number;
  hasCredentials?: () => boolean;
  resolveQuota?: (options?: GeminiQuotaResolveOptions) => Promise<ProviderQuotaState<'gemini'>>;
  subscribeAccountsChanged?: (listener: (event: AccountsChangedEvent) => void) => Disposable;
}

export class GeminiQuotaWatcher implements Disposable {
  private readonly pollIntervalMs: number;
  private readonly hasCredentials: () => boolean;
  private readonly resolveFn: (
    options?: GeminiQuotaResolveOptions,
  ) => Promise<ProviderQuotaState<'gemini'>>;
  private readonly subscribeAccountsChanged: (
    listener: (event: AccountsChangedEvent) => void,
  ) => Disposable;
  private readonly resolveOptions: GeminiQuotaResolveOptions;
  private readonly listeners: Array<(state: ProviderQuotaState<'gemini'>) => void> = [];

  private timer: ReturnType<typeof setTimeout> | undefined;
  private accountSub: Disposable | null = null;
  private running = false;
  private inFlight = false;
  private latest: ProviderQuotaState<'gemini'> | null = null;

  constructor(options: GeminiQuotaWatcherOptions = {}) {
    this.pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
    this.hasCredentials = options.hasCredentials ?? (() => hasGeminiOauthCredentials(options));
    this.resolveFn = options.resolveQuota ?? resolveGeminiQuota;
    this.subscribeAccountsChanged = options.subscribeAccountsChanged ?? onAccountsChanged;
    this.resolveOptions = options;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.accountSub ??= this.subscribeAccountsChanged(() => {
      void this.refreshNow();
    });
    void this.refreshNow();
  }

  stop(): void {
    if (!this.running) return;
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
    this.accountSub?.dispose();
    this.accountSub = null;
  }

  onUpdate(cb: (state: ProviderQuotaState<'gemini'>) => void): Disposable {
    this.listeners.push(cb);
    return {
      dispose: () => {
        const index = this.listeners.indexOf(cb);
        if (index >= 0) this.listeners.splice(index, 1);
      },
    };
  }

  onQuotaUpdate(cb: (state: ProviderQuotaState<'gemini'>) => void): Disposable {
    return this.onUpdate(cb);
  }

  getLatest(): ProviderQuotaState<'gemini'> | null {
    return this.latest;
  }

  async refreshNow(): Promise<ProviderQuotaState<'gemini'> | null> {
    if (this.inFlight) return this.latest;
    if (!this.hasCredentials()) {
      this.scheduleNext();
      return null;
    }

    this.inFlight = true;
    try {
      const state = await this.resolveFn(this.resolveOptions);
      const enriched = enrichGeminiQuota(state);
      const withFailure: ProviderQuotaState<'gemini'> = {
        ...enriched,
        failure: enriched.failure ?? describeQuotaFailure(enriched),
      };
      this.latest = withFailure;
      for (const listener of this.listeners) {
        try {
          listener(withFailure);
        } catch {
          // Listener errors must not break polling.
        }
      }
      return withFailure;
    } finally {
      this.inFlight = false;
      this.scheduleNext();
    }
  }

  private scheduleNext(): void {
    if (!this.running) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      void this.refreshNow();
    }, this.pollIntervalMs);
    this.timer.unref?.();
  }

  dispose(): void {
    this.stop();
    this.listeners.splice(0, this.listeners.length);
  }
}
