import { describe, expect, it } from 'vitest';
import { PlaywrightBrowserDriver } from '../src/browser.js';

describe('PlaywrightBrowserDriver security options', () => {
  it('blocks page evaluation when eval is disabled', async () => {
    const browser = new PlaywrightBrowserDriver({ disableEval: true });

    await expect(browser.evaluate('document.cookie')).rejects.toThrow('Blocked by eval policy');
  });

  it('blocks cookie and storage state export when sensitive output is disabled', async () => {
    const browser = new PlaywrightBrowserDriver({ blockSensitiveOutput: true });

    await expect(browser.cookies()).rejects.toThrow('Blocked by sensitive output policy');
    await expect(browser.storageState()).rejects.toThrow('Blocked by sensitive output policy');
  });

  it('blocks cookie clearing when read-only mode is enabled', async () => {
    const browser = new PlaywrightBrowserDriver({ readOnly: true });

    await expect(browser.clearCookies()).rejects.toThrow('Blocked by read-only mode');
  });

  it('reports enabled security controls in profile info', async () => {
    const browser = new PlaywrightBrowserDriver({ secureStateStore: stateStore(), blockSensitiveOutput: true, disableEval: true });

    await expect(browser.profileInfo()).resolves.toMatchObject({
      persistent: true,
      secure: true,
      blockSensitiveOutput: true,
      disableEval: true
    });
  });

  it('closes browser resources even when secure state save fails', async () => {
    const browser = new PlaywrightBrowserDriver({
      secureStateStore: {
        load: async () => undefined,
        save: async () => {
          throw new Error('save failed');
        }
      }
    });
    const calls: string[] = [];

    Object.assign(browser, {
      context: {
        storageState: async () => ({ cookies: [], origins: [] }),
        close: async () => {
          calls.push('context.close');
        }
      },
      browser: {
        close: async () => {
          calls.push('browser.close');
        }
      }
    });

    await expect(browser.close()).rejects.toThrow('save failed');
    expect(calls).toEqual(['context.close', 'browser.close']);
  });
});

function stateStore() {
  return {
    load: async () => undefined,
    save: async () => undefined
  };
}
