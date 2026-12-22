declare const __CLI_VERSION__: string;

import { existsSync } from 'node:fs';
import { Command, Option } from 'commander';
import chalk from 'chalk';
import {
  BLOCKS_EXAMPLES,
  DUMP_EXAMPLES,
  EXTRACT_EXAMPLES,
  IMPORT_EXAMPLES,
  USAGE_REPORT_EXAMPLES,
  HISTORY_EXAMPLES,
  MAP_EXAMPLES,
  QUOTA_EXAMPLES,
  ROOT_EXAMPLES,
  STATUSLINE_HELP,
} from './help';
import { argsAfterCommand, firstCommandToken } from './argvScan';
import { isOfflineRun, needsFullStartup, runStartupSideEffects } from './startup';
import { shouldRunUpdateNotice, startUpdateNotice, type UpdateNoticeHandle } from './updateCheck';
import {
  contextFidelityOption,
  dumpFormatOption,
  mapFormatOption,
  mapLabelsOption,
  mapMotionOption,
  mapThemeOption,
  noteImportanceOption,
  noteStatusOption,
  noteTypeOption,
  quotaHistoryProviderOption,
  quotaProviderOption,
  reportThemeOption,
  rootProviderOption,
  sessionProviderChoice,
  sessionProviderOption,
  tasksStatusOption,
} from './options';
import { detectProvider } from 'sidekick-shared';
import type { ProviderId, SessionProviderBase } from 'sidekick-shared';
import {
  AntigravityProvider,
  ClaudeCodeProvider,
  CodexProvider,
  GeminiProvider,
  OpenCodeProvider,
} from 'sidekick-shared';
import { formatCliError } from './cliError';
import { installClosedPipeHandler } from './closedPipe';
import { leaveActiveAltScreen } from './dashboard/altScreen';
import { registerAccountsCommand } from './commands/accounts';
import {
  helpWhenRunAlone,
  rejectUnknownSubcommands,
  showGlobalOptionsEverywhere,
} from './subcommandHelp';

// chalk 5 reads --no-color and FORCE_COLOR but not NO_COLOR (no-color.org).
// Set the level here, the main bundle's entry (the SEA build starts here
// too), so one-shot output and the Ink dashboard, which share this chalk,
// both honour it. FORCE_COLOR still wins, and nothing leaks to child processes.
if (process.env.NO_COLOR && !process.env.FORCE_COLOR) chalk.level = 0;

const commandToken = firstCommandToken(process.argv.slice(2));

// `sidekick stats | head` closes the pipe early: end quietly instead of
// printing an EPIPE stack trace. The status line keeps running after the
// reader is gone so it can still write state.json and persist the quota.
installClosedPipeHandler({ exit: commandToken !== 'statusline', beforeExit: leaveActiveAltScreen });

const program = new Command();

program
  .name('sidekick')
  .description('Query Sidekick project intelligence from the command line')
  .version(__CLI_VERSION__)
  .option('--json', 'Output as JSON')
  .option('--project <path>', 'Override project path (default: cwd)')
  // Chalk honors --no-color and a non-TTY stdout on its own (NO_COLOR is
  // applied above); declaring it here only stops Commander rejecting the flag.
  .option('--no-color', 'Disable colored output (also honors NO_COLOR)')
  .option(
    '--offline',
    'Price from the cached catalog only; never refresh it over the network (also SIDEKICK_OFFLINE=1)',
  )
  .option('--output-file <path>', 'Write everything the command prints to stdout into this file')
  .addOption(rootProviderOption())
  .addHelpText('after', ROOT_EXAMPLES);

let updateNotice: UpdateNoticeHandle | null = null;

