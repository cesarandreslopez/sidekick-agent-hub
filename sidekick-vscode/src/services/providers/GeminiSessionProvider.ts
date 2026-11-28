/**
 * @fileoverview Gemini CLI session provider (VS Code wrapper).
 */

import {
  GeminiProvider,
  appendQuotaHistorySample,
  getActiveGeminiAccount,
  resolveActiveGeminiAccount,
  resolveQuota,
} from 'sidekick-shared';
import type { SessionProvider } from '../../types/sessionProvider';
import type { QuotaState } from '../../types/dashboard';
import { getWorkspaceId } from '../../utils/workspaceId';

export class GeminiSessionProvider extends GeminiProvider implements SessionProvider {
  async getQuotaFromSession(): Promise<QuotaState | null> {
    resolveActiveGeminiAccount();
    const active = getActiveGeminiAccount();
    const quota = await resolveQuota({ providerId: 'gemini' });

    if (quota.available) {
      const workspaceId = getWorkspaceId();
      if (workspaceId) {
        void appendQuotaHistorySample({
          timestamp: quota.capturedAt ?? new Date().toISOString(),
          runtimeProvider: 'gemini',
          providerId: active?.id ?? 'default',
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
    }

    return {
      ...quota,
      accountLabel: active?.label ?? quota.accountLabel,
      accountDetail: active?.email ?? quota.accountDetail,
    };
  }
}
