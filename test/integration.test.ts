import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createApp, type App } from '../src/server/app';
import { MAX_PLAYERS } from '../src/shared/constants';
import {
  CLOSE_KICKED, CLOSE_ROOM_FULL, PLAYER_KEY_HEADER, WS_HOST_PATH, WS_PHONE_PATH, type ServerToHost, type ServerToPhone,
} from '../src/shared/protocol';

let app: App;
let base: string;
const open: WebSocket[] = [];

beforeAll(async () => {
  app = await createApp({ port: 0, host: '127.0.0.1', mode: 'api-only', heartbeatMs: 200, log: () => undefined });
  base = `ws://127.0.0.1:${app.port}`;
});
afterAll(async () => {
  open.forEach((w) => w.terminate());
  await app.close();
});

function socket(path: string) {
  const ws = new WebSocket(base + path);
  open.push(ws);
  const inbox: unknown[] = [];
  const waiters: { pred: (m: any) => boolean; res: (m: any) => void }[] = [];
  ws.on('message', (d) => {
    const m = JSON.parse(String(d));
    inbox.push(m);
    for (const w of [...waiters]) if (w.pred(m)) {
      waiters.splice(waiters.indexOf(w), 1);
      w.res(m);
    }
  });
  const next = <T>(pred: (m: any) => boolean, ms = 2000) =>
    new Promise<T>((res, rej) => {
      const found = inbox.find(pred);
      if (found) {
        inbox.splice(inbox.indexOf(found), 1);
        return res(found as T);
      }
      const t = setTimeout(() => rej(new Error('zaman aşımı')), ms);
      waiters.push({ pred, res: (m) => (clearTimeout(t), res(m)) });
    });
  const ready = new Promise<void>((r) => ws.on('open', () => r()));
  return { ws, next, ready, send: (m: unknown) => ws.send(JSON.stringify(m)) };
}

async function phone(playerId?: string, key?: string) {
  const p = socket(WS_PHONE_PATH);
  await p.ready;
  p.send({ type: 'hello', playerId, key });
  return p;
}

