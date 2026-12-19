import { describe, expect, it } from 'vitest';
import { FRAME_MAX_PHOTOS, SHOW_MAX_SECONDS, interleave, planShow } from '../src/shared/photos';
import { makeRng } from '../src/shared/rng';

describe('foto sunumu planı', () => {
  it('her foto sayısında süre ≤ 2,5 dk, kare 3-5 sn, kolaj ≤ 3, bütün fotolar gösterilir', () => {
    for (let n = 1; n <= 120; n++) {
      const p = planShow(n);
      expect(p.total, `n=${n}`).toBeLessThanOrEqual(SHOW_MAX_SECONDS + 1e-9);
      expect(p.frameSeconds).toBeGreaterThanOrEqual(3);
      expect(p.frameSeconds).toBeLessThanOrEqual(5);
      expect(p.perFrame).toHaveLength(p.frames);
      expect(Math.max(...p.perFrame)).toBeLessThanOrEqual(FRAME_MAX_PHOTOS);
      expect(Math.min(...p.perFrame)).toBeGreaterThanOrEqual(1);
      expect(p.perFrame.reduce((a, b) => a + b, 0)).toBe(n);
    }
  });

  it('örnekler: 6 foto 30 sn, 40 foto 150 sn, 120 foto 40 üçlü kolaj', () => {
    expect(planShow(0).frames).toBe(0);
    expect(planShow(1)).toMatchObject({ frames: 1, frameSeconds: 5, total: 5 });
    expect(planShow(6)).toMatchObject({ frames: 6, frameSeconds: 5, total: 30 });
    expect(planShow(40)).toMatchObject({ frames: 40, frameSeconds: 3.75, total: 150 });
    const big = planShow(120);
    expect(big.frames).toBe(40);
    expect(big.perFrame.every((k) => k === 3)).toBe(true);
    // 60 foto: 40 karede 1'li ve 2'li kareler sırayla (yığılmadan)
    const mid = planShow(60).perFrame;
    expect(new Set(mid)).toEqual(new Set([1, 2]));
    expect(mid.slice(0, 4)).toEqual([1, 2, 1, 2]);
  });
});

describe('fotoları karıştırma', () => {
  const make = (counts: Record<string, number>) =>
    Object.entries(counts).flatMap(([pid, n]) => Array.from({ length: n }, (_, i) => ({ pid, id: `${pid}${i}` })));
  const adjacent = (list: { pid: string }[]) => list.filter((p, i) => i > 0 && list[i - 1]!.pid === p.pid).length;

  it('hiçbir foto kaybolmaz, aynı kişi yan yana gelmez (mümkünse)', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const rng = makeRng(seed);
      const photos = make({ a: 10, b: 10, c: 3, d: 1, e: 7, f: 10, g: 2, h: 10 });
      const out = interleave(photos, () => rng.next());
      expect(out.map((p) => p.id).sort()).toEqual(photos.map((p) => p.id).sort());
      expect(adjacent(out), `seed ${seed}`).toBe(0);
    }
  });

  it('çok yükleyen başa ya da sona yığılmaz: fotoları sunuma yayılır', () => {
    const rng = makeRng(7);
    const out = interleave(make({ a: 10, b: 1, c: 1, d: 2 }), () => rng.next());
    const posA = out.map((p, i) => (p.pid === 'a' ? i : -1)).filter((i) => i >= 0);
    // a'nın 10 fotosu 14'lük sunumun ilk yarısında da ikinci yarısında da var
    expect(posA.filter((i) => i < 7).length).toBeGreaterThanOrEqual(3);
    expect(posA.filter((i) => i >= 7).length).toBeGreaterThanOrEqual(3);
  });

  it('tek kişi ya da boş liste', () => {
    expect(interleave([])).toEqual([]);
    expect(interleave(make({ a: 3 }))).toHaveLength(3);
  });
});
