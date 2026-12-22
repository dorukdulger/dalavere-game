import { describe, expect, it } from 'vitest';
import { planNight, type PlanGame } from '../src/host/night-plan';
import { makeRng } from '../src/shared/rng';

const ACTION = ['araba', 'merdiven', 'bocek', 'zoomies', 'bomba'];
const GAMES: PlanGame[] = [
  ...ACTION.map((id) => ({ id, kind: 'action' as const })),
  ...['renk', 'hesap', 'film', 'bilgi', 'saat'].map((id) => ({ id, kind: 'quick' as const })),
  ...['nadir', 'yil', 'dedikodu'].map((id) => ({ id, kind: 'social' as const })),
];

describe('Karışık Gece planı', () => {
  it('sakin ve aksiyon sırayla gelir, aksiyonla biter, 10 oyunda tekrar yok', () => {
    for (const total of [10, 20, 30]) for (let seed = 0; seed < 200; seed++) {
      const plan = planNight(total, GAMES, makeRng(seed));
      expect(plan).toHaveLength(total);
      plan.forEach((id, i) => expect(ACTION.includes(id), `${i} ${plan.join(' ')}`).toBe(i % 2 === 1));
      expect(new Set(plan.slice(0, 10)).size).toBe(10);
    }
  });

  it('tek türden oyunla ve az oyunla da dolar, aynı oyun art arda gelmez', () => {
    for (const total of [1, 2, 7]) for (let seed = 0; seed < 50; seed++) {
      for (const list of [GAMES, GAMES.slice(0, 2), GAMES.slice(5)]) {
        const plan = planNight(total, list, makeRng(seed), list[0]!.id);
        expect(plan).toHaveLength(total);
        plan.forEach((id, i) => expect(id).not.toBe(plan[i - 1]));
      }
      expect(planNight(total, GAMES.slice(0, 1), makeRng(seed))).toEqual(Array(total).fill('araba'));
    }
  });
});
