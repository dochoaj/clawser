import { describe, expect, it } from 'vitest';
import { AgentSession } from '../src/session.js';
import type { BrowserDriver } from '../src/browser.js';

class FakeBrowser implements BrowserDriver {
  calls: string[] = [];

  async open(url: string) {
    this.calls.push(`open:${url}`);
    return { url, title: 'Opened' };
  }

  async snapshot() {
    this.calls.push('snapshot');
    return { url: 'https://example.com', title: 'Example', elements: [] };
  }

  async click(target: string) {
    this.calls.push(`click:${target}`);
  }

  async type(target: string, text: string) {
    this.calls.push(`type:${target}:${text}`);
  }

  async typeSecret(target: string, text: string) {
    this.calls.push(`typeSecret:${target}:${text}`);
  }

  async press(key: string) {
    this.calls.push(`press:${key}`);
  }

  async scroll(deltaY: number) {
    this.calls.push(`scroll:${deltaY}`);
  }

  async waitFor(target: string) {
    this.calls.push(`waitFor:${target}`);
  }

  async wait(ms: number) {
    this.calls.push(`wait:${ms}`);
  }

  async back() {
    this.calls.push('back');
    return { url: 'https://example.com/back', title: 'Back' };
  }

  async forward() {
    this.calls.push('forward');
    return { url: 'https://example.com/forward', title: 'Forward' };
  }

  async reload() {
    this.calls.push('reload');
    return { url: 'https://example.com/reload', title: 'Reload' };
  }

  async url() {
    this.calls.push('url');
    return 'https://example.com/current';
  }

  async evaluate(code: string) {
    this.calls.push(`eval:${code}`);
    return 'Example';
  }

  async screenshot(path: string) {
    this.calls.push(`screenshot:${path}`);
    return path;
  }

  async cookies() {
    this.calls.push('cookies');
    return [{ name: 'sid', value: 'redacted', domain: 'example.com' }];
  }

  async storageState() {
    this.calls.push('storageState');
    return { cookies: [], origins: [] };
  }

  async clearCookies() {
    this.calls.push('clearCookies');
  }

  async profileInfo() {
    this.calls.push('profileInfo');
    return { persistent: true, profilePath: '/tmp/profile' };
  }

  async close() {
    this.calls.push('close');
  }
}

describe('AgentSession', () => {
  it('dispatches open commands to the browser driver', async () => {
    const browser = new FakeBrowser();
    const session = new AgentSession(browser);

    await expect(session.handle({ id: '1', cmd: 'open', url: 'https://example.com' })).resolves.toEqual({
      id: '1',
      ok: true,
      result: { url: 'https://example.com', title: 'Opened' }
    });

    expect(browser.calls).toEqual(['open:https://example.com']);
  });

  it('returns structured errors for unknown commands', async () => {
    const session = new AgentSession(new FakeBrowser());

    await expect(session.handle({ id: '9', cmd: 'wat' })).resolves.toEqual({
      id: '9',
      ok: false,
      error: 'Unknown command: wat'
    });
  });

  it('dispatches scroll and waitFor commands', async () => {
    const browser = new FakeBrowser();
    const session = new AgentSession(browser);

    await expect(session.handle({ id: '2', cmd: 'scroll', deltaY: 600 })).resolves.toEqual({ id: '2', ok: true });
    await expect(session.handle({ id: '3', cmd: 'waitFor', target: 'text=Noticias' })).resolves.toEqual({ id: '3', ok: true });
    await expect(session.handle({ id: '4', cmd: 'wait', ms: 1000 })).resolves.toEqual({ id: '4', ok: true });

    expect(browser.calls).toEqual(['scroll:600', 'waitFor:text=Noticias', 'wait:1000']);
  });

  it('dispatches browser navigation commands', async () => {
    const browser = new FakeBrowser();
    const session = new AgentSession(browser);

    await expect(session.handle({ id: '4', cmd: 'back' })).resolves.toEqual({
      id: '4',
      ok: true,
      result: { url: 'https://example.com/back', title: 'Back' }
    });
    await expect(session.handle({ id: '5', cmd: 'forward' })).resolves.toEqual({
      id: '5',
      ok: true,
      result: { url: 'https://example.com/forward', title: 'Forward' }
    });
    await expect(session.handle({ id: '6', cmd: 'reload' })).resolves.toEqual({
      id: '6',
      ok: true,
      result: { url: 'https://example.com/reload', title: 'Reload' }
    });
    await expect(session.handle({ id: '7', cmd: 'url' })).resolves.toEqual({
      id: '7',
      ok: true,
      result: 'https://example.com/current'
    });

    expect(browser.calls).toEqual(['back', 'forward', 'reload', 'url']);
  });

  it('types secrets without echoing the secret in the response', async () => {
    const browser = new FakeBrowser();
    const session = new AgentSession(browser);

    await expect(session.handle({ id: '8', cmd: 'typeSecret', target: 'e2', text: 'super-secret' })).resolves.toEqual({
      id: '8',
      ok: true
    });

    expect(browser.calls).toEqual(['typeSecret:e2:super-secret']);
  });

  it('can prompt for a secret through an injected provider', async () => {
    const browser = new FakeBrowser();
    const session = new AgentSession(browser, {
      promptSecret: async (label) => `secret-for-${label}`
    });

    await expect(session.handle({ id: '9', cmd: 'promptSecret', target: 'e2', label: 'HEY password' })).resolves.toEqual({
      id: '9',
      ok: true
    });

    expect(browser.calls).toEqual(['typeSecret:e2:secret-for-HEY password']);
  });

  it('dispatches cookie and profile commands', async () => {
    const browser = new FakeBrowser();
    const session = new AgentSession(browser);

    await expect(session.handle({ id: '10', cmd: 'cookies' })).resolves.toEqual({
      id: '10',
      ok: true,
      result: [{ name: 'sid', value: 'redacted', domain: 'example.com' }]
    });
    await expect(session.handle({ id: '11', cmd: 'storageState' })).resolves.toEqual({
      id: '11',
      ok: true,
      result: { cookies: [], origins: [] }
    });
    await expect(session.handle({ id: '12', cmd: 'clearCookies' })).resolves.toEqual({ id: '12', ok: true });
    await expect(session.handle({ id: '13', cmd: 'profileInfo' })).resolves.toEqual({
      id: '13',
      ok: true,
      result: { persistent: true, profilePath: '/tmp/profile' }
    });

    expect(browser.calls).toEqual(['cookies', 'storageState', 'clearCookies', 'profileInfo']);
  });
});
