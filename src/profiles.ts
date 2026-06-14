import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs/promises';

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

export async function prepareProfilePath(profile: string, profileDir = defaultProfileDir()): Promise<string> {
  const profilePath = resolveProfilePath(profile, profileDir);

  if (!path.isAbsolute(profile)) {
    await fs.mkdir(profileDir, { recursive: true, mode: 0o700 });
    await fs.chmod(profileDir, 0o700);
  }

  await fs.mkdir(profilePath, { recursive: true, mode: 0o700 });
  await fs.chmod(profilePath, 0o700);

  return profilePath;
}
