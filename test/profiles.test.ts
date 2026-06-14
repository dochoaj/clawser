import { describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { prepareProfilePath, resolveProfilePath } from '../src/profiles.js';

describe('profile path resolution', () => {
  it('resolves profile names under the profile directory', () => {
    expect(resolveProfilePath('hey', '/tmp/clawser-profiles')).toBe('/tmp/clawser-profiles/hey');
  });

  it('allows absolute profile paths', () => {
    expect(resolveProfilePath('/tmp/custom-profile', '/tmp/clawser-profiles')).toBe('/tmp/custom-profile');
  });

  it('rejects unsafe relative profile names', () => {
    expect(() => resolveProfilePath('../bank', '/tmp/clawser-profiles')).toThrow('Unsafe profile name');
  });

  it('creates named profile directories with owner-only permissions', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'clawser-profiles-'));
    const profile = await prepareProfilePath('work', root);

    const rootMode = (await fs.stat(root)).mode & 0o777;
    const profileMode = (await fs.stat(profile)).mode & 0o777;

    expect(profile).toBe(path.join(root, 'work'));
    expect(rootMode).toBe(0o700);
    expect(profileMode).toBe(0o700);
  });
});
