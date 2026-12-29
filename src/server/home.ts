/**
 * İndirilen hazır paket (kod bilmeyen oyuncu, çift tıklayıp açar): boş port bulur, tarayıcıyı açar,
 * pakette bir kez duran kliplerin öteki yerlerini doldurur. Yalnız `--ev` ile çalışır.
 */
import { spawn } from 'node:child_process';
import { copyFile, mkdir, readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:net';
import { dirname, join } from 'node:path';

const exists = (f: string) => stat(f).then(() => true, () => false);

/** Port boş mu (sunucunun dinleyeceği adreste denenir) */
export function portFree(port: number): Promise<boolean> {
  return new Promise((ok) => {
    const s = createServer();
    s.once('error', () => ok(false));
    s.listen(port, '0.0.0.0', () => s.close(() => ok(true)));
  });
}

/** Bu portta zaten Dalavere mi çalışıyor (ikinci kez çift tıklanmış olabilir) */
export async function alreadyRunning(port: number): Promise<boolean> {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/info`, { signal: AbortSignal.timeout(1500) });
    const info = (await res.json()) as { port?: unknown; addresses?: unknown };
    return info.port === port && Array.isArray(info.addresses);
  } catch {
    return false;
  }
}

export async function findPort(first: number, tries = 20): Promise<number | null> {
  for (let p = first; p < first + tries; p++) if (await portFree(p)) return p;
  return null;
}

export function openBrowser(url: string): void {
  const [cmd, args] = process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', url]] as const
    : process.platform === 'darwin' ? ['open', [url]] as const
      : ['xdg-open', [url]] as const;
  const p = spawn(cmd, args, { stdio: 'ignore', detached: true });
  p.on('error', () => undefined); // açılamazsa adres ekranda yazıyor
  p.unref();
}

const SAFE_COPY = /^(memes|\.thumbs)\/[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*\.(mp4|jpg)$/;

/** content/memes/.copies.json: { kopya: asıl }. Var olan dosyaya dokunmaz. */
export async function fillCopies(root: string): Promise<number> {
  const content = join(root, 'content');
  let copies: Record<string, unknown>;
  try {
    copies = JSON.parse(await readFile(join(content, 'memes', '.copies.json'), 'utf8')) as Record<string, unknown>;
  } catch {
    return 0; // liste yok: klipsiz paket
  }
  let made = 0;
  for (const [to, from] of Object.entries(copies)) {
    if (typeof from !== 'string' || !SAFE_COPY.test(to) || !SAFE_COPY.test(from)) continue;
    if (await exists(join(content, to)) || !(await exists(join(content, from)))) continue;
    await mkdir(dirname(join(content, to)), { recursive: true });
    await copyFile(join(content, from), join(content, to));
    made++;
  }
  return made;
}
