import { mkdtemp, rm } from 'node:fs/promises';
import type { IncomingMessage } from 'node:http';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { Access } from '../src/server/access';
import { createApp, type App } from '../src/server/app';
import { CLOSE_NOT_TV, WS_HOST_PATH, WS_PHONE_PATH } from '../src/shared/protocol';

let root: string;
let app: App;
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'yp-erisim-'));
  app = await createApp({ port: 0, host: '127.0.0.1', mode: 'api-only', root, log: () => undefined });
});
afterAll(async () => {
  await app.close();
  await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
});

/** Bağlanır, selam verir; istenen mesajı ya da kapanış kodunu döndürür */
function talk(path: string, hello: unknown, type: string, headers: Record<string, string> = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${app.port}${path}`, { headers });
  const got = new Promise<any>((res) => {
    ws.on('message', (d) => {
      const m = JSON.parse(String(d));
      if (m.type === type) res(m);
    });
    ws.on('close', (code) => res({ closed: code }));
    ws.on('error', () => res({ refused: true }));
  });
  ws.on('open', () => ws.send(JSON.stringify(hello)));
  return got.finally(() => ws.terminate());
}
const host = (path = WS_HOST_PATH, headers = {}) => talk(path, { type: 'host_hello' }, 'host_welcome', headers);

describe('oyuncu anahtarı', () => {
  it('başkasının kimliğiyle gelen yeni oyuncu sayılır; anahtarı olan geri döner', async () => {
    const a = await talk(WS_PHONE_PATH, { type: 'hello' }, 'welcome');
    for (const key of [undefined, '', 'x', 'é'.repeat(16), 5]) {
      const thief = await talk(WS_PHONE_PATH, { type: 'hello', playerId: a.playerId, key }, 'welcome');
      expect(thief.playerId).not.toBe(a.playerId);
      expect(thief.resumed).toBe(false);
    }
    expect(await talk(WS_PHONE_PATH, { type: 'hello', playerId: a.playerId, key: a.key }, 'welcome')).toMatchObject({ playerId: a.playerId, resumed: true });
  });

  it('anahtar başka telefonlara gitmez', async () => {
    const a = await talk(WS_PHONE_PATH, { type: 'hello' }, 'welcome');
    const seen = await talk(WS_PHONE_PATH, { type: 'hello' }, 'players');
    expect(JSON.stringify(seen)).toContain(a.playerId);
    expect(JSON.stringify(seen)).not.toContain(a.key);
  });

  it('sunucu yeniden açılınca anahtarlar geçerli kalır; dosya yoksa yeni ve farklı üretilir', async () => {
    const file = join(root, 'data', 'secret');
    const [a, b] = [await Access.load(file, () => undefined), await Access.load(file, () => undefined)];
    expect(a.playerKey('p')).toBe(b.playerKey('p'));
    const other = await Access.load(join(root, 'baska', 'secret'), () => undefined);
    expect(other.playerKey('p')).not.toBe(a.playerKey('p'));
    expect(a.playerKey('p')).not.toBe(a.playerKey('q'));
  });
});

describe('büyük ekran', () => {
  const evil = { origin: 'https://evil.example' };

  it('bu bilgisayardan açılır; başka sitenin sayfası bağlanamaz', async () => {
    expect((await host()).type).toBe('host_welcome');
    expect((await host(WS_HOST_PATH, { origin: `http://127.0.0.1:${app.port}` })).type).toBe('host_welcome');
    expect(await host(WS_HOST_PATH, evil)).toEqual({ refused: true });
    expect(await talk(WS_PHONE_PATH, { type: 'hello' }, 'welcome', evil)).toEqual({ refused: true });
  });

  it('bu bilgisayara yönlenen yabancı alan adı ve tünel açamaz; ?tv= anahtarı açar', async () => {
    const rebind = { host: 'evil.example', origin: 'http://evil.example' };
    expect(await host(WS_HOST_PATH, rebind)).toEqual({ closed: CLOSE_NOT_TV });
    expect(await host(WS_HOST_PATH, { 'x-forwarded-for': '203.0.113.5' })).toEqual({ closed: CLOSE_NOT_TV });
    expect(await host(`${WS_HOST_PATH}?tv=yanlis`, rebind)).toEqual({ closed: CLOSE_NOT_TV });
    expect((await host(`${WS_HOST_PATH}?tv=${app.tvKey}`, rebind)).type).toBe('host_welcome');
  });

  it('ağdaki başka cihaz anahtarsız açamaz', async () => {
    const access = await Access.load(join(root, 'data', 'secret'), () => undefined);
    const req = (remoteAddress: string, h = '192.168.1.20:3000') => ({ headers: { host: h }, socket: { remoteAddress } }) as unknown as IncomingMessage;
    const at = (q = '') => new URL(`http://x/ws/host${q}`);
    expect(access.isTv(req('203.0.113.9'), at())).toBe(false);
    expect(access.isTv(req('::ffff:203.0.113.9'), at())).toBe(false);
    expect(access.isTv(req('203.0.113.9'), at(`?tv=${access.tvKey}`))).toBe(true);
    expect(access.isTv(req('::ffff:127.0.0.1', 'localhost:3000'), at())).toBe(true);
    expect(access.isTv(req('::1', '[::1]:3000'), at())).toBe(true);
  });

  it('foto listesi yalnız büyük ekrana verilir', async () => {
    const url = `http://127.0.0.1:${app.port}/api/photos`;
    expect((await fetch(url)).status).toBe(200);
    expect((await fetch(url, { headers: { 'x-forwarded-for': '203.0.113.5' } })).status).toBe(403);
  });
});

it('reddedilen bağlantının yolladığı bozuk veri sunucuyu düşürmez', async () => {
  await new Promise<void>((res) => {
    const s = connect(app.port, '127.0.0.1', () => s.write(`GET ${WS_HOST_PATH} HTTP/1.1\r\nHost: evil.example\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`));
    s.once('data', () => s.write(Buffer.from([0xff, 0xff, 0xff, 0xff, 0xff])));
    s.on('error', () => undefined);
    s.on('close', () => res());
  });
  expect((await fetch(`http://127.0.0.1:${app.port}/api/info`)).status).toBe(200);
});

it('bozuk adres sunucuyu düşürmez', async () => {
  const raw = (line: string, upgrade: boolean) => new Promise<string>((res) => {
    let out = '';
    const s = connect(app.port, '127.0.0.1', () => s.write(`GET ${line} HTTP/1.1\r\nHost: x\r\n${upgrade ? 'Connection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n' : 'Connection: close\r\n'}\r\n`));
    s.on('data', (d) => (out += d));
    s.on('error', () => undefined);
    s.on('close', () => res(out));
  });
  expect(await raw('//', true)).toBe('');
  expect(await raw('/baska', true)).toBe('');
  expect(await raw('//', false)).toMatch(/^HTTP\/1\.1 400/);
  expect((await fetch(`http://127.0.0.1:${app.port}/api/info`)).status).toBe(200);
});
