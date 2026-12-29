/**
 * Üretilen paketi oyuncunun yaptığı gibi açar ve çalıştığını denetler (GitHub Actions her işletim sisteminde çalıştırır).
 * node tools/paket/dene.mjs <çıkartılmış Dalavere klasörü>
 */
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const dir = resolve(process.argv[2] ?? 'Dalavere');
const port = 3999;
const base = `http://127.0.0.1:${port}`;
const env = { ...process.env, PORT: String(port), DALAVERE_TARAYICI_ACMA: '1' };
const win = process.platform === 'win32';
const [cmd, args] = win ? ['cmd.exe', ['/d', '/c', join(dir, 'Dalavere.bat')]]
  : [join(dir, process.platform === 'darwin' ? 'Dalavere.command' : 'dalavere.sh'), []];

const check = (ok, what) => {
  if (!ok) throw new Error(`Olmadı: ${what}`);
  console.log(`✅ ${what}`);
};
const game = spawn(cmd, args, { env, stdio: ['ignore', 'inherit', 'inherit'], detached: !win });
let failed = false;
try {
  let up = false;
  for (let i = 0; i < 120 && !up; i++) {
    await new Promise((r) => setTimeout(r, 500));
    up = await fetch(`${base}/api/info`).then((r) => r.ok, () => false);
  }
  check(up, 'oyun açıldı');
  for (const p of ['/', '/play', '/sounds/fanfar.mp3', '/content/trivia.json']) check((await fetch(base + p)).ok, `${p} geliyor`);
  const { real } = await (await fetch(`${base}/api/memes`)).json();
  const clips = Object.values(real).flat();
  check(clips.length >= 100, `${clips.length} klip hazır`);
  check((await fetch(base + clips[0].url, { headers: { range: 'bytes=0-99' } })).status === 206, 'klip oynatılabiliyor');
  // Az film olursa oyun emoji sorularına döner
  const films = Object.values(await (await fetch(`${base}/api/frames`)).json());
  check(films.length >= 100 && films.every((f) => f.length === 4), `${films.length} filmin kareleri hazır`);
  check((await fetch(base + films[0][0])).headers.get('content-type') === 'image/webp', 'film karesi geliyor');
  // Android'in ham yolladığı HEIC foto: gerçek yükleme yolundan geçip webp olmalı
  const talk = (path, hello, want) => new Promise((ok, no) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`);
    ws.onopen = () => ws.send(JSON.stringify(hello));
    ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.type === want) ok({ ws, m }); };
    ws.onerror = () => no(new Error(`${path} bağlanamadı`));
  });
  const phone = await talk('/ws/phone', { type: 'hello' }, 'welcome');
  const tv = await talk('/ws/host', { type: 'host_hello' }, 'host_welcome');
  tv.ws.send(JSON.stringify({ type: 'photos_open', open: true }));
  await new Promise((r) => setTimeout(r, 500));
  const heic = readFileSync(new URL('../../test/ornekler/dikey.heic', import.meta.url));
  const res = await fetch(`${base}/api/photos?pid=${phone.m.playerId}`, { method: 'POST', body: heic, headers: { 'x-player-key': phone.m.key } });
  const sent = await res.json();
  check(res.ok && sent.photo.url.endsWith('.webp') && (await fetch(base + sent.photo.url)).ok, `HEIC foto yüklendi ve çevrildi ${sent.error ?? ''}`.trim());
} catch (e) {
  failed = true;
  console.log(`❌ ${e.message}`);
} finally {
  if (win) spawnSync('taskkill', ['/pid', String(game.pid), '/t', '/f']);
  else process.kill(-game.pid);
}
process.exit(failed ? 1 : 0);
