import { describe, expect, it } from 'vitest';
import { BUG_TUNING as T, swarmCount } from '../src/host/minigames/bug-invasion';

describe('Böcek İstilası', () => {
  it('sürünün arasından her alan boyunda geçilir', () => {
    const body = 2 * (T.playerRadius + T.bugRadius);
    for (let r: number = T.arenaMin; r <= T.arenaStart; r += 0.25) {
      const gap = (r * 2) / swarmCount(r);
      expect(gap - body, `alan ${r}`).toBeGreaterThan(1);
    }
  });

  it('hiçbir böcek koşan oyuncudan hızlı değil', () => {
    expect(T.bugSpeedMax).toBeLessThan(T.moveSpeed);
  });
});
