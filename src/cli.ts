#!/usr/bin/env node
import { createInterface } from 'node:readline/promises';
import { Command } from 'commander';
import { PlaywrightBrowserDriver, type BrowserDriverOptions } from './browser.js';
import { parseJsonLine, serializeResponse } from './jsonl.js';
import { defaultProfileDir, prepareProfilePath } from './profiles.js';
import { TtySecretProvider } from './secrets.js';
import { defaultSecureProfileDir, EncryptedStateStore, resolveSecureProfilePath } from './secure-state.js';
import { AgentSession } from './session.js';

const program = new Command();

program
  .name('clawser')
  .description('A scriptable browser built for agents.')
  .option('--headed', 'run Chromium with a visible window', false)
  .option('--profile <name-or-path>', 'persist a full Chromium profile; best compatibility, plaintext browser profile on disk')
  .option('--profile-dir <path>', 'base directory for named profiles', defaultProfileDir())
  .option('--secure-profile <name>', 'persist cookies and localStorage encrypted at rest; recommended for agent sessions')
  .option('--secure-profile-dir <path>', 'base directory for encrypted state files', defaultSecureProfileDir())
  .option('--profile-key-env <name>', 'environment variable containing the secure profile passphrase', 'CLAWSER_PROFILE_KEY')
  .option('--allow-domain <domain>', 'restrict navigation to a domain; repeatable', collect, [])
  .option('--read-only', 'block typing, cookie clearing, and risky submit/payment actions', false)
  .option('--block-sensitive-output', 'block cookies and storageState commands; recommended for untrusted agent loops', false)
  .option('--disable-eval', 'block the eval command; recommended for untrusted agent loops', false)
  .showHelpAfterError()
  .addHelpText(
    'after',
    `
Agent examples:
  $ CLAWSER_PROFILE_KEY='long random passphrase' clawser --secure-profile work --allow-domain example.com --block-sensitive-output --disable-eval serve
  $ clawser --profile login-bootstrap --headed open https://example.com

Profile guidance:
  --secure-profile encrypts cookies/localStorage at rest and is the safer default for agents.
  --profile keeps a full Chromium user data directory for sites that require IndexedDB or browser-profile features.
`
  );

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
    const browser = new PlaywrightBrowserDriver(await driverOptions());
    const session = new AgentSession(browser, new TtySecretProvider());
    const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
    const cleanup = once(async () => {
      input.close();
      await browser.close();
    });

    const onSignal = (signal: NodeJS.Signals) => {
      cleanup()
        .catch((error) => {
          process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
          process.exitCode = 1;
        })
        .finally(() => {
          process.kill(process.pid, signal);
        });
    };

    process.once('SIGINT', onSignal);
    process.once('SIGTERM', onSignal);

    try {
      for await (const line of input) {
        if (!line.trim()) continue;
        const response = await session.handle(parseJsonLine(line));
        process.stdout.write(serializeResponse(response));
      }
    } finally {
      process.off('SIGINT', onSignal);
      process.off('SIGTERM', onSignal);
      await cleanup();
    }
  });

await program.parseAsync();

async function runOne(action: (session: AgentSession) => Promise<unknown>): Promise<void> {
  const browser = new PlaywrightBrowserDriver(await driverOptions());
  const session = new AgentSession(browser, new TtySecretProvider());

  try {
    const response = await action(session);
    process.stdout.write(`${JSON.stringify(response, null, 2)}\n`);
  } finally {
    await browser.close();
  }
}

async function driverOptions(): Promise<BrowserDriverOptions> {
  const options = program.opts<{
    headed: boolean;
    profile?: string;
    profileDir: string;
    secureProfile?: string;
    secureProfileDir: string;
    profileKeyEnv: string;
    allowDomain: string[];
    readOnly: boolean;
    blockSensitiveOutput: boolean;
    disableEval: boolean;
  }>();

  if (options.profile && options.secureProfile) {
    throw new Error('Use either --profile or --secure-profile, not both');
  }

  const secureStateStore = options.secureProfile
    ? new EncryptedStateStore(resolveSecureProfilePath(options.secureProfile, options.secureProfileDir), requiredEnv(options.profileKeyEnv))
    : undefined;

  return {
    headless: !options.headed,
    profilePath: options.profile ? await prepareProfilePath(options.profile, options.profileDir) : undefined,
    secureStateStore,
    allowDomains: options.allowDomain,
    readOnly: options.readOnly,
    blockSensitiveOutput: options.blockSensitiveOutput,
    disableEval: options.disableEval
  };
}

function collect(value: string, previous: string[]): string[] {
  previous.push(value);
  return previous;
}

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing secure profile passphrase environment variable: ${name}`);
  }
  return value;
}

function once<T>(action: () => Promise<T>): () => Promise<T> {
  let promise: Promise<T> | undefined;
  return () => {
    promise ??= action();
    return promise;
  };
}