describe('sunucu', () => {
  it('12 telefon katılır, 13. reddedilir; yenilenen telefon aynı oyuncu olarak döner; kopunca girdi sıfırlanır', async () => {
    const host = socket(WS_HOST_PATH);
    await host.ready;
    host.send({ type: 'host_hello' });
    await host.next<ServerToHost>((m) => m.type === 'host_welcome');

    const phones = [];
    const ids: string[] = [];
    const keys: string[] = [];
    for (let i = 0; i < MAX_PLAYERS; i++) {
      const p = await phone();
      const w = await p.next<Extract<ServerToPhone, { type: 'welcome' }>>((m) => m.type === 'welcome');
      phones.push(p);
      ids.push(w.playerId);
      keys.push(w.key);
    }
    expect(new Set(ids).size).toBe(MAX_PLAYERS);

    // Uykudan dönen telefon bağlantının yaşadığını yoklar
    phones[1]!.send({ type: 'ping' });
    expect(await phones[1]!.next((m) => m.type === 'pong')).toEqual({ type: 'pong' });

    // 13.
    const extra = await phone();
    const rej = await extra.next<Extract<ServerToPhone, { type: 'rejected' }>>((m) => m.type === 'rejected');
    expect(rej.message).toMatch(/Oda dolu/);
    const code = await new Promise<number>((r) => extra.ws.on('close', (c) => r(c)));
    expect(code).toBe(CLOSE_ROOM_FULL);

    // Sekme yenileme: eski bağlantı kapanır, aynı kimlikle yeni bağlantı
    phones[0]!.ws.close();
    await host.next<ServerToHost>((m) => m.type === 'players' && m.players.find((p: any) => p.id === ids[0])?.connected === false);
    const again = await phone(ids[0], keys[0]);
    const w2 = await again.next<Extract<ServerToPhone, { type: 'welcome' }>>((m) => m.type === 'welcome');
    expect(w2.playerId).toBe(ids[0]);
    expect(w2.resumed).toBe(true);
    expect(app.room.size).toBe(MAX_PLAYERS);

    // Düğmeye basılıyken bağlantı kopar → büyük ekrana boş girdi gider
    again.send({ type: 'input', seq: 1, state: { stick: { x: 1, y: 0 }, buttons: { jump: true } } });
    const pressed = await host.next<Extract<ServerToHost, { type: 'input' }>>((m) => m.type === 'input' && m.playerId === ids[0] && m.state.buttons.jump === true);
    expect(pressed.state.stick.x).toBe(1);
    again.ws.terminate();
    const released = await host.next<Extract<ServerToHost, { type: 'input' }>>((m) => m.type === 'input' && m.playerId === ids[0] && !m.state.buttons.jump);
    expect(released.state.stick).toEqual({ x: 0, y: 0 });
  });

  it('kilitlenen telefonu (pong vermeyen) kalp atışıyla düşürür ve girdisini sıfırlar', async () => {
    const app2 = await createApp({ port: 0, host: '127.0.0.1', mode: 'api-only', heartbeatMs: 150, log: () => undefined });
    try {
      const ws = new WebSocket(`ws://127.0.0.1:${app2.port}${WS_PHONE_PATH}`, { autoPong: false });
      await new Promise<void>((r) => ws.on('open', () => r()));
      ws.send(JSON.stringify({ type: 'hello' }));
      await new Promise<void>((r) => ws.on('message', () => r()));
      expect(app2.room.list()[0]?.connected).toBe(true);
      await new Promise((r) => setTimeout(r, 600));
      expect(app2.room.list()[0]?.connected).toBe(false);
      ws.terminate();
    } finally {
      await app2.close();
    }
  });

  it('tanıtımda "Hazırım" büyük ekrana iletilir', async () => {
    // İlk test odayı doldurur: boş odayla ayrı sunucu
    const app2 = await createApp({ port: 0, host: '127.0.0.1', mode: 'api-only', log: () => undefined });
    const prev = base;
    base = `ws://127.0.0.1:${app2.port}`;
    try {
      const host = socket(WS_HOST_PATH);
      await host.ready;
      host.send({ type: 'host_hello' });
      await host.next<ServerToHost>((m) => m.type === 'host_welcome');
      const p = await phone();
      const w = await p.next<Extract<ServerToPhone, { type: 'welcome' }>>((m) => m.type === 'welcome');
      p.send({ type: 'intro_ready' });
      const r = await host.next<Extract<ServerToHost, { type: 'intro_ready' }>>((m) => m.type === 'intro_ready');
      expect(r.playerId).toBe(w.playerId);
    } finally {
      base = prev;
      await app2.close();
    }
  });

  it('yönetici: komutu yalnız o yollayabilir; büyük ekran ya da kendisi yöneticiliği devreder', async () => {
    const app2 = await createApp({ port: 0, host: '127.0.0.1', mode: 'api-only', log: () => undefined });
    const prev = base;
    base = `ws://127.0.0.1:${app2.port}`;
    try {
      const host = socket(WS_HOST_PATH);
      await host.ready;
      host.send({ type: 'host_hello' });
      await host.next<ServerToHost>((m) => m.type === 'host_welcome');
      const join = async () => {
        const p = await phone();
        const w = await p.next<Extract<ServerToPhone, { type: 'welcome' }>>((m) => m.type === 'welcome');
        return { ...p, id: w.playerId };
      };
      const a = await join();
      const b = await join();
      const admin = (id: string) => (m: any) => m.type === 'players' && m.players.length === 2 && m.players.find((p: any) => p.admin)?.id === id;
      await host.next(admin(a.id));
      // b yönetici değil: komutu ve devretmesi sayılmaz. Ardından gelen a'nın komutu ilk ulaşan olmalı
      b.send({ type: 'admin', command: 'menu' });
      b.send({ type: 'set_admin', playerId: b.id });
      b.send({ type: 'intro_ready' });
      await host.next((m) => m.type === 'intro_ready');
      a.send({ type: 'admin', command: 'uydurma' });
      a.send({ type: 'admin', command: 'next' });
      expect(await host.next<any>((m) => m.type === 'admin')).toMatchObject({ command: 'next' });
      a.send({ type: 'set_admin', playerId: b.id });
      await host.next(admin(b.id));
      host.send({ type: 'set_admin', playerId: a.id });
      await host.next(admin(a.id));
      // Süren oyunu kesme komutu yok; oyun başlayınca kimse çıkarılamaz
      a.send({ type: 'admin', command: 'cancel' });
      a.send({ type: 'admin', command: 'menu' });
      expect(await host.next<any>((m) => m.type === 'admin' && m.command !== 'next')).toMatchObject({ command: 'menu' });
      host.send({ type: 'phase', phase: 'game' });
      await expect.poll(() => app2.room.phase).toBe('game');
      a.send({ type: 'kick', playerId: b.id });
      a.send({ type: 'ping' });
      await a.next((m) => m.type === 'pong');
      expect(app2.room.size).toBe(2);
      host.send({ type: 'phase', phase: 'lobby' });
      await expect.poll(() => app2.room.phase).toBe('lobby');
      const closed = new Promise<number>((r) => b.ws.on('close', r));
      a.send({ type: 'kick', playerId: b.id });
      expect(await closed).toBe(CLOSE_KICKED);
      await host.next((m) => m.type === 'players' && m.players.length === 1);
    } finally {
      base = prev;
      await app2.close();
    }
  });

  it('bozuk girdiyi temizler', async () => {
    const { sanitizeInput } = await import('../src/shared/protocol');
    expect(sanitizeInput({ stick: { x: 9, y: 'a' }, buttons: { a: 1, b: true } })).toEqual({ stick: { x: 1, y: 0 }, buttons: { a: false, b: true } });
    expect(sanitizeInput(null)).toBeNull();
  });
});

