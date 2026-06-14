import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { BrowserStorageState } from './browser.js';

const VERSION = 1;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const KEY_BYTES = 32;
const SCRYPT_COST = 2 ** 15;
const SCRYPT_MAXMEM = 64 * 1024 * 1024;

type EncryptedPayload = {
  version: number;
  kdf: 'scrypt';
  salt: string;
  iv: string;
  tag: string;
  ciphertext: string;
};

export class EncryptedStateStore {
  constructor(
    private readonly filePath: string,
    private readonly passphrase: string
  ) {
    if (!passphrase) {
      throw new Error('Secure profile passphrase is required');
    }
  }

  async load(): Promise<BrowserStorageState | undefined> {
    let raw: string;
    try {
      raw = await fs.readFile(this.filePath, 'utf8');
    } catch (error) {
      if (isNotFound(error)) {
        return undefined;
      }
      throw error;
    }

    try {
      const payload = JSON.parse(raw) as EncryptedPayload;
      if (payload.version !== VERSION || payload.kdf !== 'scrypt') {
        throw new Error('Unsupported secure profile state format');
      }

      const salt = Buffer.from(payload.salt, 'base64');
      const iv = Buffer.from(payload.iv, 'base64');
      const tag = Buffer.from(payload.tag, 'base64');
      const ciphertext = Buffer.from(payload.ciphertext, 'base64');
      const key = await deriveKey(this.passphrase, salt);
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAuthTag(tag);
      const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);

      return JSON.parse(plaintext.toString('utf8')) as BrowserStorageState;
    } catch (error) {
      if (error instanceof Error && error.message === 'Unsupported secure profile state format') {
        throw error;
      }
      throw new Error('Unable to decrypt secure profile state');
    }
  }

  async save(state: BrowserStorageState): Promise<void> {
    const dir = path.dirname(this.filePath);
    const tempPath = path.join(dir, `${path.basename(this.filePath)}.tmp-${process.pid}-${crypto.randomBytes(6).toString('hex')}`);
    const salt = crypto.randomBytes(SALT_BYTES);
    const iv = crypto.randomBytes(IV_BYTES);
    const key = await deriveKey(this.passphrase, salt);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const plaintext = Buffer.from(JSON.stringify(state), 'utf8');
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const payload: EncryptedPayload = {
      version: VERSION,
      kdf: 'scrypt',
      salt: salt.toString('base64'),
      iv: iv.toString('base64'),
      tag: cipher.getAuthTag().toString('base64'),
      ciphertext: ciphertext.toString('base64')
    };

    await fs.mkdir(dir, { recursive: true, mode: 0o700 });
    await fs.chmod(dir, 0o700);
    await fs.writeFile(tempPath, `${JSON.stringify(payload)}\n`, { mode: 0o600 });
    await fs.chmod(tempPath, 0o600);
    await fs.rename(tempPath, this.filePath);
    await fs.chmod(this.filePath, 0o600);
  }
}

export function defaultSecureProfileDir(home = os.homedir()): string {
  return path.join(home, '.clawser', 'secure-profiles');
}

export function resolveSecureProfilePath(profile: string, profileDir = defaultSecureProfileDir()): string {
  if (!/^[A-Za-z0-9._-]+$/.test(profile)) {
    throw new Error(`Unsafe secure profile name: ${profile}`);
  }

  return path.join(profileDir, `${profile}.json`);
}

function deriveKey(passphrase: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(passphrase, salt, KEY_BYTES, { N: SCRYPT_COST, maxmem: SCRYPT_MAXMEM }, (error, key) => {
      if (error) {
        reject(error);
      } else {
        resolve(key);
      }
    });
  });
}

function isNotFound(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}
