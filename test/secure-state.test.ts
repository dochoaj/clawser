import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { EncryptedStateStore } from '../src/secure-state.js';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('encrypted state store', () => {
  it('stores browser state encrypted with owner-only permissions', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'clawser-secure-state-'));
    const store = new EncryptedStateStore(path.join(root, 'work.json'), 'correct horse battery staple');
    const state = {
      cookies: [{ name: 'sid', value: 'secret-cookie', domain: 'example.com', path: '/', expires: -1, httpOnly: true, secure: true, sameSite: 'Lax' as const }],
      origins: [{ origin: 'https://example.com', localStorage: [{ name: 'token', value: 'secret-local-storage' }] }]
    };

    await store.save(state);

    const raw = await fs.readFile(path.join(root, 'work.json'), 'utf8');
    const fileMode = (await fs.stat(path.join(root, 'work.json'))).mode & 0o777;

    expect(fileMode).toBe(0o600);
    expect(raw).not.toContain('secret-cookie');
    expect(raw).not.toContain('secret-local-storage');
    await expect(store.load()).resolves.toEqual(state);
  });

  it('rejects state encrypted with a different passphrase', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'clawser-secure-state-'));
    const file = path.join(root, 'work.json');

    await new EncryptedStateStore(file, 'right passphrase').save({ cookies: [], origins: [] });

    await expect(new EncryptedStateStore(file, 'wrong passphrase').load()).rejects.toThrow('Unable to decrypt secure profile state');
  });

  it('publishes encrypted state atomically with a rename', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'clawser-secure-state-'));
    const file = path.join(root, 'work.json');
    const renames: Array<[string, string]> = [];
    const rename = vi.spyOn(fs, 'rename').mockImplementation(async (from, to) => {
      renames.push([String(from), String(to)]);
      await fs.copyFile(from, to);
      await fs.unlink(from);
    });

    await new EncryptedStateStore(file, 'correct horse battery staple').save({ cookies: [], origins: [] });

    expect(rename).toHaveBeenCalledTimes(1);
    expect(renames[0][0]).toContain(`${path.basename(file)}.`);
    expect(renames[0][0]).toContain('.tmp-');
    expect(renames[0][1]).toBe(file);
  });
});
