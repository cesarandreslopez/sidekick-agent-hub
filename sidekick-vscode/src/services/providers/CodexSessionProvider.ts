/**
 * @fileoverview Codex CLI session provider (VS Code wrapper).
 */

import { CodexProvider, appendQuotaHistorySample, quotaFromCodexRateLimits } from 'sidekick-shared';
import type { SessionProvider } from '../../types/sessionProvider';
import type { QuotaState } from '../../types/dashboard';
import { getWorkspaceId } from '../../utils/workspaceId';

export class CodexSessionProvider extends CodexProvider implements SessionProvider {
  private lastQuotaFingerprint: string | null = null;
  private lastQuota: QuotaState | null = null;

  getQuotaFromSession(): QuotaState | null {
    const rateLimits = this.getLastRateLimits();
    const fingerprint = JSON.stringify(rateLimits);
    if (fingerprint === this.lastQuotaFingerprint && this.lastQuota) return this.lastQuota;
    const quota = quotaFromCodexRateLimits(rateLimits);
    if (!quota) return null;

    // A shared rollout directory outlives a login. Record workspace history
    // without assigning the event or a different account's credits to a login.
    const workspaceId = getWorkspaceId();
    if (workspaceId) {
      void appendQuotaHistorySample({
        timestamp: quota.capturedAt ?? new Date().toISOString(),
        runtimeProvider: 'codex',
        providerId: 'unattributed',
        workspaceId,
        fiveHour: {
          utilization: quota.fiveHour.utilization,
          resetsAt: quota.fiveHour.resetsAt,
        },
        sevenDay: {
          utilization: quota.sevenDay.utilization,
          resetsAt: quota.sevenDay.resetsAt,
        },
        available: quota.available,
        error: quota.error,
        source: quota.source,
        stale: quota.stale,
      }).catch(() => {
        // History append must not poison the session quota path.
      });
    }
    this.lastQuotaFingerprint = fingerprint;
    this.lastQuota = quota;
    return this.lastQuota;
  }
}
