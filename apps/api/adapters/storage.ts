import { createHmac, timingSafeEqual } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { now } from '../clock.ts';

export type SignedUrlMethod = 'GET' | 'PUT';

export interface FileStorage {
  put(key: string, bytes: Uint8Array, contentType: string): Promise<{ key: string }>;
  get(key: string): Promise<{ bytes: Buffer; contentType: string } | null>;
  delete(key: string): Promise<void>;
  createSignedUrl(key: string, ttlSeconds: number, method: SignedUrlMethod): string;
  verifySignedUrl(key: string, method: string, expires: number, signature: string): boolean;
}

const segmentPattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

export function assertSafeKey(key: string): void {
  const segments = typeof key === 'string' ? key.split('/') : [];
  const valid =
    key.length > 0 &&
    key.length <= 512 &&
    segments.every((segment) => segmentPattern.test(segment) && !segment.endsWith('.meta'));
  if (!valid) throw new Error('Invalid storage key');
}

export class LocalDiskStorage implements FileStorage {
  private readonly root: string;
  private readonly secret: string;
  private readonly urlPrefix: string;

  constructor(options: { root: string; secret: string; urlPrefix?: string }) {
    this.root = path.resolve(options.root);
    this.secret = options.secret;
    this.urlPrefix = options.urlPrefix ?? '/api/v1/files';
  }

  private filePath(key: string): string {
    assertSafeKey(key);
    const resolved = path.resolve(this.root, ...key.split('/'));
    if (!resolved.startsWith(this.root + path.sep)) throw new Error('Invalid storage key');
    return resolved;
  }

  async put(key: string, bytes: Uint8Array, contentType: string): Promise<{ key: string }> {
    const target = this.filePath(key);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, bytes);
    await fs.writeFile(`${target}.meta`, JSON.stringify({ contentType }));
    return { key };
  }

  async get(key: string): Promise<{ bytes: Buffer; contentType: string } | null> {
    const target = this.filePath(key);
    try {
      const bytes = await fs.readFile(target);
      let contentType = 'application/octet-stream';
      try {
        contentType = JSON.parse(await fs.readFile(`${target}.meta`, 'utf8')).contentType ?? contentType;
      } catch {
        // Missing or unreadable metadata falls back to the generic type.
      }
      return { bytes, contentType };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    const target = this.filePath(key);
    await fs.rm(target, { force: true });
    await fs.rm(`${target}.meta`, { force: true });
  }

  private sign(key: string, method: string, expires: number): string {
    return createHmac('sha256', this.secret).update(`${method}\n${key}\n${expires}`).digest('hex');
  }

  createSignedUrl(key: string, ttlSeconds: number, method: SignedUrlMethod): string {
    assertSafeKey(key);
    const expires = Math.floor(now().getTime() / 1000) + Math.max(1, Math.floor(ttlSeconds));
    const signature = this.sign(key, method, expires);
    return `${this.urlPrefix}/${key}?expires=${expires}&method=${method}&signature=${signature}`;
  }

  verifySignedUrl(key: string, method: string, expires: number, signature: string): boolean {
    try {
      assertSafeKey(key);
    } catch {
      return false;
    }
    if (!Number.isFinite(expires) || expires < Math.floor(now().getTime() / 1000)) return false;
    const expected = Buffer.from(this.sign(key, method, expires), 'hex');
    const provided = Buffer.from(String(signature), 'hex');
    return provided.length === expected.length && timingSafeEqual(provided, expected);
  }
}
