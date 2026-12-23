import { describe, expect, it } from 'vitest';
import { ROUNDS, clockAt, midnightPoints, zeroAt } from '../src/host/minigames/midnight';

describe('Gece Yarısı', () => {
  it('tam sıfır en yüksek puan, uzaklaştıkça düşer, erken ve geç eşit sayılır', () => {
    expect(midnightPoints(0)).toBe(10);
    expect(midnightPoints(0, true)).toBe(20);
    expect(midnightPoints(2)).toBe(0);
    expect(midnightPoints(-9)).toBe(0);
    let prev = 11;
    for (let e = 0; e <= 2; e += 0.25) {
      expect(midnightPoints(e)).toBe(midnightPoints(-e));
      expect(midnightPoints(e)).toBeLessThanOrEqual(prev);
      prev = midnightPoints(e);
    }
  });

  it('saat hızına göre sıfır anı doğru, görünür kısım yeterince uzun', () => {
    for (const r of ROUNDS) {
      expect(clockAt(r, 0)).toBe(r.from);
      expect(clockAt(r, zeroAt(r))).toBeCloseTo(0);
      expect((r.from - r.hide) / r.speed).toBeGreaterThanOrEqual(4.9);
    }
  });
});
