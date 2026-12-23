/**
 * Game Show gecesinin sırası: önce her oyun bir kez, sonra yeniden. Sakin ve aksiyon oyunları geceye eşit yayılır,
 * hep aksiyonla biter. Aksiyon oyunu kendi içinde birkaç tur oynanır, sırada tek yer tutar.
 */
import type { Rng } from '../shared/rng';

export interface PlanGame {
  id: string;
  kind: 'action' | 'quick' | 'social';
}

/** Tek geçiş: action ve calm sıraya eşit aralıklarla dizilir, sonuncusu aksiyondur */
function weave(action: string[], calm: string[]): string[] {
  const n = action.length + calm.length;
  let a = 0;
  let c = 0;
  return Array.from({ length: n }, (_, i) => {
    const isAction = Math.floor(((i + 1) * action.length) / n) > Math.floor((i * action.length) / n);
    return isAction ? action[a++]! : calm[c++]!;
  });
}

/** total oyunluk sıra (kullanıcı, Aralık 23: "hepsini oynayabilmemiz lazım"): gece yetiyorsa her oyun en az bir kez gelir */
export function planNight(total: number, games: PlanGame[], rng: Rng, last: string | null = null): string[] {
  const out: string[] = [];
  while (out.length < total && games.length) {
    const left = Math.min(games.length, total - out.length);
    const before = out.at(-1) ?? last;
    // Eksik geçişte az önceki oyun hiç alınmaz (tek oyunluk geçişte yer değiştirecek yeri olmaz)
    const pool = left < games.length ? games.filter((g) => g.id !== before) : games;
    const action = rng.shuffle(pool.filter((g) => g.kind === 'action').map((g) => g.id));
    const calm = rng.shuffle(pool.filter((g) => g.kind !== 'action').map((g) => g.id));
    // Eksik geçişte iki tür yarı yarıya; biri yetmezse öteki tamamlar
    const a = left === games.length ? action.length : Math.min(action.length, Math.max(1, Math.floor(left / 2), left - calm.length));
    let pass = weave(action.slice(0, a), calm.slice(0, left - a));
    if (pass.length > 1 && pass[0] === before) {
      // Aynı oyun art arda gelmesin: aynı türden ilk oyunla yer değiştirir, yoksa sonrakiyle
      const list = action.includes(pass[0]!) ? action : calm;
      const k = Math.max(1, pass.findIndex((id, i) => i > 0 && list.includes(id)));
      pass = [...pass];
      [pass[0], pass[k]] = [pass[k]!, pass[0]!];
    }
    out.push(...pass);
  }
  return out;
}
