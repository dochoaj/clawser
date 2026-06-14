import type { BrowserDriver } from './browser.js';
import type { AgentCommand, AgentResponse, ParseErrorCommand } from './jsonl.js';
import type { SecretProvider } from './secrets.js';

export class AgentSession {
  constructor(
    private readonly browser: BrowserDriver,
    private readonly secrets?: SecretProvider
  ) {}

  async handle(command: AgentCommand | ParseErrorCommand): Promise<AgentResponse> {
    const id = responseId(command.id);

    if (isParseErrorCommand(command)) {
      return { id, ok: false, error: command.parseError };
    }

    try {
      switch (command.cmd) {
        case 'open':
          return { id, ok: true, result: await this.browser.open(requiredString(command.url, 'url')) };
        case 'snapshot':
          return { id, ok: true, result: await this.browser.snapshot() };
        case 'click':
          await this.browser.click(requiredString(command.target, 'target'));
          return { id, ok: true };
        case 'type':
          await this.browser.type(requiredString(command.target, 'target'), requiredString(command.text, 'text'));
          return { id, ok: true };
        case 'typeSecret':
          await this.browser.typeSecret(requiredString(command.target, 'target'), secretValue(command));
          return { id, ok: true };
        case 'promptSecret':
          if (!this.secrets) {
            throw new Error('No secret provider configured');
          }
          await this.browser.typeSecret(
            requiredString(command.target, 'target'),
            await this.secrets.promptSecret(requiredString(command.label, 'label'))
          );
          return { id, ok: true };
        case 'press':
          await this.browser.press(requiredString(command.key, 'key'));
          return { id, ok: true };
        case 'scroll':
          await this.browser.scroll(requiredNumber(command.deltaY, 'deltaY'));
          return { id, ok: true };
        case 'waitFor':
          await this.browser.waitFor(requiredString(command.target, 'target'));
          return { id, ok: true };
        case 'wait':
          await this.browser.wait(requiredNumber(command.ms, 'ms'));
          return { id, ok: true };
        case 'back':
          return { id, ok: true, result: await this.browser.back() };
        case 'forward':
          return { id, ok: true, result: await this.browser.forward() };
        case 'reload':
          return { id, ok: true, result: await this.browser.reload() };
        case 'url':
          return { id, ok: true, result: await this.browser.url() };
        case 'eval':
          return { id, ok: true, result: await this.browser.evaluate(requiredString(command.code, 'code')) };
        case 'screenshot':
          return { id, ok: true, result: await this.browser.screenshot(requiredString(command.path, 'path')) };
        case 'cookies':
          return { id, ok: true, result: await this.browser.cookies() };
        case 'storageState':
          return { id, ok: true, result: await this.browser.storageState() };
        case 'clearCookies':
          await this.browser.clearCookies();
          return { id, ok: true };
        case 'profileInfo':
          return { id, ok: true, result: await this.browser.profileInfo() };
        default:
          return { id, ok: false, error: `Unknown command: ${String(command.cmd)}` };
      }
    } catch (error) {
      return { id, ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }
}

function requiredString(value: unknown, name: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`Missing required string: ${name}`);
  }
  return value;
}

function requiredNumber(value: unknown, name: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`Missing required number: ${name}`);
  }
  return value;
}

function secretValue(command: AgentCommand): string {
  if (typeof command.text === 'string') {
    return command.text;
  }
  if (typeof command.value === 'string') {
    return command.value;
  }
  if (typeof command.env === 'string') {
    const value = process.env[command.env];
    if (value) {
      return value;
    }
    throw new Error(`Missing secret environment variable: ${command.env}`);
  }
  throw new Error('Missing required secret: text, value, or env');
}

function responseId(value: unknown): string | number | null {
  if (typeof value === 'string' || typeof value === 'number') {
    return value;
  }
  return null;
}

function isParseErrorCommand(command: AgentCommand | ParseErrorCommand): command is ParseErrorCommand {
  return typeof (command as ParseErrorCommand).parseError === 'string';
}
