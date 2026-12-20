import { describe, expect, it } from 'vitest';
import { STEP, buildLoopTrack, roadWidths, type Track } from '../src/shared/expensive-car/track';
import { THEME_IDS, loopOptions } from '../src/shared/expensive-car/themes';
import { makeRng } from '../src/shared/rng';
import { CAR_TUNING as T } from '../src/shared/expensive-car/tuning';
import { NO_DRIFT, NO_ITEM_FX, airHeight, stepMotion, type Motion, type Ramp } from '../src/shared/expensive-car/physics';

const opts = { base: T.roadHalfWidth, min: T.roadMinHalfWidth, max: T.roadMaxHalfWidth, verge: T.snowWidth, startFlat: 40 };
const build = (id: (typeof THEME_IDS)[number], seed: number) => {
  return buildLoopTrack(makeRng(seed), T.lapLength, loopOptions(id));
};

describe('Pahalı Araba Faz C: değişken yol genişliği', () => {
  it('genişlik aralıkta, başlangıç çizgisinde sabit, gerçekten değişiyor ve tohumdan belirleniyor', () => {
    for (const id of THEME_IDS) {
      for (let seed = 1; seed <= 12; seed++) {
        const t = build(id, seed);
        const w = roadWidths(t, makeRng(seed * 7), opts);
        expect([...w]).toEqual([...roadWidths(t, makeRng(seed * 7), opts)]);
        let lo = Infinity, hi = -Infinity;
        for (let i = 0; i < t.n; i++) {
          lo = Math.min(lo, w[i]!);
          hi = Math.max(hi, w[i]!);
        }
        expect(lo).toBeGreaterThanOrEqual(T.roadMinHalfWidth - 1e-6);
        expect(hi).toBeLessThanOrEqual(T.roadMaxHalfWidth + 1e-6);
        expect(hi - lo, `${id} ${seed}`).toBeGreaterThan(2);
        for (let k = -15; k <= 15; k++) expect(Math.abs(w[(k + t.n) % t.n]! - T.roadHalfWidth)).toBeLessThan(0.3);
      }
    }
  });

  it('viraj içinde duvar katlanmaz: yol + kar < virajın yarıçapı', () => {
    for (const id of THEME_IDS) {
      for (let seed = 1; seed <= 12; seed++) {
        const t = build(id, seed);
        const w = roadWidths(t, makeRng(seed), opts);
        for (let i = 0; i < t.n; i++) {
          const a = Math.atan2(t.tx[(i + 3) % t.n]!, t.tz[(i + 3) % t.n]!);
          const b = Math.atan2(t.tx[(i - 3 + t.n) % t.n]!, t.tz[(i - 3 + t.n) % t.n]!);
          const turn = Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
          if (turn < 1e-6) continue;
          expect(w[i]! + T.snowWidth, `${id} ${seed} ${i}`).toBeLessThan((6 * STEP) / turn);
        }
      }
    }
  });

  it('karşılıklı iki yolun duvarları çakışmaz: yaklaşan parçalarda yol daralır', () => {
    expect(T.minTrackGap).toBeGreaterThan(2 * (T.roadMinHalfWidth + T.snowWidth));
    for (const id of THEME_IDS) {
      for (let seed = 1; seed <= 8; seed++) {
        const t = build(id, seed);
        const w = roadWidths(t, makeRng(seed), opts);
        const far = Math.ceil((Math.PI * 30) / STEP);
        for (let i = 0; i < t.n; i += 2) {
          for (let j = i + far; j < t.n && t.n - (j - i) >= far; j += 2) {
            const d = Math.hypot(t.px[i]! - t.px[j]!, t.pz[i]! - t.pz[j]!);
            expect(d, `${id} ${seed} ${i}-${j}`).toBeGreaterThan(w[i]! + w[j]! + 2 * T.snowWidth);
          }
        }
      }
    }
  }, 30_000);
});

/** Dümdüz pist (+z), yanal = -x */
const straight = (): Track => {
  const n = 2000;
  return {
    n,
    px: new Float32Array(n),
    pz: new Float32Array(n).map((_, i) => i * STEP),
    tx: new Float32Array(n),
    tz: new Float32Array(n).fill(1),
    length: n * STEP,
    locate: (x, z) => ({ i: Math.max(0, Math.min(n - 1, Math.round(z / STEP))), s: z, lateral: -x }),
    index: (s) => Math.max(0, Math.min(n - 1, Math.round(s / STEP))),
  };
};
const car = (speed: number): Motion => ({
  x: 0, z: 50, heading: 0, vx: 0, vz: speed, speed, hint: 25, s: 50, lap: 0, lateral: 0, offroad: false,
  boostT: 0, slowT: 0, spinT: 0, spinDir: 1, iceT: 0, ...NO_DRIFT, ...NO_ITEM_FX,
});
const DT = 1 / 60;

