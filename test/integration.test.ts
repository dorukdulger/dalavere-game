import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createApp, type App } from '../src/server/app';
import { MAX_PLAYERS } from '../src/shared/constants';
import {
  CLOSE_ROOM_FULL, WS_HOST_PATH, WS_PHONE_PATH, type ServerToHost, type ServerToPhone,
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

async function phone(playerId?: string) {
  const p = socket(WS_PHONE_PATH);
  await p.ready;
  p.send({ type: 'hello', playerId });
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
    for (let i = 0; i < MAX_PLAYERS; i++) {
      const p = await phone();
      const w = await p.next<Extract<ServerToPhone, { type: 'welcome' }>>((m) => m.type === 'welcome');
      phones.push(p);
      ids.push(w.playerId);
    }
    expect(new Set(ids).size).toBe(MAX_PLAYERS);

    // 13.
    const extra = await phone();
    const rej = await extra.next<Extract<ServerToPhone, { type: 'rejected' }>>((m) => m.type === 'rejected');
    expect(rej.message).toMatch(/Oda dolu/);
    const code = await new Promise<number>((r) => extra.ws.on('close', (c) => r(c)));
    expect(code).toBe(CLOSE_ROOM_FULL);

    // Sekme yenileme: eski bağlantı kapanır, aynı kimlikle yeni bağlantı
    phones[0]!.ws.close();
    await host.next<ServerToHost>((m) => m.type === 'players' && m.players.find((p: any) => p.id === ids[0])?.connected === false);
    const again = await phone(ids[0]);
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

  it('bozuk girdiyi temizler', async () => {
    const { sanitizeInput } = await import('../src/shared/protocol');
    expect(sanitizeInput({ stick: { x: 9, y: 'a' }, buttons: { a: 1, b: true } })).toEqual({ stick: { x: 1, y: 0 }, buttons: { a: false, b: true } });
    expect(sanitizeInput(null)).toBeNull();
  });
});
