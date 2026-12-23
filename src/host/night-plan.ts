/** Karışık Gece'nin sırası: bir sakin oyun, bir aksiyon oyunu. Aksiyon oyunu kendi içinde birkaç tur oynanır, sırada tek yer tutar. */
import type { Rng } from '../shared/rng';

export interface PlanGame {
  id: string;
  kind: 'action' | 'quick' | 'social';
}

/** Karıştırılmış torba; bitince yeniden karışır, sınırda aynı oyun art arda gelmez */
function bagOf(games: PlanGame[], rng: Rng, last: string | null) {
  let bag: string[] = [];
  return (): string => {
    if (!bag.length) {
      bag = rng.shuffle(games.map((g) => g.id));
      if (bag.length > 1 && bag[0] === last) bag.push(bag.shift()!);
    }
    return (last = bag.shift()!);
  };
}

/** total oyunluk sıra; son oyun hep aksiyon (2 kat puanlı son 3 oyunun kapanışı) */
export function planNight(total: number, games: PlanGame[], rng: Rng, last: string | null = null): string[] {
  const action = games.filter((g) => g.kind === 'action');
  const calm = games.filter((g) => g.kind !== 'action');
  const nextAction = bagOf(action.length ? action : calm, rng, last);
  const nextCalm = calm.length && action.length ? bagOf(calm, rng, last) : nextAction;
  return Array.from({ length: total }, (_, i) => ((total - 1 - i) % 2 ? nextCalm() : nextAction()));
}
