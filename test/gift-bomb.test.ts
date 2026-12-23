import { describe, expect, it } from 'vitest';
import { B, GiftSim, MAPS, giftCount, type SimEvent } from '../src/host/minigames/gift-bomb/sim';
import { makeRng } from '../src/shared/rng';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
const DT = 1 / 60;
const still = () => ({ x: 0, z: 0 });

/** Botlarla turu sonuna kadar oynat */
function playOut(n: number, seed: number, map = MAPS[seed % MAPS.length]!) {
  const rng = makeRng(seed);
  const sim = new GiftSim(ids(n), rng, map);
  const events: SimEvent[] = [];
  let broken = '';
  while (!sim.done && sim.time < 200) {
    const bots = new Map(sim.alive().map((p, i) => [p.id, sim.botSteer(p.id, sim.time * 0.7 + i)]));
    for (const [id, b] of bots) if (b.dash && rng.next() < 0.05) sim.dash(id);
    events.push(...sim.step(DT, (id) => bots.get(id)?.steer ?? still()));
    if (sim.players.some((p) => !(Math.abs(p.x) <= B.halfX && Math.abs(p.z) <= B.halfZ))) broken = 'salondan çıktı';
    if (new Set(sim.gifts.map((g) => g.holder)).size !== sim.gifts.length) broken = 'bir kişide iki hediye';
  }
  expect(broken).toBe('');
  return { sim, events };
}

