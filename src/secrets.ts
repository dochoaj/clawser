import fs from 'node:fs';
import readline from 'node:readline';

export interface SecretProvider {
  promptSecret(label: string): Promise<string>;
}

export class TtySecretProvider implements SecretProvider {
  async promptSecret(label: string): Promise<string> {
    if (!fs.existsSync('/dev/tty')) {
      throw new Error('No TTY available for secret prompt');
    }

    const input = fs.createReadStream('/dev/tty');
    const output = fs.createWriteStream('/dev/tty');
    output.write(`${label}: `);

    return new Promise((resolve, reject) => {
      const chunks: string[] = [];
      const ttyInput = input as fs.ReadStream & { setRawMode?: (mode: boolean) => void };

      const cleanup = () => {
        ttyInput.setRawMode?.(false);
        input.destroy();
        output.end('\n');
      };

      ttyInput.setRawMode?.(true);
      input.setEncoding('utf8');
      input.on('data', (chunk: string | Buffer) => {
        for (const char of chunk.toString('utf8')) {
          if (char === '\u0003') {
            cleanup();
            reject(new Error('Secret prompt cancelled'));
            return;
          }
          if (char === '\r' || char === '\n') {
            cleanup();
            resolve(chunks.join(''));
            return;
          }
          if (char === '\u007f') {
            chunks.pop();
            continue;
          }
          chunks.push(char);
        }
      });
      input.on('error', (error) => {
        cleanup();
        reject(error);
      });
    });
  }
}

export class ReadlineSecretProvider implements SecretProvider {
  async promptSecret(label: string): Promise<string> {
    const rl = readline.createInterface({ input: process.stdin, output: process.stderr });
    try {
      return await new Promise((resolve) => {
        rl.question(`${label}: `, resolve);
      });
    } finally {
      rl.close();
    }
  }
}
