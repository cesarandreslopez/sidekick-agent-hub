/**
 * Runs a provider sign-in inside a VS Code terminal and finalizes the saved
 * profile once the isolated home authenticates. One code path for both
 * providers: begin → poll status → finalize, cancellable from the progress
 * notification or by closing the terminal. A run that ends without a saved
 * login (cancelled, timed out, window closing) closes its terminal and
 * discards the temporary home, so the CLI cannot finish a login nobody will
 * finalize and its Keychain item never outlives the run.
 */

import * as vscode from 'vscode';
import {
  beginAccountLogin,
  discardAccountLogin,
  finalizeAccountLoginAsync,
  getAccountLoginStatusAsync,
} from 'sidekick-shared';
import type { AccountManagerResult, AccountProviderId } from 'sidekick-shared';
import { logError } from './Logger';

export interface AccountLoginRunOptions {
  /** Re-authenticate this saved profile instead of creating a new one. */
  existingAccountId?: string;
  /** Activate the account after a successful login (default true). */
  activate?: boolean;
  timeoutMs?: number;
  pollIntervalMs?: number;
}

export interface AccountLoginRunResult {
  outcome: 'saved' | 'cancelled' | 'timeout' | 'failed';
  result?: AccountManagerResult;
  error?: string;
}

const PROVIDER_LABELS: Record<AccountProviderId, string> = {
  'claude-code': 'Claude',
  codex: 'Codex',
  gemini: 'Gemini CLI',
};

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function powershellQuote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function cmdQuote(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

export type ShellFamily = 'posix' | 'powershell' | 'cmd';

/**
 * Which quoting the terminal's default shell expects. On Windows the default
 * profile may be PowerShell, cmd.exe, or a POSIX shell such as Git Bash.
 */
export function detectShellFamily(platform: NodeJS.Platform, shellPath?: string): ShellFamily {
  if (platform !== 'win32') return 'posix';
  const base = (shellPath ?? '').split(/[\\/]/).pop()?.toLowerCase() ?? '';
  if (base === 'cmd.exe' || base === 'cmd') return 'cmd';
  if (/^(bash|sh|zsh|fish)(\.exe)?$/.test(base)) return 'posix';
  return 'powershell';
}

/** Quote a command line for the terminal's shell family. */
export function quoteCommandLine(
  command: string,
  args: string[],
  platform: NodeJS.Platform,
  shellPath?: string,
): string {
  const family = detectShellFamily(platform, shellPath);
  const quote =
    family === 'powershell' ? powershellQuote : family === 'cmd' ? cmdQuote : shellQuote;
  const line = [command, ...args].map(quote).join(' ');
  return family === 'powershell' ? `& ${line}` : line;
}

export class AccountLoginRunner implements vscode.Disposable {
  /** One cancel function per in-flight run; dispose() settles them all. */
  private readonly active = new Set<() => void>();
  private disposed = false;

  async run(
    providerId: AccountProviderId,
    label: string,
    options: AccountLoginRunOptions = {},
  ): Promise<AccountLoginRunResult> {
    const begin = beginAccountLogin(providerId, label, {
      existingAccountId: options.existingAccountId,
    });
    if (!begin.success) return { outcome: 'failed', error: begin.error };

    const finalize = async (): Promise<AccountLoginRunResult> => {
      const result = await finalizeAccountLoginAsync(providerId, begin.loginId, {
        activate: options.activate ?? true,
      });
      return result.success
        ? { outcome: 'saved', result }
        : { outcome: 'failed', result, error: result.error };
    };

    if (begin.alreadyComplete) return finalize();
    if (!begin.command) {
      discardAccountLogin(providerId, begin.loginId);
      return { outcome: 'failed', error: 'Account login command was not prepared.' };
    }

    const env: Record<string, string | null> = { ...(begin.env ?? {}) };
    for (const name of begin.envUnset ?? []) env[name] = null;
    let terminal: vscode.Terminal;
    try {
      terminal = vscode.window.createTerminal({
        name: `Sidekick ${PROVIDER_LABELS[providerId]} Login${label ? ` (${label})` : ''}`,
        env,
      });
    } catch {
      discardAccountLogin(providerId, begin.loginId);
      return { outcome: 'failed', error: 'Could not create the account login terminal.' };
    }

    let terminalClosed = false;
    let finalizing = false;
    const stopTerminal = async (): Promise<void> => {
      if (terminalClosed) return;
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          listener.dispose();
          reject(new Error('The login terminal did not close.'));
        }, 5000);
        const listener = vscode.window.onDidCloseTerminal((closed) => {
          if (closed !== terminal) return;
          terminalClosed = true;
          clearTimeout(timer);
          listener.dispose();
          resolve();
        });
        terminal.dispose();
      });
    };

    try {
      terminal.show();
      terminal.sendText(
        quoteCommandLine(begin.command, begin.args ?? [], process.platform, vscode.env.shell),
        true,
      );
    } catch {
      try {
        await stopTerminal();
        discardAccountLogin(providerId, begin.loginId);
      } catch {
        /* preserve while a writer may still run */
      }
      return { outcome: 'failed', error: 'Could not start the account login command.' };
    }

    const timeoutMs = options.timeoutMs ?? 180_000;
    const pollIntervalMs = options.pollIntervalMs ?? 2_000;

    return Promise.resolve()
      .then(() =>
        vscode.window.withProgress(
          {
            location: vscode.ProgressLocation.Notification,
            title: `Waiting for the ${PROVIDER_LABELS[providerId]} sign-in in the Sidekick terminal…`,
            cancellable: true,
          },
          (progress, token) =>
            new Promise<AccountLoginRunResult>((resolve) => {
              const startedAt = Date.now();
              let settled = false;
              let interval: ReturnType<typeof setInterval> | undefined;
              let tickInFlight = false;
              const listeners: vscode.Disposable[] = [];

              const cancel = (): void => settle({ outcome: 'cancelled' });
              const stop = (): void => {
                if (interval !== undefined) clearInterval(interval);
                interval = undefined;
                for (const listener of listeners) listener.dispose();
                this.active.delete(cancel);
              };
              function settle(outcome: AccountLoginRunResult): void {
                if (settled) return;
                settled = true;
                stop();
                resolve(outcome);
              }
              this.active.add(cancel);

              listeners.push(
                token.onCancellationRequested(() => settle({ outcome: 'cancelled' })),
                vscode.window.onDidCloseTerminal((closed) => {
                  if (closed === terminal) {
                    terminalClosed = true;
                    if (!finalizing) settle({ outcome: 'cancelled' });
                  }
                }),
              );

              const tick = async (): Promise<void> => {
                if (settled || tickInFlight) return;
                tickInFlight = true;
                try {
                  const status = await getAccountLoginStatusAsync(providerId, begin.loginId);
                  if (settled) return;
                  if (status.state === 'authenticated') {
                    finalizing = true;
                    if (providerId === 'codex') await stopTerminal();
                    if (settled) return;
                    settle(await finalize());
                    return;
                  }
                  const elapsed = Date.now() - startedAt;
                  progress.report({
                    message: `${Math.max(0, Math.ceil((timeoutMs - elapsed) / 1000))}s left`,
                  });
                  if (elapsed > timeoutMs) settle({ outcome: 'timeout' });
                } catch (err) {
                  logError('Failed to poll account login status', err);
                  if (finalizing)
                    settle({ outcome: 'failed', error: 'Could not safely finalize the login.' });
                } finally {
                  tickInFlight = false;
                }
              };
              interval = setInterval(() => void tick(), pollIntervalMs);
              void tick();
            }),
        ),
      )
      .then(async (outcome) => {
        const final = this.disposed ? { outcome: 'cancelled' as const } : outcome;
        if (providerId === 'codex' || final.outcome !== 'saved') {
          if (providerId === 'codex') await stopTerminal();
          else terminal.dispose();
          try {
            discardAccountLogin(providerId, begin.loginId);
          } catch (err) {
            logError('Failed to discard an abandoned account login', err);
          }
        }
        return final;
      })
      .catch(async () => {
        try {
          await stopTerminal();
          discardAccountLogin(providerId, begin.loginId);
        } catch {
          /* An unconfirmed terminal shutdown must not race credential cleanup. */
        }
        return { outcome: 'failed' as const, error: 'The account login could not finish safely.' };
      });
  }

  dispose(): void {
    this.disposed = true;
    for (const cancel of [...this.active]) cancel();
  }
}
