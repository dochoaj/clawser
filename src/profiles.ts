import path from 'node:path';
import os from 'node:os';

export function defaultProfileDir(): string {
  return path.join(os.homedir(), '.clawser', 'profiles');
}

export function resolveProfilePath(profile: string, profileDir = defaultProfileDir()): string {
  if (path.isAbsolute(profile)) {
    return profile;
  }

  if (!/^[A-Za-z0-9._-]+$/.test(profile)) {
    throw new Error(`Unsafe profile name: ${profile}`);
  }

  return path.join(profileDir, profile);
}
