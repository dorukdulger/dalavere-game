import { describe, expect, it } from 'vitest';
import { planNight, type PlanGame } from '../src/host/night-plan';
import { makeRng } from '../src/shared/rng';

const ACTION = ['araba', 'merdiven', 'bocek', 'zoomies', 'bomba'];
const GAMES: PlanGame[] = [
  ...ACTION.map((id) => ({ id, kind: 'action' as const })),
  ...['renk', 'hesap', 'film', 'bilgi', 'saat'].map((id) => ({ id, kind: 'quick' as const })),
  ...['nadir', 'yil', 'dedikodu'].map((id) => ({ id, kind: 'social' as const })),
];

describe('Game Show planı', () => {
  it('her oyun tekrar başlamadan bir kez gelir, sakinle aksiyon karışır, aksiyonla biter', () => {
    for (const total of [13, 20, 26]) for (let seed = 0; seed < 200; seed++) {
      const plan = planNight(total, GAMES, makeRng(seed));
      expect(plan).toHaveLength(total);
      expect(new Set(plan.slice(0, 13)).size).toBe(13);
      if (total === 26) expect(new Set(plan.slice(13)).size).toBe(13);
      expect(ACTION).toContain(plan.at(-1));
      plan.forEach((id, i) => {
        expect(id).not.toBe(plan[i - 1]);
        // En çok iki sakin oyun art arda, iki aksiyon art arda hiç
        const run = plan.slice(i, i + 3).map((x) => ACTION.includes(x));
        if (run.length === 3) expect(run.some(Boolean), plan.join(' ')).toBe(true);
        expect(run[0] && run[1]).toBeFalsy();
      });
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