// preAction fires for real action handlers and not for --help, --version, or a
// bare invocation, so the network fetch and account bootstrap stay off those
// paths entirely.
program.hook('preAction', async (_program, actionCommand) => {
  // Started first so the npm registry check overlaps startup and the command;
  // postAction collects it. Cache-only commands and offline runs read the
  // cached answer but never fetch.
  const noticeContext = {
    commandToken,
    json: Boolean(program.opts().json),
    env: process.env,
    stdoutIsTTY: Boolean(process.stdout.isTTY),
    stderrIsTTY: Boolean(process.stderr.isTTY),
  };
  const quotaOptions = actionCommand.opts();
  const accountReport =
    actionCommand.name() === 'quota' &&
    !!(
      quotaOptions.accounts ||
      quotaOptions.account ||
      quotaOptions.redeem ||
      quotaOptions.model ||
      quotaOptions.used
    );
  if (!accountReport && shouldRunUpdateNotice(noticeContext)) {
    updateNotice = startUpdateNotice({
      allowFetch: needsFullStartup(commandToken) && !isOfflineRun(),
    });
  }
  // A mistyped --project still "works" (an empty project), so say so once.
  const project = program.opts().project as string | undefined;
  if (project && !existsSync(project)) {
    process.stderr.write(`Warning: --project ${project} does not exist.\n`);
  }
  const outputFile = program.opts().outputFile as string | undefined;
  if (outputFile) {
    const { installOutputRedirect, isRedirectUnsupported } = await import('./outputRedirect');
    if (commandToken && isRedirectUnsupported(commandToken, process.argv.slice(2))) {
      process.stderr.write(`--output-file is ignored for '${commandToken}'.\n`);
    } else {
      installOutputRedirect(outputFile);
    }
  }
  if (accountReport) return;
  const accountDoctor =
    actionCommand.name() === 'doctor' &&
    ['accounts', 'account'].includes(actionCommand.parent?.name() ?? '');
  return runStartupSideEffects(commandToken, { accountDoctor });
});

// After the command's own output, on stderr so stdout stays clean. A command
// that throws skips this, which is fine: the notice can wait for the next run.
program.hook('postAction', async () => {
  const notice = await updateNotice?.finish().catch(() => null);
  if (notice) process.stderr.write(notice);
});

export function resolveProviderId(
  opts: { provider?: string },
  defaultProvider: ProviderId | 'auto' = 'auto',
): ProviderId {
  const choice = sessionProviderChoice(opts.provider || undefined);
  if (choice && choice !== 'auto') {
    return choice;
  }
  if (defaultProvider !== 'auto') {
    return defaultProvider;
  }
  return detectProvider();
}

export function resolveProvider(opts: { provider?: string }): SessionProviderBase {
  const id = resolveProviderId(opts);
  switch (id) {
    case 'opencode':
      return new OpenCodeProvider();
    case 'codex':
      // Codex compresses older rollouts (`.jsonl.zst`); read them too.
      return new CodexProvider({ includeCompressedRollouts: true });
    case 'gemini':
      return new GeminiProvider();
    case 'antigravity':
      return new AntigravityProvider();
    case 'claude-code':
    default:
      return new ClaudeCodeProvider();
  }
}

// Dashboard command uses dynamic imports — lazy-load to avoid import at parse time
const dashCmd = new Command('dashboard')
  .description('Full-screen TUI dashboard with live session metrics')
  .option('--session <id>', 'Follow a specific session (default: most recent)')
  .option('--replay', 'Replay existing events before streaming new ones')
  .option('--no-mouse', 'Disable mouse capture so terminal text selection works (toggle with M)')
  .action(async (_opts: Record<string, unknown>, cmd: Command) => {
    const { dashboardAction } = await import('./commands/dashboard');
    return dashboardAction(_opts, cmd);
  });
program.addCommand(dashCmd);

