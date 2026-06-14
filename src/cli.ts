#!/usr/bin/env node
import { createInterface } from 'node:readline/promises';
import { Command } from 'commander';
import { PlaywrightBrowserDriver, type BrowserDriverOptions } from './browser.js';
import { parseJsonLine, serializeResponse } from './jsonl.js';
import { defaultProfileDir, resolveProfilePath } from './profiles.js';
import { TtySecretProvider } from './secrets.js';
import { AgentSession } from './session.js';

const program = new Command();

program
  .name('clawser')
  .description('A scriptable browser built for agents.')
  .option('--headed', 'run Chromium with a visible window', false)
  .option('--profile <name-or-path>', 'persist browser state in a named profile or absolute path')
  .option('--profile-dir <path>', 'base directory for named profiles', defaultProfileDir())
  .option('--allow-domain <domain>', 'restrict navigation to a domain; repeatable', collect, [])
  .option('--read-only', 'block typing and risky submit/payment actions', false);

program
  .command('open')
  .argument('<url>')
  .action(async (url: string) => {
    await runOne(async (session) => session.handle({ id: 'cli', cmd: 'open', url }));
  });

program
  .command('snapshot')
  .action(async () => {
    await runOne(async (session) => session.handle({ id: 'cli', cmd: 'snapshot' }));
  });

program
  .command('click')
  .argument('<target>')
  .action(async (target: string) => {
    await runOne(async (session) => session.handle({ id: 'cli', cmd: 'click', target }));
  });

program
  .command('type')
  .argument('<target>')
  .argument('<text>')
  .action(async (target: string, text: string) => {
    await runOne(async (session) => session.handle({ id: 'cli', cmd: 'type', target, text }));
  });

program
  .command('type-secret')
  .argument('<target>')
  .argument('<text>')
  .action(async (target: string, text: string) => {
    await runOne(async (session) => session.handle({ id: 'cli', cmd: 'typeSecret', target, text }));
  });

program
  .command('prompt-secret')
  .argument('<target>')
  .argument('<label>')
  .action(async (target: string, label: string) => {
    await runOne(async (session) => session.handle({ id: 'cli', cmd: 'promptSecret', target, label }));
  });

program
  .command('press')
  .argument('<key>')
  .action(async (key: string) => {
    await runOne(async (session) => session.handle({ id: 'cli', cmd: 'press', key }));
  });

program
  .command('scroll')
  .argument('[deltaY]', 'vertical pixels to scroll', '700')
  .action(async (deltaY: string) => {
    await runOne(async (session) => session.handle({ id: 'cli', cmd: 'scroll', deltaY: Number(deltaY) }));
  });

program
  .command('wait-for')
  .argument('<target>')
  .action(async (target: string) => {
    await runOne(async (session) => session.handle({ id: 'cli', cmd: 'waitFor', target }));
  });

program
  .command('wait')
  .argument('<ms>')
  .action(async (ms: string) => {
    await runOne(async (session) => session.handle({ id: 'cli', cmd: 'wait', ms: Number(ms) }));
  });

program
  .command('back')
  .action(async () => {
    await runOne(async (session) => session.handle({ id: 'cli', cmd: 'back' }));
  });

program
  .command('forward')
  .action(async () => {
    await runOne(async (session) => session.handle({ id: 'cli', cmd: 'forward' }));
  });

program
  .command('reload')
  .action(async () => {
    await runOne(async (session) => session.handle({ id: 'cli', cmd: 'reload' }));
  });

program
  .command('url')
  .action(async () => {
    await runOne(async (session) => session.handle({ id: 'cli', cmd: 'url' }));
  });

program
  .command('eval')
  .argument('<code>')
  .action(async (code: string) => {
    await runOne(async (session) => session.handle({ id: 'cli', cmd: 'eval', code }));
  });

program
  .command('screenshot')
  .requiredOption('--out <path>')
  .action(async (options: { out: string }) => {
    await runOne(async (session) => session.handle({ id: 'cli', cmd: 'screenshot', path: options.out }));
  });

program
  .command('cookies')
  .action(async () => {
    await runOne(async (session) => session.handle({ id: 'cli', cmd: 'cookies' }));
  });

program
  .command('storage-state')
  .action(async () => {
    await runOne(async (session) => session.handle({ id: 'cli', cmd: 'storageState' }));
  });

program
  .command('clear-cookies')
  .action(async () => {
    await runOne(async (session) => session.handle({ id: 'cli', cmd: 'clearCookies' }));
  });

program
  .command('profile-info')
  .action(async () => {
    await runOne(async (session) => session.handle({ id: 'cli', cmd: 'profileInfo' }));
  });

program
  .command('serve')
  .description('read JSON-lines commands from stdin and write JSON-lines responses to stdout')
  .action(async () => {
    const browser = new PlaywrightBrowserDriver(driverOptions());
    const session = new AgentSession(browser, new TtySecretProvider());
    const input = createInterface({ input: process.stdin, crlfDelay: Infinity });

    for await (const line of input) {
      if (!line.trim()) continue;
      const response = await session.handle(parseJsonLine(line));
      process.stdout.write(serializeResponse(response));
    }

    await browser.close();
  });

await program.parseAsync();

async function runOne(action: (session: AgentSession) => Promise<unknown>): Promise<void> {
  const browser = new PlaywrightBrowserDriver(driverOptions());
  const session = new AgentSession(browser, new TtySecretProvider());

  try {
    const response = await action(session);
    process.stdout.write(`${JSON.stringify(response, null, 2)}\n`);
  } finally {
    await browser.close();
  }
}

function driverOptions(): BrowserDriverOptions {
  const options = program.opts<{
    headed: boolean;
    profile?: string;
    profileDir: string;
    allowDomain: string[];
    readOnly: boolean;
  }>();

  return {
    headless: !options.headed,
    profilePath: options.profile ? resolveProfilePath(options.profile, options.profileDir) : undefined,
    allowDomains: options.allowDomain,
    readOnly: options.readOnly
  };
}

function collect(value: string, previous: string[]): string[] {
  previous.push(value);
  return previous;
}
