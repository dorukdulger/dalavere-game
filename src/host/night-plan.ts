/** Karışık Gece'nin sırası: aksiyon oyunları en az kendi tur sayısı kadar art arda, aralarında tek turluk sakin oyunlar. */
import type { Rng } from '../shared/rng';

export interface PlanGame {
  id: string;
  kind: 'action' | 'quick' | 'social';
  minRounds: number;
}

/** Turların en fazla bu kadarı aksiyon */
const ACTION_SHARE = 0.7;

/** Karıştırılmış torba; bitince yeniden karışır, sınırda aynı oyun art arda gelmez */
function bagOf(games: PlanGame[], rng: Rng, last: string | null) {
  let bag: PlanGame[] = [];
  return (): PlanGame => {
    if (!bag.length) {
      bag = rng.shuffle([...games]);
      if (bag.length > 1 && bag[0]!.id === last) bag.push(bag.shift()!);
    }
    const g = bag.shift()!;
    last = g.id;
    return g;
  };
}

/** total turun her biri için oyun kimliği. Gece sakin oyunla açılır, aksiyonla kapanır (son 3 tur 2 kat puan). */
export function planNight(total: number, games: PlanGame[], rng: Rng, last: string | null = null): string[] {
  const action = games.filter((g) => g.kind === 'action');
  const calm = games.filter((g) => g.kind !== 'action');
  const blocks: PlanGame[] = [];
  let used = 0;
  if (action.length) {
    const budget = calm.length ? Math.floor(total * ACTION_SHARE) : total;
    const next = bagOf(action, rng, last);
    for (let g = next(); used + g.minRounds <= budget; g = next()) {
      blocks.push(g);
      used += g.minRounds;
    }
    // Gecenin son oyunu tek turluk olmasın: 2 kat puanlı turlar aynı oyunda geçsin
    const long = blocks.map((g) => g.minRounds > 1).lastIndexOf(true);
    if (long >= 0) blocks.push(...blocks.splice(long, 1));
  }
  const nextCalm = calm.length ? bagOf(calm, rng, last) : null;
  const out: string[] = [];
  // Sakin turlar aksiyonların önüne eşit dağılır, artanlar baştakilere
  const rest = total - used;
  const gaps = Math.max(1, blocks.length);
  for (let i = 0; i < gaps; i++) {
    const n = Math.floor(rest / gaps) + (i < rest % gaps ? 1 : 0);
    for (let k = 0; k < n; k++) out.push((nextCalm?.() ?? action[0]!).id);
    const b = blocks[i];
    if (b) for (let k = 0; k < b.minRounds; k++) out.push(b.id);
  }
  return out;
}
