import { describe, expect, it } from 'vitest';
import { STEP, buildLoopTrack } from '../src/shared/expensive-car/track';
import { makeRng } from '../src/shared/rng';
import { CAR_TUNING as T } from '../src/host/minigames/expensive-car/tuning';

const opt = { minRadius: T.minCurveRadius, minGap: T.minTrackGap };
const build = (seed: number) => buildLoopTrack(makeRng(seed), T.lapLength, opt);

describe('Pahalı Araba kapalı devre pist', () => {
  it('kapanır, noktalar eşit aralıklı, tur uzunluğu n·STEP', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const t = build(seed);
      expect(t.length).toBe(t.n * STEP);
      for (let i = 0; i < t.n; i++) {
        const j = (i + 1) % t.n;
        const d = Math.hypot(t.px[j]! - t.px[i]!, t.pz[j]! - t.pz[i]!);
        expect(d).toBeGreaterThan(STEP * 0.85);
        expect(d).toBeLessThan(STEP * 1.15);
      }
    }
  });

  it('aynı tohum aynı pist (telefon da aynısını kurar)', () => {
    const a = build(42);
    const b = build(42);
    expect([...a.px]).toEqual([...b.px]);
    expect([...a.pz]).toEqual([...b.pz]);
    expect([...build(43).px]).not.toEqual([...a.px]);
  });

  it('pistin uzak parçaları birbirine minTrackGap kadar yaklaşmaz (duvarlar çakışmaz)', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const t = build(seed);
      const far = Math.ceil((Math.PI * opt.minRadius) / STEP);
      let min = Infinity;
      for (let i = 0; i < t.n; i++) {
        for (let j = i + far; j < t.n && t.n - (j - i) >= far; j++) {
          min = Math.min(min, Math.hypot(t.px[i]! - t.px[j]!, t.pz[i]! - t.pz[j]!));
        }
      }
      expect(min, `tohum ${seed}`).toBeGreaterThanOrEqual(opt.minGap - 0.01);
    }
  });

  it('dikişte konum sarar: çizginin hemen arkası tur sonu, hemen önü tur başı', () => {
    const t = build(7);
    const before = t.locate(t.px[t.n - 2]!, t.pz[t.n - 2]!, t.n - 3);
    expect(before.i).toBe(t.n - 2);
    expect(before.s).toBeCloseTo(t.length - 2 * STEP, 3);
    const after = t.locate(t.px[2]!, t.pz[2]!, t.n - 3);
    expect(after.i).toBe(2);
    expect(after.s).toBeCloseTo(2 * STEP, 3);
    expect(t.index(t.length + STEP)).toBe(1);
    expect(t.index(-STEP)).toBe(t.n - 1);
  });
});
