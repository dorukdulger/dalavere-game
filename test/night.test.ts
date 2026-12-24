import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { Access } from '../src/server/access';
import { createApp } from '../src/server/app';
import { Room } from '../src/server/room';
import { NIGHT_MAX_AGE_MS, parseNight, parseSaved, type NightSave } from '../src/shared/night';
import { WS_HOST_PATH, WS_PHONE_PATH, type PlayerInfo } from '../src/shared/protocol';

const player = (id: string, name: string, colorIndex: number, hat: number): PlayerInfo =>
  ({ id, name, colorIndex, hat, ready: true, connected: true, fake: false });

const night = (over: Partial<NightSave> = {}): NightSave => ({
  v: 1, round: 3, totalRounds: 10, mode: 'mixed', gameIds: ['trivia', 'zoomies'], bag: ['zoomies'], lastGameId: 'trivia',
  scores: { totals: { a: 7, b: 4 }, places: { a: [1, 1, 2], b: [2, 2, 1] } },
  players: [player('a', 'Ayşe', 4, 6), player('b', 'Bora', 2, 1)],
  extra: { maxPossible: 12 }, ...over,
});

describe('gece kaydı', () => {
  it('sağlam kaydı kabul eder, bozuğunu ve eskisini eler', () => {
    expect(parseNight(night())).toEqual(night());
    for (const bad of [null, 5, {}, night({ v: 2 as 1 }), night({ round: 11 }), night({ round: 1.5 }), night({ gameIds: [] }), night({ players: [{ id: 1 }] as never }), night({ scores: null as never })]) {
      expect(parseNight(bad)).toBeNull();
    }
    expect(parseSaved({ savedAt: 1000, night: night() }, 2000)?.night.round).toBe(3);
    expect(parseSaved({ savedAt: 1000, night: night() }, 1001 + NIGHT_MAX_AGE_MS)).toBeNull();
    // eski biçim (last-game.json)
    expect(parseSaved({ savedAt: '2026-12-01T00:00:00Z', data: {} }, 0)).toBeNull();
  });
});

describe('oda: dönen oyuncu ve şapka', () => {
  it('kayıtlı oyuncu aynı kimlikle adını, rengini, şapkasını geri alır; doluysa boş olanı alır', () => {
    let n = 0;
    const room = new Room(() => `yeni${n++}`);
    room.remember([player('a', 'Ayşe', 4, 6), { ...player('s', 'Sahte', 5, 7), fake: true }, player('b', 'Bora', 0, 0)]);
    expect(room.size).toBe(0);
    const a = room.join('a', 1);
    expect(a.ok && a.resumed && a.player).toMatchObject({ id: 'a', name: 'Ayşe', colorIndex: 4, hat: 6, ready: false, connected: true });
    expect(room.join('s', 1)).toMatchObject({ ok: true, resumed: false });
    // 's' yerine gelen yeni oyuncu 0. rengi ve şapkayı aldı; Bora dönünce başkasını alır
    const b = room.join('b', 1);
    expect(b.ok && b.player.id).toBe('b');
    expect(b.ok && b.player.colorIndex).not.toBe(0);
    expect(b.ok && b.player.hat).not.toBe(0);
  });

  it('lobide uzun süre kopup silinen de kendi kimliğiyle döner', () => {
    const room = new Room(() => 'x');
    room.join(undefined, 0);
    room.setProfile('x', { name: 'Can', colorIndex: 7, hat: 9 });
    room.disconnect('x', 0);
    expect(room.prune(10 * 60_000)).toEqual(['x']);
    expect(room.join('x', 10 * 60_000)).toMatchObject({ ok: true, resumed: true, player: { name: 'Can', colorIndex: 7, hat: 9 } });
  });

  it('aynı şapkayı iki kişi takamaz, geçersiz şapka yok sayılır', () => {
    let n = 0;
    const room = new Room(() => `p${n++}`);
    room.join(undefined, 0);
    room.join(undefined, 0);
    expect(room.setProfile('p1', { hat: 0 })).toBe(false);
    expect(room.setProfile('p1', { hat: 99 })).toBe(false);
    expect(room.setProfile('p1', { hat: 5 })).toBe(true);
    expect(room.setProfile('p0', { hat: 5 })).toBe(false);
    expect(room.get('p1')!.hat).toBe(5);
  });
});

describe('sunucu geceyi diske yazar ve açılışta geri verir', () => {
  let root: string;
  beforeAll(async () => { root = await mkdtemp(join(tmpdir(), 'gece-')); });
  afterAll(async () => { await rm(root, { recursive: true, force: true }); });

  const start = () => createApp({ port: 0, host: '127.0.0.1', mode: 'api-only', root, log: () => undefined });
  const talk = async (port: number, path: string, hello: unknown, type: string) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`);
    const got = new Promise<any>((res) => ws.on('message', (d) => { const m = JSON.parse(String(d)); if (m.type === type) res(m); }));
    await new Promise((r) => ws.on('open', r));
    ws.send(JSON.stringify(hello));
    return { ws, msg: await got };
  };

  it('kaydet, kapat, aç: kayıt gelir ve telefon aynı oyuncu olur; null silince dosya gider', async () => {
    let app = await start();
    let h = await talk(app.port, WS_HOST_PATH, { type: 'host_hello' }, 'host_welcome');
    expect(h.msg.saved).toBeNull();
    h.ws.send(JSON.stringify({ type: 'save_night', night: { bozuk: true } }));
    h.ws.send(JSON.stringify({ type: 'save_night', night: night() }));
    // aynı soketten sonraki mesaj işlendiyse kayıt da işlenmiştir
    await talk(app.port, WS_HOST_PATH, { type: 'host_hello' }, 'host_welcome').then((x) => expect(x.msg.saved.night).toEqual(night()));
    await app.close();

    app = await start();
    h = await talk(app.port, WS_HOST_PATH, { type: 'host_hello' }, 'host_welcome');
    expect(h.msg.saved.night).toEqual(night());
    const p = await talk(app.port, WS_PHONE_PATH, { type: 'hello', playerId: 'a', key: (await Access.load(join(root, 'data', 'secret'), () => undefined)).playerKey('a') }, 'welcome');
    expect(p.msg).toMatchObject({ playerId: 'a', resumed: true });
    expect(app.room.get('a')!.name).toBe('Ayşe');
    h.ws.send(JSON.stringify({ type: 'save_night', night: null }));
    await talk(app.port, WS_HOST_PATH, { type: 'host_hello' }, 'host_welcome').then((x) => expect(x.msg.saved).toBeNull());
    await app.close();
    await expect(readFile(join(root, 'data', 'night.json'))).rejects.toThrow();
  });

  it('bozuk dosya sunucuyu düşürmez', async () => {
    await mkdir(join(root, 'data'), { recursive: true });
    await writeFile(join(root, 'data', 'night.json'), '{yarım');
    const app = await start();
    expect((await talk(app.port, WS_HOST_PATH, { type: 'host_hello' }, 'host_welcome')).msg.saved).toBeNull();
    await app.close();
  });
});
