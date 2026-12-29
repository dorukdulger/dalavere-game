import { readdirSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { MIME, createApp, type App } from '../src/server/app';
import { BROADCAST_COST, RATE_BURST, RATE_PER_SECOND, RateLimit } from '../src/server/limits';
import { PhotoStore } from '../src/server/photos';
import { PHOTO_MAX_PER_PLAYER } from '../src/shared/photos';
import { PLAYER_KEY_HEADER, WS_HOST_PATH, WS_PHONE_PATH } from '../src/shared/protocol';

let root: string;
let app: App;
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'yp-sinir-'));
  app = await createApp({ port: 0, host: '127.0.0.1', mode: 'api-only', root, log: () => undefined });
});
afterAll(async () => {
  await app.close();
  await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
});

const jpeg = () => sharp({ create: { width: 40, height: 30, channels: 3, background: '#c33' } }).jpeg().toBuffer();
const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"><rect width="40" height="30" fill="red"/></svg>');

/** Bağlanır ve istenen türde ilk mesajı bekler; soket açık kalır */
function open(path: string, hello: unknown, type: string) {
  const ws = new WebSocket(`ws://127.0.0.1:${app.port}${path}`);
  const seen: any[] = [];
  const got = new Promise<any>((res) => ws.on('message', (d) => {
    const m = JSON.parse(String(d));
    seen.push(m);
    if (m.type === type) res(m);
  }));
  ws.on('open', () => ws.send(JSON.stringify(hello)));
  return got.then((first) => ({ ws, seen, first }));
}

describe('mesaj hızı', () => {
  it('normal oyun hızı hiç takılmaz, sel kesilir ve durunca hak geri gelir', () => {
    const calm = new RateLimit(0);
    for (let t = 0; t < 60_000; t += 1000 / 60) expect(calm.take(1, t)).toBe(true); // saniyede 60 girdi
    const flood = new RateLimit(0);
    let passed = 0;
    for (let i = 0; i < 5000; i++) if (flood.take(1, 0)) passed++;
    expect(passed).toBe(RATE_BURST);
    expect(flood.take(1, (1000 / RATE_PER_SECOND) * 2)).toBe(true);
  });

  it('bir telefonun mesaj seli öteki telefonlara çoğalarak gitmez', async () => {
    const a = await open(WS_PHONE_PATH, { type: 'hello' }, 'welcome');
    const b = await open(WS_PHONE_PATH, { type: 'hello' }, 'welcome');
    b.seen.length = 0;
    for (let i = 0; i < 2000; i++) a.ws.send(JSON.stringify({ type: 'ready', ready: i % 2 === 0 }));
    // Sel bitti mi: hak yeniden dolunca ad değişikliği b'ye ulaşır
    await new Promise((r) => setTimeout(r, 400));
    a.ws.send(JSON.stringify({ type: 'profile', name: 'Selden Sonra' }));
    await expect.poll(() => b.seen.some((m) => m.type === 'players' && m.players.some((p: any) => p.name === 'Selden Sonra'))).toBe(true);
    expect(b.seen.length).toBeLessThan((RATE_BURST + RATE_PER_SECOND * 2) / BROADCAST_COST);
    a.ws.terminate();
    b.ws.terminate();
  });
});

describe('HTTP', () => {
  const at = (p: string) => `http://127.0.0.1:${app.port}${p}`;

  it('güvenlik başlıkları her cevapta var', async () => {
    for (const p of ['/api/info', '/yok', '/api/qr?text=a']) {
      const h = (await fetch(at(p))).headers;
      expect(h.get('content-security-policy'), p).toContain("frame-ancestors 'none'");
      expect(h.get('x-content-type-options')).toBe('nosniff');
      expect(h.get('referrer-policy')).toBe('no-referrer');
    }
  });

  it('dist ve public içindeki her dosya türünün adı belli (nosniff altında türü bilinmeyen ses ve betik çalmaz)', () => {
    const files = readdirSync('public', { recursive: true, encoding: 'utf8' }).filter((f) => /\.\w+$/.test(f) && !f.endsWith('.md'));
    expect(files.length).toBeGreaterThan(5);
    for (const f of [...files, 'a.html', 'a.js', 'a.css', 'a.woff2']) expect(MIME[extname(f)], f).toBeTruthy();
  });

  it('cevap dosyaları ve film kareleri yalnız büyük ekrana verilir', async () => {
    const away = { headers: { 'x-forwarded-for': '203.0.113.5' } }; // uzaktaki cihaz sayılır
    for (const p of ['/content/trivia.json', '/api/frames']) {
      expect((await fetch(at(p), away)).status, p).toBe(403);
      expect((await fetch(at(`${p}?tv=${app.tvKey}`), away)).status, p).not.toBe(403);
      expect((await fetch(at(p))).status, p).not.toBe(403);
    }
  });

  it('aynı anda gelen çok sayıda yükleme bekletilir, kişi başı sınır aşılmaz, sonra yenisi alınır', async () => {
    const { ws, first } = await open(WS_PHONE_PATH, { type: 'hello' }, 'welcome');
    const tv = await open(WS_HOST_PATH, { type: 'host_hello' }, 'host_welcome');
    tv.ws.send(JSON.stringify({ type: 'photos_open', open: true }));
    const send = async (body: Buffer) => (await fetch(at(`/api/photos?pid=${first.playerId}`), { method: 'POST', body: new Uint8Array(body), headers: { [PLAYER_KEY_HEADER]: first.key } })).status;
    const photo = await jpeg();
    await expect.poll(() => send(svg)).toBe(415); // yükleme açılana kadar 403
    const many = await Promise.all(Array.from({ length: 40 }, () => send(photo)));
    expect(many.filter((s) => s === 200)).toHaveLength(PHOTO_MAX_PER_PLAYER);
    expect(many.every((s) => s === 200 || s === 409 || s === 503)).toBe(true);
    expect(await send(photo)).toBe(409); // takılı kalmadı: 503 değil, "en fazla 10 foto"
    ws.terminate();
    tv.ws.terminate();
  });
});

describe('foto türü', () => {
  it('jpeg, png ve webp alınır; svg, tiff, gif ve düz metin çözücüye ulaşmaz', async () => {
    const store = new PhotoStore(join(root, 'foto'));
    const img = sharp(await jpeg());
    for (const ok of [await img.clone().jpeg().toBuffer(), await img.clone().png().toBuffer(), await img.clone().webp().toBuffer()]) {
      expect(await store.add('p', ok)).toMatchObject({ ok: true });
    }
    for (const bad of [svg, await img.clone().tiff().toBuffer(), await img.clone().gif().toBuffer(), Buffer.from('merhaba')]) {
      expect(await store.add('p', bad)).toMatchObject({ ok: false, status: 415 });
    }
  });
});