// Dump command — static session dump in text, JSON, or markdown format
const dumpCmd = new Command('dump')
  .description(
    'Dump session data as text timeline, JSON metrics, or markdown report; --prompts dumps prompts by session',
  )
  .option('--list', 'List available session IDs for the current project')
  .option('--csv', 'With --list, print the session table as CSV')
  .option(
    '--limit <n>',
    'Maximum sessions listed with --list (default: 50), or dumped with --prompts',
  )
  .option('--session <id>', 'Target a specific session (default: most recent)')
  .option('--width <cols>', 'Terminal width for text output (default: auto-detect)')
  .option('--expand', 'Show all events including noise')
  .addOption(dumpFormatOption())
  .option('--prompts', 'Dump every human prompt grouped by session (Claude Code and Codex)')
  .option('--all', 'With --prompts, every session of this project and its worktrees')
  .option(
    '--since <time>',
    'With --prompts, sessions active since an ISO date, YYYY-MM-DD, or 7d/24h (returned whole)',
  )
  .option(
    '--signals',
    'With --prompts, add interrupts, rejected/failed tools, compactions, API errors, rollbacks',
  )
  .option('--replies', "With --prompts, add the agent's final reply to each prompt")
  .option('--no-usage', 'With --prompts, skip the per-prompt tokens and cost')
  .addHelpText('after', DUMP_EXAMPLES)
  .action(async (_opts: Record<string, unknown>, cmd: Command) => {
    const { dumpAction } = await import('./commands/dump');
    return dumpAction(_opts, cmd);
  });
program.addCommand(dumpCmd);

// History command — recent user prompts across Codex sessions
const historyCmd = new Command('history')
  .description(
    'Show recent prompts across Codex sessions (prompt history — for the quota heatmap use `sidekick quota history`)',
  )
  .option('--limit <n>', 'Maximum prompts to show (default: 20)')
  .option('--path <sessionId>', 'Print the rollout transcript path for a session ID or prefix')
  .addHelpText('after', HISTORY_EXAMPLES)
  .action(async (_opts: Record<string, unknown>, cmd: Command) => {
    const { historyAction } = await import('./commands/history');
    return historyAction(_opts, cmd);
  });
program.addCommand(historyCmd);

// Context command — composite project context (tasks + decisions + notes + handoff)
const ctxCmd = new Command('context')
  .description('Output composite project context: tasks, decisions, notes, and handoff')
  .addOption(contextFidelityOption())
  .action(async (_opts: Record<string, unknown>, cmd: Command) => {
    const { contextAction } = await import('./commands/context');
    return contextAction(_opts, cmd);
  });
program.addCommand(ctxCmd);

// Report command — generate self-contained HTML session report
const reportCmd = new Command('report')
  .description('Generate a self-contained HTML session report and open in browser')
  .option('--session <id>', 'Target a specific session (default: most recent)')
  .option('--output <path>', 'Write report to a specific file path (default: temp file)')
  .option('--no-open', 'Do not auto-open the report in the browser')
  .addOption(reportThemeOption())
  .option('--no-thinking', 'Exclude thinking blocks from the transcript')
  .addHelpText(
    'after',
    '\nWith the global --json flag the report path is printed to stdout as {"path": ...}.\n',
  )
  .action(async (_opts: Record<string, unknown>, cmd: Command) => {
    const { reportAction } = await import('./commands/report');
    return reportAction(_opts, cmd);
  });
program.addCommand(reportCmd);

// Map command — the activity map: where a session's work went, live or replayed
const mapCmd = new Command('map')
  .description(
    'Activity map of a session (files, shell, network, memory, agents, …): text, SVG, JSON, or live with --follow',
  )
  .option('--session <id>', 'Session to show (default: most recent)')
  .option('-f, --follow', 'Live full-screen map of the running session; follows newer sessions')
  .addOption(mapFormatOption())
  .option(
    '--at <time>',
    'Moment to show: end (default), start, +15m after the start, -5m before the end, 50%, HH:MM[:SS], or an ISO date-time',
  )
  .option('-o, --output <path>', 'Write to a file instead of stdout')
  .addOption(mapThemeOption())
  .addOption(mapMotionOption())
  .addOption(mapLabelsOption())
  .option('--width <cols>', 'Text width (default: terminal width)')
  .option('--height <rows>', 'Rows for the text map (default: from the terminal)')
  .option('--subagents', 'Include subagent transcripts in the replay')
  .option('--core-name <name>', 'Text in the core of the map (default: the agent)')
  .addHelpText('after', MAP_EXAMPLES)
  .action(async (_opts: Record<string, unknown>, cmd: Command) => {
    const { mapAction } = await import('./commands/map');
    return mapAction(_opts, cmd);
  });
program.addCommand(mapCmd);

