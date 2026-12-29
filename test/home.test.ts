import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createApp } from '../src/server/app';
import { alreadyRunning, fillCopies, findPort, portFree } from '../src/server/home';

let root: string;
beforeAll(async () => void (root = await mkdtemp(join(tmpdir(), 'yp-ev-'))));
afterAll(() => rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }));

it('port başka programdaysa sıradaki boş port bulunur; Dalavere açıksa tanınır', async () => {
  const other = createServer((s) => s.destroy());
  const taken = await new Promise<number>((ok) => other.listen(0, '0.0.0.0', () => ok((other.address() as { port: number }).port)));
  expect(await portFree(taken)).toBe(false);
  expect(await alreadyRunning(taken)).toBe(false);
  expect(await findPort(taken)).toBeGreaterThan(taken);
  other.close();
  const app = await createApp({ port: 0, mode: 'api-only', root, log: () => undefined });
  expect(await alreadyRunning(app.port)).toBe(true);
  await app.close();
});

it('kopya klipler tamamlanır; var olana dokunulmaz, listedeki klasör dışı yollar yok sayılır', async () => {
  const at = (f: string) => join(root, 'content', f);
  await mkdir(at('memes/son-anda'), { recursive: true });
  await writeFile(at('memes/son-anda/a.mp4'), 'asıl');
  await writeFile(at('memes/son-anda/elle.mp4'), 'benim');
  await writeFile(join(root, 'gizli.mp4'), 'x');
  await writeFile(at('memes/.copies.json'), JSON.stringify({
    'memes/uyanis/b.mp4': 'memes/son-anda/a.mp4',
    'memes/son-anda/elle.mp4': 'memes/son-anda/a.mp4',
    '../kacak.mp4': 'memes/son-anda/a.mp4',
    'memes/uyanis/c.mp4': '../gizli.mp4',
    'memes/uyanis/d.mp4': 'memes/son-anda/yok.mp4',
  }));
  expect(await fillCopies(root)).toBe(1);
  expect(await readFile(at('memes/uyanis/b.mp4'), 'utf8')).toBe('asıl');
  expect(await readFile(at('memes/son-anda/elle.mp4'), 'utf8')).toBe('benim');
  expect(await fillCopies(root)).toBe(0);
  expect(await fillCopies(join(root, 'yok'))).toBe(0);
});
