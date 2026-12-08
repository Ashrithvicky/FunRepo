import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setClock } from '../clock.ts';
import { createAdapters } from '../adapters/index.ts';
import { ConsoleEmailSender, ConsolePushSender, ConsoleSmsSender } from '../adapters/console.ts';
import { LocalDiskStorage } from '../adapters/storage.ts';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'staydesk-storage-'));
});
afterEach(() => {
  setClock(null);
  rmSync(dir, { recursive: true, force: true });
});

describe('console senders', () => {
  it('record sent messages', async () => {
    const email = new ConsoleEmailSender();
    const sms = new ConsoleSmsSender();
    const push = new ConsolePushSender();
    const sent = await email.send({ to: 'a@b.in', subject: 'Hi', text: 'Body' });
    await sms.send({ to: '+911234567890', text: 'Code' });
    await push.send({ userId: 7, title: 'Payment approved', body: 'ok' });

    expect(sent.id).toBeTruthy();
    expect(email.sent).toHaveLength(1);
    expect(email.sent[0]).toMatchObject({ to: 'a@b.in', subject: 'Hi', id: sent.id });
    expect(sms.sent[0].text).toBe('Code');
    expect(push.sent[0].userId).toBe(7);
  });

  it('createAdapters builds the local set', () => {
    const adapters = createAdapters({
      JWT_SECRET: 'x'.repeat(32),
      EMAIL_PROVIDER: 'console',
      SMS_PROVIDER: 'console',
      PUSH_PROVIDER: 'console',
      STORAGE_PROVIDER: 'local',
      UPLOADS_DIR: dir,
    });
    expect(adapters.email).toBeInstanceOf(ConsoleEmailSender);
    expect(adapters.storage).toBeInstanceOf(LocalDiskStorage);
  });
});

describe('LocalDiskStorage', () => {
  const make = () => new LocalDiskStorage({ root: dir, secret: 's'.repeat(32) });

  it('puts, gets and deletes objects', async () => {
    const storage = make();
    await storage.put('receipts/2030/a.txt', Buffer.from('hello'), 'text/plain');
    const found = await storage.get('receipts/2030/a.txt');
    expect(found?.bytes.toString()).toBe('hello');
    expect(found?.contentType).toBe('text/plain');
    await storage.delete('receipts/2030/a.txt');
    expect(await storage.get('receipts/2030/a.txt')).toBeNull();
  });

  it('rejects path traversal and unsafe keys', async () => {
    const storage = make();
    for (const key of ['../evil', 'a/../../evil', '/abs', 'a//b', '', 'a\\b', 'a/.hidden', 'x.meta', 'C:/x']) {
      await expect(storage.put(key, Buffer.from('x'), 'text/plain')).rejects.toThrow('Invalid storage key');
      await expect(storage.get(key)).rejects.toThrow('Invalid storage key');
    }
  });

  it('signs URLs that verify until expiry', () => {
    setClock(() => new Date('2030-01-01T00:00:00Z'));
    const storage = make();
    const url = new URL(storage.createSignedUrl('docs/a.pdf', 60, 'GET'), 'http://local');
    const expires = Number(url.searchParams.get('expires'));
    const signature = url.searchParams.get('signature')!;

    expect(url.pathname).toBe('/api/v1/files/docs/a.pdf');
    expect(storage.verifySignedUrl('docs/a.pdf', 'GET', expires, signature)).toBe(true);
    expect(storage.verifySignedUrl('docs/b.pdf', 'GET', expires, signature)).toBe(false);
    expect(storage.verifySignedUrl('docs/a.pdf', 'PUT', expires, signature)).toBe(false);
    expect(storage.verifySignedUrl('docs/a.pdf', 'GET', expires + 1, signature)).toBe(false);

    setClock(() => new Date('2030-01-01T00:01:01Z'));
    expect(storage.verifySignedUrl('docs/a.pdf', 'GET', expires, signature)).toBe(false);
  });
});