// Search command — full-text search across sessions
const searchCmd = new Command('search')
  .description('Full-text search across all sessions')
  .argument('<query>', 'Search query string')
  .option('--limit <n>', 'Maximum number of results (default: 50)')
  .action(async (_query: string, _opts: Record<string, unknown>, cmd: Command) => {
    // Commander passes the argument as first param; store it in opts for the action handler
    cmd.opts().query = _query;
    const { searchAction } = await import('./commands/search');
    return searchAction(_opts, cmd);
  });
program.addCommand(searchCmd);

// Tasks command — list persisted tasks for the current project
const tasksCmd = new Command('tasks')
  .description('List persisted tasks for the current project (open tasks first)')
  .addOption(tasksStatusOption())
  .option('--limit <n>', 'Show at most this many tasks')
  .action(async (_opts: Record<string, unknown>, cmd: Command) => {
    const { tasksAction } = await import('./commands/tasks');
    return tasksAction(_opts, cmd);
  });
tasksCmd
  .command('add')
  .description('Add a task to the current project')
  .argument('<subject>', 'Task subject')
  .option('--description <text>', 'Longer task description')
  .option('--tags <tags>', 'Comma-separated tags')
  .action(async (subject: string, _opts: Record<string, unknown>, cmd: Command) => {
    const { taskAddAction } = await import('./commands/capture');
    return taskAddAction(subject, cmd);
  });
tasksCmd
  .command('done')
  .description('Mark a task completed by the reference `sidekick tasks` prints')
  .argument('<id>', 'Task reference (e.g. a1b2c3d4 or 5f2e9c1a:3), task ID, or unique prefix')
  .action(async (id: string, _opts: Record<string, unknown>, cmd: Command) => {
    const { taskDoneAction } = await import('./commands/capture');
    return taskDoneAction(id, cmd);
  });
program.addCommand(tasksCmd);

// Decisions command — list persisted decisions for the current project
const decisionsCmd = new Command('decisions')
  .description('List architectural decisions for the current project')
  .option('--search <query>', 'Filter decisions by keyword')
  .option('--limit <n>', 'Maximum number of decisions to show')
  .action(async (_opts: Record<string, unknown>, cmd: Command) => {
    const { decisionsAction } = await import('./commands/decisions');
    return decisionsAction(_opts, cmd);
  });
program.addCommand(decisionsCmd);

// Notes command — list knowledge notes for the current project
const notesCmd = new Command('notes')
  .description('List knowledge notes (gotchas, patterns, tips) for the current project')
  .option('--file <path>', 'Filter notes by file path')
  .addOption(noteTypeOption())
  .addOption(noteStatusOption())
  .action(async (_opts: Record<string, unknown>, cmd: Command) => {
    const { notesAction } = await import('./commands/notes');
    return notesAction(_opts, cmd);
  });
program.addCommand(notesCmd);

const noteCmd = new Command('note').description('Capture project knowledge');
noteCmd
  .command('add')
  .description('Add a knowledge note')
  .argument('<content>', 'Note content')
  .option('--file <path>', 'Related project file (default: the whole project)')
  .option('--title <title>', 'Short note title')
  .addOption(noteTypeOption('tip'))
  .addOption(noteImportanceOption())
  .option('--tags <tags>', 'Comma-separated tags')
  .action(async (content: string, _opts: Record<string, unknown>, cmd: Command) => {
    const { noteAddAction } = await import('./commands/capture');
    return noteAddAction(content, cmd);
  });
program.addCommand(noteCmd);

const decisionCmd = new Command('decision').description('Capture architectural decisions');
decisionCmd
  .command('add')
  .description('Add a decision')
  .argument('<description>', 'What was decided')
  .option('--rationale <text>', 'Why this choice was made')
  .option('--chosen <text>', 'Chosen option')
  .option('--alternatives <items>', 'Comma-separated alternatives')
  .option('--tags <tags>', 'Comma-separated tags')
  .action(async (description: string, _opts: Record<string, unknown>, cmd: Command) => {
    const { decisionAddAction } = await import('./commands/capture');
    return decisionAddAction(description, cmd);
  });
