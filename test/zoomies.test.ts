import { describe, expect, it } from 'vitest';
import { Z, ZoomSim, noPerks, roundPoints, type Perks } from '../src/host/minigames/zoomies/sim';

const same = { shuffle: <T>(a: T[]) => a };

function sim(ids: string[], perks: Record<string, Partial<Perks>> = {}, H = 30) {
  const s = new ZoomSim(H);
  s.spawn(ids, new Map(ids.map((id) => [id, { ...noPerks(), ...perks[id] }])), same);
  return s;
}

/** Rider'ı verilen yere/yöne koy, izini sıfırla */
function put(s: ZoomSim, id: string, x: number, z: number, d: number) {
  const r = s.get(id)!;
  Object.assign(r, { x, z, d, pts: [x, z], queue: [], turns: 0 });
  return r;
}

const run = (s: ZoomSim, seconds: number) => {
  const ev = [];
  for (let t = 0; t < seconds; t += 1 / 60) ev.push(...s.step(1 / 60));
  return ev;
};

describe('Zoomies simülasyonu', () => {
  it('dört kenara dağıtır, herkes içeri bakar ve arenanın içinde', () => {
    const s = sim(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']);
    for (const r of s.riders) {
      expect(Math.abs(r.x)).toBeLessThan(s.H);
      expect(Math.abs(r.z)).toBeLessThan(s.H);
    }
    // Karşılıklı kenarlarda aynı şeritte kafa kafaya gelen yok
    const north = s.riders.filter((r) => r.d === 0).map((r) => r.x);
    const south = s.riders.filter((r) => r.d === 2).map((r) => r.x);
    for (const x of north) for (const y of south) expect(Math.abs(x - y)).toBeGreaterThan(1);
  });

  it('duvara çarpan elenir', () => {
    const s = sim(['a']);
    put(s, 'a', 0, 0, 1);
    const ev = run(s, 4);
    expect(s.get('a')!.alive).toBe(false);
    expect(ev[0]).toMatchObject({ id: 'a', by: null, saved: false });
  });

  it('başkasının izine çarpan elenir; izin sahibi bilinir', () => {
    const s = sim(['a', 'b']);
    // a: x=0'da kuzeye giden uzun bir duvar bıraksın
    put(s, 'a', 0, 20, 0);
    run(s, 2.5);
    // b: soldan sağa a'nın izine doğru
    put(s, 'b', -10, 5, 1);
    s.turn('a', -1); // a artık batıya, b'den uzaklaşsın
    const ev = run(s, 1.5);
    const crash = ev.find((e) => e.id === 'b');
    expect(crash).toMatchObject({ by: 'a', saved: false });
    expect(Math.abs(crash!.x)).toBeLessThan(1);
  });

  it('hızlı çift dokunuşla U dönüşü kendine çarptırmaz (en kısa parça bekletilir)', () => {
    const s = sim(['a']);
    put(s, 'a', 0, 10, 0);
    run(s, 0.5);
    s.turn('a', 1);
    s.turn('a', 1);
    run(s, 0.5);
    const r = s.get('a')!;
    expect(r.alive).toBe(true);
    expect(r.turns).toBe(2);
    expect(r.d).toBe(2);
    // aradaki parça en az minSeg uzunluğunda
    const n = r.pts.length;
    expect(Math.abs(r.pts[n - 2]! - r.pts[n - 4]!)).toBeGreaterThanOrEqual(Z.minSeg - 0.01);
  });

  it('çok sıkışık U (kendi izinin dibine) yine de ölür: kendi eski izi engeldir', () => {
    const s = sim(['a']);
    put(s, 'a', 0, 10, 0);
    run(s, 1);
    s.turn('a', 1);
    run(s, 0.3);
    s.turn('a', 1);
    run(s, 0.2);
    s.turn('a', 1); // geri, kendi izine doğru
    run(s, 1);
    expect(s.get('a')!.alive).toBe(false);
    expect(s.get('a')!.killer).toBe('a');
  });

  it('kalkan bir çarpmayı affeder, ikincisini affetmez', () => {
    const s = sim(['a'], { a: { shield: 1 } });
    put(s, 'a', 0, 0, 1);
    const ev = run(s, 3);
    expect(ev[0]).toMatchObject({ id: 'a', saved: true });
    expect(s.get('a')!.shields).toBe(0);
    run(s, 10);
    expect(s.get('a')!.alive).toBe(false);
  });

  it('kafa kafaya ikisini de eler', () => {
    const s = sim(['a', 'b']);
    put(s, 'a', -5, 0, 1);
    put(s, 'b', 5, 0, 3);
    run(s, 1);
    expect(s.get('a')!.alive).toBe(false);
    expect(s.get('b')!.alive).toBe(false);
  });

  it('Kısa İz: iz uzunluğu sınırı aşmaz', () => {
    const s = sim(['a'], { a: { short: 1 } }, 60);
    put(s, 'a', 0, 50, 0);
    run(s, 3);
    s.turn('a', 1);
    run(s, 3);
    const r = s.get('a')!;
    let len = Math.abs(r.x - r.pts[r.pts.length - 2]!) + Math.abs(r.z - r.pts[r.pts.length - 1]!);
    for (let i = 0; i + 3 < r.pts.length; i += 2) len += Math.abs(r.pts[i + 2]! - r.pts[i]!) + Math.abs(r.pts[i + 3]! - r.pts[i + 1]!);
    expect(len).toBeLessThanOrEqual(Z.shortTrail[1]! + 0.01);
  });

  it('dash hızlandırır ve hak harcar; Turbo kalıcı hız verir', () => {
    const s = sim(['a', 'b'], { b: { turbo: 1, dash: 1 } });
    const a = s.get('a')!;
    const b = s.get('b')!;
    expect(b.charges).toBe(2);
    expect(s.speedOf(b)).toBeCloseTo(Z.speed * (1 + Z.turboPerLevel));
    expect(s.boost('a')).toBe(true);
    expect(s.boost('a')).toBe(false);
    expect(s.speedOf(a)).toBeCloseTo(Z.speed * Z.boostMul);
  });

  it('daralan duvar dışarıda kalanı eler', () => {
    const s = sim(['a'], {}, 40);
    put(s, 'a', 0, 39, 3);
    s.time = Z.shrinkFrom + 2;
    s.step(1 / 60);
    expect(s.get('a')!.alive).toBe(false);
  });

  it('tur puanı: senden önce elenen başına 1, tek kalan +1 bonus, aynı anda elenenler eşit', () => {
    const pts = roundPoints([
      { id: 'a', alive: false, diedAt: 1 },
      { id: 'b', alive: false, diedAt: 2 },
      { id: 'c', alive: false, diedAt: 2 },
      { id: 'd', alive: true, diedAt: -1 },
    ]);
    expect(Object.fromEntries(pts)).toEqual({ a: 0, b: 1, c: 1, d: 4 });
  });
});

describe('Zoomies iz dibi', () => {
  /** a: x=0'da kuzeye uzun duvar bıraksın, sonra yolumuzdan çekilsin */
  function wall() {
    const s = sim(['a', 'b'], {}, 60);
    put(s, 'a', 0, 50, 0);
    run(s, 6); // ~78 birim iz
    s.turn('a', -1);
    return s;
  }

  it('başkasının izinin dibinden 1 sn giden hızlanır, uzaklaşınca normale döner', () => {
    const s = wall();
    const b = put(s, 'b', 1.1, 45, 0); // izin 1.1 yanında, paralel
    run(s, 0.8);
    expect(b.grinding).toBe(false);
    expect(s.speedOf(b)).toBeCloseTo(Z.speed);
    run(s, 0.4);
    expect(b.alive).toBe(true);
    expect(b.grinding).toBe(true);
    expect(s.speedOf(b)).toBeCloseTo(Z.speed * Z.grindMul);
    s.turn('b', 1); // doğuya: izden uzaklaş
    run(s, 0.6);
    expect(b.grinding).toBe(false);
  });

  it('uzaktan giden hızlanmaz; kendi izinin dibi sayılmaz', () => {
    const s = wall();
    const b = put(s, 'b', 4, 45, 0);
    run(s, 2);
    expect(b.grinding).toBe(false);
    const solo = sim(['a'], {}, 60);
    const a = put(solo, 'a', 0, 50, 0);
    run(solo, 1);
    solo.turn('a', 1);
    run(solo, 0.1);
    solo.turn('a', 1); // kendi izine paralel geri dön
    run(solo, 1.5);
    expect(a.grinding).toBe(false);
  });
});
