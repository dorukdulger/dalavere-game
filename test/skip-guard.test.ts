import { describe, expect, it } from 'vitest';
import { SKIP_GUARD_MS, SkipGuard } from '../src/host/skip-guard';

describe('"Geç" süzgeci', () => {
  it('yeni açılan ekran hemen geçilemez, sonra geçilir', () => {
    const g = new SkipGuard();
    g.block(1000);
    expect(g.pass(1100)).toBe(false);
    expect(g.pass(1000 + SKIP_GUARD_MS)).toBe(true);
  });

  it('çift dokunmanın ikincisi sayılmaz', () => {
    const g = new SkipGuard();
    expect(g.pass(5000)).toBe(true);
    expect(g.pass(5200)).toBe(false);
    expect(g.pass(5000 + SKIP_GUARD_MS)).toBe(true);
  });
});