program.addCommand(decisionCmd);

const doctorCmd = new Command('doctor')
  .description('Diagnose project identity, sessions, accounts, providers, and dependencies')
  .action(async (_opts: Record<string, unknown>, cmd: Command) => {
    const { doctorAction } = await import('./commands/doctor');
    return doctorAction(_opts, cmd);
  });
program.addCommand(doctorCmd);

const todayCmd = new Command('today')
  .description('Show a cache-only daily brief for this project')
  .addHelpText(
    'after',
    '\nToken counts are compact in the text; --json carries yesterdayTotalTokens exactly.',
  )
  .action(async (_opts: Record<string, unknown>, cmd: Command) => {
    const { todayAction } = await import('./commands/today');
    return todayAction(_opts, cmd);
  });
program.addCommand(todayCmd);

const mcpCmd = new Command('mcp')
  .description('Serve read-only Sidekick facts over MCP stdio')
  .action(async (_opts: Record<string, unknown>, cmd: Command) => {
    const { mcpAction } = await import('./commands/mcp');
    return mcpAction(_opts, cmd);
  });
program.addCommand(mcpCmd);

// Stats command — show historical stats summary
const statsCmd = new Command('stats')
  .description('Show historical usage stats (tokens, costs, models, tools)')
  .option('--csv', 'Print every recorded day as CSV (date, sessions, tokens, cost)')
  .action(async (_opts: Record<string, unknown>, cmd: Command) => {
    const { statsAction } = await import('./commands/stats');
    return statsAction(_opts, cmd);
  });
program.addCommand(statsCmd);

// Blocks command — five-hour billing blocks from session logs
const blocksCmd = new Command('blocks')
  .description('Show five-hour billing blocks computed from session logs')
  .addOption(
    new Option('--active', 'Only the block that is open right now').conflicts(['since', 'recent']),
  )
  .addOption(new Option('--recent', 'Blocks from the last three days (default)').conflicts('since'))
  .option(
    '--since <time>',
    'Blocks since an ISO date, YYYY-MM-DD, or a relative window such as 7d or 24h',
  )
  .option('--csv', 'Print blocks as CSV')
  .option('--no-cache', 'Re-read every session instead of using the usage cache')
  .addHelpText('after', BLOCKS_EXAMPLES)
  .action(async (_opts: Record<string, unknown>, cmd: Command) => {
    const { blocksAction } = await import('./commands/blocks');
    return blocksAction(_opts, cmd);
  });
program.addCommand(blocksCmd);

// Usage reports — daily / weekly / monthly / sessions computed from session logs
function usageReportCommand(name: string, description: string): Command {
  return new Command(name)
    .description(description)
    .option(
      '--since <time>',
      'Start of the window: ISO date, YYYY-MM-DD, or a relative window such as 30d',
    )
    .option('--until <time>', 'End of the window (default: now)')
    .option('--breakdown', 'Add per-model sub-rows under every row')
    .option('--by-project', 'Group rows by project as well as provider')
    .option('--utc', 'Bucket by UTC calendar days instead of local days')
    .option('--csv', 'Print rows as CSV')
    .option('--no-cache', 'Re-read every session instead of using the usage cache')
    .addHelpText('after', USAGE_REPORT_EXAMPLES);
}
program.addCommand(
  usageReportCommand('daily', 'Daily usage from session logs (default: last 30 days)').action(
    async (_opts: Record<string, unknown>, cmd: Command) => {
      const { dailyAction } = await import('./commands/usageReports');
      return dailyAction(_opts, cmd);
    },
  ),
);
program.addCommand(
  usageReportCommand('weekly', 'Weekly usage from session logs (default: last 12 weeks)').action(
    async (_opts: Record<string, unknown>, cmd: Command) => {
      const { weeklyAction } = await import('./commands/usageReports');
      return weeklyAction(_opts, cmd);
    },
  ),
);
program.addCommand(
  usageReportCommand('monthly', 'Monthly usage from session logs (default: last 12 months)').action(
    async (_opts: Record<string, unknown>, cmd: Command) => {
      const { monthlyAction } = await import('./commands/usageReports');
      return monthlyAction(_opts, cmd);
    },
  ),
);
// Import command — fold finished sessions into historical-data.json
const importCmd = new Command('import')
  .description('Import finished sessions from every provider into the history store')
  .option(
    '--since <time>',
    'Only sessions modified after an ISO date, YYYY-MM-DD, or a relative window such as 30d',
  )
  .addHelpText('after', IMPORT_EXAMPLES)
  .action(async (_opts: Record<string, unknown>, cmd: Command) => {
    const { importAction } = await import('./commands/import');
    return importAction(_opts, cmd);
  });