describe('Pahalı Araba Faz C: rampalar', () => {
  const ramps: Ramp[] = [{ s: 60, lat: 0, half: 6 }];
  const run = (c: Motion, sec: number) => {
    const evs = [];
    for (let t = 0; t < sec; t += DT) evs.push(stepMotion(c, 0, DT, { track: straight(), pads: [], ramps, behind: 0, stopped: false }));
    return evs;
  };

  it('hızlı geçen zıplar, havada yükselir, inince hızlanır', () => {
    const c = car(T.maxSpeed);
    let jumped = false;
    let landed = false;
    let peak = 0;
    for (let t = 0; t < 2; t += DT) {
      const ev = run(c, DT)[0]!;
      jumped ||= ev.jump;
      landed ||= ev.land;
      peak = Math.max(peak, airHeight(c));
    }
    expect(jumped).toBe(true);
    expect(landed).toBe(true);
    expect(peak).toBeGreaterThan(T.rampJump * 0.9);
    expect(c.boostT).toBeGreaterThan(0);
  });

  it('yavaş giden ya da rampanın yanından geçen zıplamaz', () => {
    const slow = car(T.rampMinSpeed - 3);
    slow.z = slow.s = 59;
    slow.hint = 30;
    expect(run(slow, 3).some((e) => e.jump)).toBe(false);
    const side = car(T.maxSpeed);
    side.x = -9; // yanal 9: rampanın dışı
    expect(run(side, 2).some((e) => e.jump)).toBe(false);
  });
});

describe('Pahalı Araba Faz C: rampa yerleri', () => {
  it('engellerden uzak, birbirinden yeterince uzak, düz yerde', async () => {
    const { placeRamps } = await import('../src/shared/expensive-car/course');
    let full = 0;
    for (const id of THEME_IDS) {
      for (let seed = 1; seed <= 10; seed++) {
        const t = build(id, seed);
        t.hw = roadWidths(t, makeRng(seed), opts);
        const avoid = [{ s: 200, gap: 30 }, { s: 410, gap: 30 }];
        const r = placeRamps(t, makeRng(seed + 99), avoid);
        // çok dönemeçli pistte düz yer azsa bir rampa eksik olabilir
        expect(r.length, `${id} ${seed}`).toBeGreaterThanOrEqual(T.rampCount - 1);
        if (r.length === T.rampCount) full++;
        for (const a of r) {
          for (const o of avoid) expect(Math.abs(a.s - o.s)).toBeGreaterThanOrEqual(o.gap);
          expect(Math.abs(a.lat) + a.half).toBeLessThanOrEqual(t.hw[t.index(a.s)]! + 1e-4);
        }
        for (let k = 1; k < r.length; k++) expect(r[k]!.s - r[k - 1]!.s).toBeGreaterThanOrEqual(t.length / (T.rampCount + 2));
      }
    }
    expect(full / (THEME_IDS.length * 10)).toBeGreaterThan(0.75);
  });
});

describe('Pahalı Araba: yol tuzakları', () => {
  it('turda yeterince tuzak; yolun içinde, yanından geçecek yer bırakır, engellerden uzak, tohumdan belirlenir', async () => {
    const { placeTraps } = await import('../src/shared/expensive-car/course');
    for (const id of THEME_IDS) {
      for (let seed = 1; seed <= 10; seed++) {
        const t = build(id, seed);
        t.hw = roadWidths(t, makeRng(seed), opts);
        const avoid = [{ s: 300, gap: 30 }, { s: 700, gap: 22 }];
        const traps = placeTraps(t, makeRng(seed + 5), avoid);
        expect(traps).toEqual(placeTraps(t, makeRng(seed + 5), avoid));
        expect(traps.length, `${id} ${seed}`).toBeGreaterThanOrEqual(Math.floor((t.length - 200) / T.trapSpacing) - 1);
        expect(new Set(traps.map((x) => x.kind)).size).toBe(2);
        for (const tr of traps) {
          for (const o of avoid) expect(Math.abs(tr.s - o.s)).toBeGreaterThanOrEqual(o.gap - STEP);
          const half = t.hw[t.index(tr.s)]!;
          // tuzak yolun içinde
          expect(Math.abs(tr.lat) + tr.r).toBeLessThanOrEqual(half);
          // öbür yanda en az bir araba genişliği boşluk
          expect(half + Math.abs(tr.lat) - tr.r).toBeGreaterThan(2 * T.carRadius + 2);
          expect(tr.s).toBeGreaterThanOrEqual(120);
        }
      }
    }
  });
});
