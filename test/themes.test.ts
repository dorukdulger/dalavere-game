import { describe, expect, it } from 'vitest';
import { STEP, buildLoopTrack, trackCharacter } from '../src/shared/expensive-car/track';
import { THEMES, THEME_IDS, pickTheme, trackSeed } from '../src/shared/expensive-car/themes';
import { makeRng } from '../src/shared/rng';
import { CAR_TUNING as T } from '../src/shared/expensive-car/tuning';

const base = { minRadius: T.minCurveRadius, minGap: T.minTrackGap };

describe('Pahalı Araba pist temaları', () => {
  it('rastgele: aynı tohum aynı tema, tohumlar dört temayı da kapsar', () => {
    expect(pickTheme(12345)).toBe(pickTheme(12345));
    const seen = new Map<string, number>();
    for (let s = 0; s < 400; s++) {
      const id = pickTheme(Math.floor(s * 2654435.761) >>> 0);
      seen.set(id, (seen.get(id) ?? 0) + 1);
    }
    for (const id of THEME_IDS) expect(seen.get(id) ?? 0, id).toBeGreaterThan(50);
  });

  it('seçilen tema tohumdan bağımsız', () => {
    for (const id of THEME_IDS) expect(pickTheme(7, id)).toBe(id);
    expect(pickTheme(7, 'rastgele')).toBe(pickTheme(7));
  });

  it('her temanın pisti kapanır, virajı ve karşılıklı duvar aralığı kurala uyar', () => {
    for (const id of THEME_IDS) {
      const sh = THEMES[id].shape;
      for (let seed = 1; seed <= 25; seed++) {
        const t = buildLoopTrack(makeRng(seed), T.lapLength, { ...base, wiggle: sh.wiggle, aspect: sh.aspect });
        expect(t.length).toBe(t.n * STEP);
        const far = Math.ceil((Math.PI * base.minRadius) / STEP);
        let min = Infinity;
        for (let i = 0; i < t.n; i++) {
          for (let j = i + far; j < t.n && t.n - (j - i) >= far; j++) min = Math.min(min, Math.hypot(t.px[i]! - t.px[j]!, t.pz[i]! - t.pz[j]!));
        }
        expect(min, `${id} tohum ${seed}`).toBeGreaterThanOrEqual(base.minGap - 0.01);
      }
    }
  });

  it('temalar farklı şekilde pistler kurar (aynı tohum, farklı tema → farklı pist)', () => {
    const shapes = THEME_IDS.map((id) => {
      const sh = THEMES[id].shape;
      return [...buildLoopTrack(makeRng(99), T.lapLength, { ...base, wiggle: sh.wiggle, aspect: sh.aspect }).px.slice(0, 20)].join();
    });
    expect(new Set(shapes).size).toBe(THEME_IDS.length);
  });

  it('aynı tohum + tema her zaman aynı pist (telefon da aynısını kurar)', () => {
    for (const id of THEME_IDS) {
      const sh = THEMES[id].shape;
      const a = buildLoopTrack(makeRng(trackSeed(42, id)), T.lapLength, { ...base, wiggle: sh.wiggle, aspect: sh.aspect });
      const b = buildLoopTrack(makeRng(trackSeed(42, id)), T.lapLength, { ...base, wiggle: sh.wiggle, aspect: sh.aspect });
      expect([...b.px]).toEqual([...a.px]);
    }
  });

  it('pistler donut değil (Aralık 20): sert viraj ve ters yöne dönüş (S, girinti) var', () => {
    let lively = 0;
    let total = 0;
    for (const id of THEME_IDS) {
      const sh = THEMES[id].shape;
      for (let seed = 1; seed <= 20; seed++) {
        const t = buildLoopTrack(makeRng(trackSeed(seed, id)), T.lapLength, { ...base, wiggle: sh.wiggle, aspect: sh.aspect });
        const c = trackCharacter(t.px, t.pz, t.n);
        total++;
        if (c.sharpest >= (95 * Math.PI) / 180 && c.counter >= (80 * Math.PI) / 180) lively++;
      }
    }
    expect(lively / total).toBeGreaterThan(0.9);
  });
});