program.addCommand(importCmd);

program.addCommand(
  usageReportCommand(
    'sessions',
    'One row per session from session logs (default: last 30 days)',
  ).action(async (_opts: Record<string, unknown>, cmd: Command) => {
    const { sessionsAction } = await import('./commands/usageReports');
    return sessionsAction(_opts, cmd);
  }),
);

// Quota command — one-shot quota / rate-limit check
const quotaCmd = new Command('quota')
  .description('Show quota or rate-limit utilization (auto-detects provider)')
  .addOption(quotaProviderOption())
  .option('--accounts', 'Compare saved accounts and configured quota sources')
  .option('--account <id>', 'Filter saved accounts by ID or unique label')
  .option('--model <name>', 'Check availability for a model in the account report')
  .option('--used', 'Show percent used in the account report')
  .option('--redeem', 'Interactively use a reset credit for the active --provider and --account')
  .option('--all', 'Show all providers (Claude, Codex, z.ai if active)')
  .option(
    '--refresh',
    'Ask the provider API first instead of reusing a local sample (Codex always queries the API)',
  )
  .addHelpText('after', QUOTA_EXAMPLES)
  .action(async (_opts: Record<string, unknown>, cmd: Command) => {
    const { quotaAction } = await import('./commands/quota');
    return quotaAction(_opts, cmd);
  });

quotaCmd
  .command('history')
  .description('Render a 13-week heatmap of quota utilization for the current workspace')
  .option('--weeks <n>', 'Weeks of history to render, 1-26 (default: 13)')
  .addOption(quotaHistoryProviderOption())
  .option('--workspace <path>', 'Workspace path used to derive the history scope (default: cwd)')
  .option(
    '--window <window>',
    'Which limit the heatmap shows: 5h (default; 7d on plans without a 5-hour limit), 7d, or max',
  )
  .option('--csv', 'Print the daily buckets as CSV instead of a heatmap')
  .action(async (_opts: Record<string, unknown>, cmd: Command) => {
    const { quotaHistoryAction } = await import('./commands/quotaHistory');
    return quotaHistoryAction(_opts, cmd);
  });

program.addCommand(quotaCmd);

// Status command — one-shot Claude API status check
const statusCmd = new Command('status')
  .description('Show API status (Claude and OpenAI)')
  .action(async (_opts: Record<string, unknown>, cmd: Command) => {
    const { statusAction } = await import('./commands/status');
    return statusAction(_opts, cmd);
  });
program.addCommand(statusCmd);

const statuslineCmd = new Command('statusline')
  .description('Render the cache-only one-line agent status footer')
  .addHelpText('after', STATUSLINE_HELP)
  .action(async () => {
    const { statuslineAction } = await import('./commands/statusline');
    return statuslineAction();
  });
program.addCommand(statuslineCmd);

// Peak command — one-shot Claude peak-hours check (promoclock.co)
const peakCmd = new Command('peak')
  .description('Show whether Claude is currently in peak hours (faster session-limit drain)')
  .addOption(sessionProviderOption())
  .action(async (_opts: Record<string, unknown>, cmd: Command) => {
    const { peakAction } = await import('./commands/peak');
    return peakAction(_opts, cmd);
  });
program.addCommand(peakCmd);

// Accounts command — list, add, switch, and run parallel sessions
registerAccountsCommand(program);