describe('2026 foto sunumu: yükleme', () => {
  it('kapalıyken reddeder; webp\'ye çevirir (≤1920); 11. foto ve başkasının silmesi reddedilir', async () => {
    const { mkdtemp, rm } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const sharp = (await import('sharp')).default;
    const root = await mkdtemp(join(tmpdir(), 'yp-photos-'));
    const app2 = await createApp({ port: 0, host: '127.0.0.1', mode: 'api-only', root, log: () => undefined });
    const prev = base;
    base = `ws://127.0.0.1:${app2.port}`;
    const http = `http://127.0.0.1:${app2.port}`;
    try {
      const host = socket(WS_HOST_PATH);
      await host.ready;
      host.send({ type: 'host_hello' });
      await host.next<ServerToHost>((m) => m.type === 'host_welcome');
      const a = await phone();
      const { playerId: aid, key: akey } = await a.next<Extract<ServerToPhone, { type: 'welcome' }>>((m) => m.type === 'welcome');
      const b = await phone();
      const { playerId: bid, key: bkey } = await b.next<Extract<ServerToPhone, { type: 'welcome' }>>((m) => m.type === 'welcome');
      const st = await a.next<Extract<ServerToPhone, { type: 'photos' }>>((m) => m.type === 'photos');
      expect(st.open).toBe(false);

      // 4000×3000 JPEG (telefon kamerası gibi)
      const big = await sharp({ create: { width: 4000, height: 3000, channels: 3, background: '#3a7' } }).jpeg().toBuffer();
      const up = (pid: string, body: Buffer, key = akey) => fetch(`${http}/api/photos?pid=${pid}`, { method: 'POST', body: new Uint8Array(body), headers: { 'content-type': 'image/jpeg', [PLAYER_KEY_HEADER]: key } });
      const del = (pid: string, key: string) => fetch(`${http}/api/photos/${photo.id}?pid=${pid}`, { method: 'DELETE', headers: { [PLAYER_KEY_HEADER]: key } });

      expect((await up(aid, big)).status).toBe(403); // kapalı
      host.send({ type: 'photos_open', open: true, reset: true });
      await a.next<Extract<ServerToPhone, { type: 'photos' }>>((m) => m.type === 'photos' && m.open);

      const r = await up(aid, big);
      expect(r.status).toBe(200);
      const { photo } = (await r.json()) as { photo: { id: string; url: string; pid: string } };
      expect(photo.pid).toBe(aid);
      expect(photo.url).toMatch(/\.webp$/);
      const count = await host.next<Extract<ServerToHost, { type: 'photo_count' }>>((m) => m.type === 'photo_count');
      expect(count).toMatchObject({ playerId: aid, count: 1 });
      const mine = await a.next<Extract<ServerToPhone, { type: 'photos' }>>((m) => m.type === 'photos' && m.mine.length === 1);
      expect(mine.mine[0]!.id).toBe(photo.id);

      const file = await fetch(http + photo.url);
      expect(file.headers.get('content-type')).toBe('image/webp');
      const meta = await sharp(Buffer.from(await file.arrayBuffer())).metadata();
      expect(meta.format).toBe('webp');
      expect(Math.max(meta.width!, meta.height!)).toBe(1920);

      // Bozuk dosya
      expect((await up(aid, Buffer.from('foto değil'))).status).toBe(415);
      // Sınır: 10
      const small = await sharp({ create: { width: 300, height: 200, channels: 3, background: '#a37' } }).jpeg().toBuffer();
      const rest = await Promise.all(Array.from({ length: 10 }, () => up(aid, small)));
      expect(rest.filter((x) => x.status === 200)).toHaveLength(9);
      expect(rest.filter((x) => x.status === 409)).toHaveLength(1);

      // Başkasının fotosu silinemez; sahibi silebilir
      expect((await del(bid, bkey)).status).toBe(404);
      expect((await del(aid, bkey)).status).toBe(403); // kimliği bilmek yetmez
      expect((await up(aid, small, bkey)).status).toBe(403);
      expect((await del(aid, akey)).status).toBe(200);
      const all = (await (await fetch(`${http}/api/photos`)).json()) as { photos: unknown[] };
      expect(all.photos).toHaveLength(9);
      // Odada olmayan
      expect((await up('yok', small)).status).toBe(403);

      // Yeni gece: sıfırlanır
      host.send({ type: 'photos_open', open: true, reset: true });
      await a.next<Extract<ServerToPhone, { type: 'photos' }>>((m) => m.type === 'photos' && m.mine.length === 0);
      expect(((await (await fetch(`${http}/api/photos`)).json()) as { photos: unknown[] }).photos).toHaveLength(0);
    } finally {
      base = prev;
      await app2.close();
      await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  });
});