describe('Hediye Bomba', () => {
  it('her kalabalıkta tek kişi kalır, tur 20-95 sn sürer, sıralama tam', () => {
    for (const n of [3, 4, 5, 6, 8, 10, 12]) for (let seed = 1; seed <= 6; seed++) {
      const { sim, events } = playOut(n, seed);
      expect(sim.alive(), `${n} kişi`).toHaveLength(1);
      expect(sim.time).toBeGreaterThan(20);
      expect(sim.time, `${n} kişi`).toBeLessThan(95);
      const r = sim.ranking();
      expect(r[0]).toEqual([sim.alive()[0]!.id]);
      expect(r.flat().sort()).toEqual(ids(n).sort());
      expect(events.filter((e) => e.type === 'pass').length).toBeGreaterThan(2);
    }
  });

  /** İki kişi yan yana, hediye a'nın elinde */
  function duel() {
    const sim = new GiftSim(ids(4), makeRng(3), MAPS[0], 0);
    while (!sim.gifts.length || sim.gifts[0]!.drop > 0) sim.step(DT, still);
    const g = sim.gifts[0]!;
    const a = sim.get(g.holder)!;
    const b = sim.players.find((p) => p !== a)!;
    sim.players.forEach((p, i) => Object.assign(p, { x: -14 + i * 9, z: 8.5 }));
    Object.assign(a, { x: 3, z: 8 });
    Object.assign(b, { x: 5.1, z: 8 });
    return { sim, g, a, b };
  }

  it('değince geçer; veren hemen geri almaz, alan sersemler', () => {
    const { sim, g, a, b } = duel();
    expect(sim.step(DT, still).map((e) => e.type)).toEqual(['pass']);
    expect(g.holder).toBe(b.id);
    expect(b.stun).toBeGreaterThan(0.5);
    for (let t = 0; t < B.safe - 0.1; t += DT) sim.step(DT, still);
    expect(g.holder).toBe(b.id);
    expect(a.safe).toBeGreaterThan(0);
  });

  it('nazar boncuğu bir kez geri teper', () => {
    const { sim, g, a, b } = duel();
    b.charm = true;
    expect(sim.step(DT, still)[0]).toMatchObject({ type: 'blocked', from: a.id, to: b.id });
    expect(g.holder).toBe(a.id);
    expect(b.charm).toBe(false);
    expect(a.stun).toBeGreaterThan(0);
  });

  it('kahve korumaz: hızlandırır ve ATIL çabuk yenilenir', () => {
    const { sim, g, b } = duel();
    b.coffee = B.coffeeTime;
    expect(sim.step(DT, still)[0]).toMatchObject({ type: 'pass', to: b.id });
    expect(g.holder).toBe(b.id);
    const run = (coffee: number) => {
      const s = new GiftSim(ids(4), makeRng(2), MAPS[0], 0);
      const p = s.players[0]!;
      Object.assign(p, { x: -12, z: 8.5, coffee });
      for (let i = 0; i < 60; i++) s.step(DT, (id) => (id === p.id ? { x: 1, z: 0 } : { x: 0, z: 0 }));
      expect(s.dash(p.id)).toBe(true);
      s.step(DT, still);
      return { x: p.x + 12, wait: p.dashCd };
    };
    expect(run(B.coffeeTime).x).toBeGreaterThan(run(0).x * 1.3);
    expect(run(B.coffeeTime).wait).toBeLessThan(run(0).wait / 2);
  });

  it('süre dolunca elindeki elenir, son anda veren bildirilir', () => {
    const { sim, g, a, b } = duel();
    g.fuse = 0.5;
    const ev: SimEvent[] = [];
    for (let k = 0; k < 40; k++) ev.push(...sim.step(DT, still));
    expect(ev.find((e) => e.type === 'boom')).toMatchObject({ id: b.id, late: a.id });
    expect(sim.alive()).toHaveLength(3);
  });

  it('ışıklar sönünce hediye eli boş birine ışınlanır, yeni sahibine vakit kalır', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const sim = new GiftSim(ids(7), makeRng(seed));
      while (!sim.gifts.length || sim.gifts[0]!.drop > 0) sim.step(DT, still);
      const before = sim.gifts.map((g) => g.holder);
      sim.gifts[0]!.fuse = 1;
      expect(sim.teleport(5)).toHaveLength(2);
      for (const g of sim.gifts) {
        expect(before).not.toContain(g.holder);
        expect(g.fuse).toBeGreaterThanOrEqual(5);
        expect(g.from).toBeNull();
      }
      expect(new Set(sim.gifts.map((g) => g.holder)).size).toBe(2);
    }
  });

  it('buz pistinde bırakınca kayar, öteki haritalarda hemen durur; duvara yapışmaz', () => {
    const slide = (map: (typeof MAPS)[number]) => {
      const sim = new GiftSim(ids(4), makeRng(2), map, 0);
      const p = sim.players[0]!;
      Object.assign(p, { x: -6, z: 7.5 });
      for (let i = 0; i < 60; i++) sim.step(DT, (id) => (id === p.id ? { x: 1, z: 0 } : { x: 0, z: 0 }));
      const x = p.x;
      for (let i = 0; i < 60; i++) sim.step(DT, still);
      return p.x - x;
    };
    expect(slide(MAPS.find((m) => m.id === 'pist')!)).toBeGreaterThan(1.5);
    expect(slide(MAPS[0]!)).toBeLessThan(0.3);
    const sim = new GiftSim(ids(4), makeRng(2), MAPS[1], 0);
    const p = sim.players[0]!;
    for (let i = 0; i < 240; i++) sim.step(DT, (id) => (id === p.id ? { x: 1, z: 0 } : { x: 0, z: 0 }));
    expect(p.x).toBeCloseTo(B.halfX);
    for (let i = 0; i < 30; i++) sim.step(DT, (id) => (id === p.id ? { x: -1, z: 0 } : { x: 0, z: 0 }));
    expect(p.x).toBeLessThan(B.halfX - 1);
  });

  it('patlamayla duvara ya da engele savrulan geri sekmez', () => {
    const pist = MAPS.find((m) => m.id === 'pist')!;
    const thrown = (at: { x: number; z: number; vx: number; vz: number }) => {
      const sim = new GiftSim(ids(3), makeRng(3), pist, 0);
      sim.players.forEach((p, i) => Object.assign(p, { x: -14, z: i * 4 - 4 }));
      const p = sim.players[0]!;
      Object.assign(p, at);
      for (let i = 0; i < 120; i++) sim.step(DT, still);
      return p;
    };
    expect(thrown({ x: B.halfX, z: 3, vx: 15, vz: 0 }).x).toBeCloseTo(B.halfX);
    // Duvar boyunca savrulma sürer
    const along = thrown({ x: B.halfX, z: 0, vx: 15, vz: 10 });
    expect(along.x).toBeCloseTo(B.halfX);
    expect(along.z).toBeGreaterThan(1);
    // Ortadaki engelin (0, 2) sol kenarında, engele doğru
    const edge = -(pist.rooms[0]![1]!.r + B.radius);
    expect(thrown({ x: edge, z: 2, vx: 15, vz: 0 }).x).toBeCloseTo(edge, 1);
  });

  it('hediye sayısı kalabalığa göre; hep en az bir kişi kurtulur', () => {
    expect([2, 3, 5, 6, 8, 9, 12].map(giftCount)).toEqual([1, 1, 1, 2, 2, 3, 3]);
  });

  it('mobilyaların arasından ve duvar dibinden geçilir', () => {
    for (const room of MAPS.flatMap((m) => m.rooms)) for (const [i, o] of room.entries()) {
      for (const p of room.slice(i + 1)) expect(Math.hypot(o.x - p.x, o.z - p.z) - o.r - p.r).toBeGreaterThan(B.radius * 2 + 0.3);
      expect(B.halfZ + B.radius - Math.abs(o.z) - o.r).toBeGreaterThan(B.radius * 2);
    }
  });
});