// Account command — deprecated flag-style alias for `sidekick accounts`
const accountCmd = new Command('account')
  .description('Deprecated: use `sidekick accounts`')
  .option('--provider <id>', 'Provider: claude-code, codex, all, auto (default: claude-code)')
  .option('--add', 'Save the currently signed-in account')
  .option('--login', 'Sign in and save a new account')
  .option('--label <name>', 'Label for the account (required for Codex, optional for Claude)')
  .option('--switch', 'Switch to the next saved account')
  .option('--switch-to <identifier>', 'Switch to a specific account by email, label, or id')
  .option('--remove <identifier>', 'Remove a saved account by email, label, or id')
  .option('-y, --yes', 'Skip confirmation prompts for destructive actions')
  .option('--force', 'Alias for --yes')
  .option('--launcher <name>', 'Create a per-account launcher for the active account')
  .option('--auto-switch <pct|off>', 'Persist auto-switch quota threshold, or off')
  .action(async (_opts: Record<string, unknown>, cmd: Command) => {
    const { accountAction } = await import('./commands/account');
    return accountAction(_opts, cmd);
  });
program.addCommand(accountCmd);

// Extract command — pull URLs, file paths, commands, and plans from sessions
const extractCmd = new Command('extract')
  .description('Extract URLs, file paths, commands, and plans from recent sessions')
  .option('--type <types>', 'Comma list: url, path, command, plan (default: all)')
  .option('--limit <n>', 'Maximum items per type')
  .option('-i, --interactive', 'Interactive picker with copy/open actions')
  .addHelpText('after', EXTRACT_EXAMPLES)
  .action(async (_opts: Record<string, unknown>, cmd: Command) => {
    const { extractAction } = await import('./commands/extract');
    return extractAction(_opts, cmd);
  });
program.addCommand(extractCmd);

// Handoff command — show the latest handoff document
const handoffCmd = new Command('handoff')
  .description('Show the latest session handoff document for the current project')
  .action(async (_opts: Record<string, unknown>, cmd: Command) => {
    const { handoffAction } = await import('./commands/handoff');
    return handoffAction(_opts, cmd);
  });
handoffCmd
  .command('open')
  .description('Open a configured external session-handoff target')
  .option(
    '--url-template <template>',
    'URL with {sessionId}, {provider}, and {projectPath} (default: $SIDEKICK_HANDOFF_URL_TEMPLATE)',
  )
  .option('--session <id>', 'Override the active session ID')
  .option('--no-open', 'Render without opening the URL')
  .action(async (_opts: Record<string, unknown>, cmd: Command) => {
    const { externalHandoffAction } = await import('./commands/handoff');
    return externalHandoffAction(_opts, cmd);
  });
program.addCommand(handoffCmd);

// Commander's default for an unresolved subcommand is help on stderr with exit
// 1, which breaks `sidekick | less` and makes every script think the tool
// failed. outputHelp() (not helpInformation()) is what composes the
// addHelpText('after', ...) example block.
//
// This is a root action handler rather than a pre-parse short-circuit so that
// Commander still validates the global options: printing help before parsing
// turned `sidekick --provider bogus` and `sidekick --project` (missing its
// value) into silent exit 0. Registering it only when there is no subcommand
// token keeps `sidekick bogus` reporting "unknown command" instead of
// Commander's "too many arguments", which is what a root action would cause.
// Grouping commands: a mistyped subcommand is named as one, a bare `note` or
// `decision` prints its help like a bare `sidekick` does, and every
// subcommand's help lists the global options it also accepts.
const commandArgs = argsAfterCommand(process.argv.slice(2));
for (const parent of [tasksCmd, quotaCmd, handoffCmd]) rejectUnknownSubcommands(parent);
for (const parent of [noteCmd, decisionCmd]) {
  if (commandToken === parent.name()) helpWhenRunAlone(parent, commandArgs);
}
showGlobalOptionsEverywhere(program);

if (commandToken === undefined) {
  program.action(() => {
    program.outputHelp();
  });
}

program.parseAsync().catch((error: unknown) => {
  // A full-screen TUI that failed must give the terminal back first, or the
  // message is printed into the alternate screen and vanishes with it.
  leaveActiveAltScreen();
  process.stderr.write(formatCliError(error));
  process.exitCode = 1;
});
