/**
 * @fileoverview Antigravity (`agy`) session provider (VS Code wrapper).
 */

import { AntigravityProvider, resolveAntigravityQuota } from 'sidekick-shared';
import type { SessionProvider } from '../../types/sessionProvider';
import type { QuotaState } from '../../types/dashboard';

export class AntigravitySessionProvider extends AntigravityProvider implements SessionProvider {
  getQuotaFromSession(): QuotaState | null {
    return resolveAntigravityQuota();
  }
}
