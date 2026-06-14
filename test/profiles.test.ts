import { describe, expect, it } from 'vitest';
import { resolveProfilePath } from '../src/profiles.js';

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
});
