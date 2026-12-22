import { describe, expect, it } from 'vitest';
import { planNight, type PlanGame } from '../src/host/night-plan';
import { makeRng } from '../src/shared/rng';

const GAMES: PlanGame[] = [
  ...['araba', 'merdiven', 'bocek'].map((id) => ({ id, kind: 'action' as const, minRounds: 3 })),
  { id: 'zoomies', kind: 'action', minRounds: 1 },
  ...['renk', 'hesap', 'film', 'bilgi', 'saat'].map((id) => ({ id, kind: 'quick' as const, minRounds: 1 })),
  ...['nadir', 'yil', 'dedikodu'].map((id) => ({ id, kind: 'social' as const, minRounds: 1 })),
];
const min = new Map(GAMES.map((g) => [g.id, g.minRounds]));

/** Art arda aynı oyunlar tek blok */
const blocks = (plan: string[]) => {
  const out: { id: string; n: number }[] = [];
  for (const id of plan) if (out.at(-1)?.id === id) out.at(-1)!.n++; else out.push({ id, n: 1 });
  return out;
};

describe('Karışık Gece planı', () => {
  it('her uzunlukta tur sayısı tam, aksiyon oyunları tam blok, son oyun 3 turluk aksiyon', () => {
    for (const total of [10, 20, 30]) for (let seed = 0; seed < 300; seed++) {
      const plan = planNight(total, GAMES, makeRng(seed));
      expect(plan).toHaveLength(total);
      const b = blocks(plan);
      for (const { id, n } of b) expect(n, `${id} ${plan.join(' ')}`).toBe(min.get(id));
      expect(b.at(-1)!.n).toBe(3);
      expect(min.get(b[0]!.id)).toBe(1);
      expect(plan.filter((id) => min.get(id) === 3).length).toBeGreaterThanOrEqual(total * 0.6);
    }
  });

  it('küçük ya da eksik listelerle de dolar', () => {
    for (const total of [1, 2, 3, 6, 7]) for (let seed = 0; seed < 50; seed++) {
      expect(planNight(total, GAMES, makeRng(seed))).toHaveLength(total);
      expect(planNight(total, GAMES.slice(0, 2), makeRng(seed))).toHaveLength(total);
      expect(planNight(total, GAMES.slice(4), makeRng(seed))).toHaveLength(total);
    }
    expect(planNight(4, GAMES.slice(0, 1), makeRng(1))).toEqual(['araba', 'araba', 'araba', 'araba']);
  });
});
