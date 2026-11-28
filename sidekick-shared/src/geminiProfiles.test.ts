import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getAccountLaunchEnv } from './accountLaunch';
import { undoLastSwitch } from './accountManager';
import {
  addCurrentGeminiAccount,
  getActiveGeminiAccount,
  listGeminiAccounts,
  removeGeminiAccount,
  switchToGeminiAccount,
} from './geminiProfiles';
import { setConfigDir } from './paths';

function makeJwt(email: string, sub: string): string {
  const h = Buffer.from(JSON.stringify({ alg: 'RS256' })).toString('base64url');
  const p = Buffer.from(JSON.stringify({ email, sub })).toString('base64url');
  return `${h}.${p}.sig`;
}

describe('Gemini multi-account management', () => {
  let tmpDir: string;
  let liveHome: string;
  const origEnv = process.env.GEMINI_CLI_HOME;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sidekick-gemini-accts-'));
    setConfigDir(path.join(tmpDir, 'config'));
    liveHome = path.join(tmpDir, 'live', '.gemini');
    fs.mkdirSync(liveHome, { recursive: true });
    process.env.GEMINI_CLI_HOME = path.join(tmpDir, 'live');
  });

  afterEach(() => {
    setConfigDir(null);
    if (origEnv === undefined) delete process.env.GEMINI_CLI_HOME;
    else process.env.GEMINI_CLI_HOME = origEnv;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('saves, switches, undoes, launches isolated GEMINI_CLI_HOME, and removes profiles', async () => {
    // Account 1
    fs.writeFileSync(
      path.join(liveHome, 'oauth_creds.json'),
      JSON.stringify({
        access_token: 'tok-alice',
        refresh_token: 'ref-alice',
        id_token: makeJwt('alice@example.com', 'sub-alice'),
        expiry_date: Date.now() + 3_600_000,
      }),
    );
    const r1 = addCurrentGeminiAccount('work');
    expect(r1.success).toBe(true);

    // Account 2
    fs.writeFileSync(
      path.join(liveHome, 'oauth_creds.json'),
      JSON.stringify({
        access_token: 'tok-bob',
        refresh_token: 'ref-bob',
        id_token: makeJwt('bob@example.com', 'sub-bob'),
        expiry_date: Date.now() + 3_600_000,
      }),
    );
    const r2 = addCurrentGeminiAccount('personal');
    expect(r2.success).toBe(true);
    expect(listGeminiAccounts()).toHaveLength(2);
    expect(getActiveGeminiAccount()?.label).toBe('personal');

    // Launch env for inactive profile uses isolated GEMINI_CLI_HOME
    const launch = getAccountLaunchEnv('gemini', r1.profileId!);
    expect(launch.error).toBeUndefined();
    expect(launch.command).toBe('gemini');
    expect(launch.env.GEMINI_CLI_HOME).toBe(launch.home);

    // Switch back to work
    const sw = switchToGeminiAccount(r1.profileId!);
    expect(sw.success).toBe(true);
    expect(sw.undoToken).toBeTruthy();
    const liveAfterSwitch = JSON.parse(
      fs.readFileSync(path.join(liveHome, 'oauth_creds.json'), 'utf8'),
    );
    expect(liveAfterSwitch.access_token).toBe('tok-alice');

    // Undo switch returns to personal
    const undone = await undoLastSwitch('gemini', sw.undoToken);
    expect(undone.success).toBe(true);
    const liveAfterUndo = JSON.parse(
      fs.readFileSync(path.join(liveHome, 'oauth_creds.json'), 'utf8'),
    );
    expect(liveAfterUndo.access_token).toBe('tok-bob');

    // Remove work
    expect(removeGeminiAccount(r1.profileId!).success).toBe(true);
    expect(listGeminiAccounts()).toHaveLength(1);
  });
});
