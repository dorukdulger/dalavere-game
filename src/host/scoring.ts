/**
 * Puanlama (saf fonksiyonlar).
 * - Her oyunun birincisine verdiği puan bellidir (registry.ts `winPoints`: uzun oyun daha çok), sonuncu 0 alır,
 *   aradakiler geçtikleri kişi sayısıyla orantılı. Beraberlikte iki taraf birbirini geçmiş sayılmaz.
 * - Son 3 turda puanlar iki katıdır.
 * - Final eşitliği: tur birinciliği sayısı, sonra tur ikinciliği sayısı; hâlâ eşitse paylaşılır.
 */

export type Ranking = string[][];

export function multiplierFor(roundIndex: number, totalRounds: number): number {
  // 1-3 turluk oyunda "son 3 tur" gecenin tamamı olur: her turun 2 kat olması bir şey değiştirmez, yalnız kafa karıştırır
  return totalRounds > 3 && roundIndex >= totalRounds - 3 ? 2 : 1;
}

/** win: tek başına birincinin puanı. Tura katılan herkes sıralamada olmalı; olmayanlar 0 alır (sonuçta hiç görünmez). */
export function roundPoints(ranking: Ranking, win: number, multiplier = 1): Record<string, number> {
  const out: Record<string, number> = {};
  let below = ranking.reduce((n, g) => n + g.length, 0);
  const others = Math.max(1, below - 1);
  for (const group of ranking) {
    below -= group.length;
    for (const id of group) out[id] = Math.round((win * below) / others) * multiplier;
  }
  return out;
}

/** Puana göre sıralama (eşit puan aynı grupta): oyun bloğunun toplamından sıralama çıkarır */
export function rankByPoints(points: Record<string, number>): Ranking {
  const ids = Object.keys(points).sort((a, b) => (points[b] ?? 0) - (points[a] ?? 0));
  const out: Ranking = [];
  let prev: number | null = null;
  for (const id of ids) {
    const p = points[id] ?? 0;
    if (prev !== null && p === prev) out[out.length - 1]!.push(id);
    else out.push([id]);
    prev = p;
  }
  return out;
}

/** Standart yarışma sıralaması: [["a"],["b","c"],["d"]] → a:1, b:2, c:2, d:4 */
export function placesFromRanking(ranking: Ranking): Record<string, number> {
  const out: Record<string, number> = {};
  let place = 1;
  for (const group of ranking) {
    for (const id of group) out[id] = place;
    place += group.length;
  }
  return out;
}

/** Mini oyundan gelen sıralamayı doğrular: bilinmeyen ve tekrar eden kimlikleri atar, eksik katılımcıları sona koyar. */
export function normalizeRanking(ranking: Ranking, participants: string[]): Ranking {
  const allowed = new Set(participants);
  const seen = new Set<string>();
  const out: Ranking = [];
  for (const group of ranking) {
    const g = group.filter((id) => allowed.has(id) && !seen.has(id));
    g.forEach((id) => seen.add(id));
    if (g.length) out.push(g);
  }
  const missing = participants.filter((id) => !seen.has(id));
  if (missing.length) out.push(missing);
  return out;
}

export interface Standing {
  id: string;
  total: number;
  firsts: number;
  seconds: number;
  place: number;
}

export interface ScoreState {
  totals: Record<string, number>;
  /** Her oyuncunun turlardaki yerleri */
  places: Record<string, number[]>;
}

export function emptyScores(): ScoreState {
  return { totals: {}, places: {} };
}

/** boost: bazı oyuncuların bu oyundaki puan çarpanı (Game Show'da oyunu seçenin kozu) */
export function applyRound(state: ScoreState, ranking: Ranking, win: number, multiplier: number, boost: Record<string, number> = {}): Record<string, number> {
  const pts = roundPoints(ranking, win, multiplier);
  for (const [id, k] of Object.entries(boost)) if (pts[id] !== undefined) pts[id] = Math.round(pts[id] * k);
  const places = placesFromRanking(ranking);
  for (const [id, p] of Object.entries(pts)) state.totals[id] = (state.totals[id] ?? 0) + p;
  for (const [id, pl] of Object.entries(places)) (state.places[id] ??= []).push(pl);
  return pts;
}

export function standings(state: ScoreState, ids: string[]): Standing[] {
  const rows = ids.map((id) => {
    const pl = state.places[id] ?? [];
    return {
      id,
      total: state.totals[id] ?? 0,
      firsts: pl.filter((p) => p === 1).length,
      seconds: pl.filter((p) => p === 2).length,
      place: 0,
    };
  });
  const cmp = (a: Standing, b: Standing) => b.total - a.total || b.firsts - a.firsts || b.seconds - a.seconds;
  rows.sort(cmp);
  rows.forEach((r, i) => {
    const prev = rows[i - 1];
    r.place = prev && cmp(prev, r) === 0 ? prev.place : i + 1;
  });
  return rows;
}

export interface FinalRoles {
  first: string[];
  second: string[];
  secondLast: string | null;
  last: string | null;
}

/**
 * Gece sonu kliplerinin kişileri; listedeki yere değil sıraya bakar.
 * Birinci olan sonuncu sayılmaz; sonuncu ve sondan ikinci yalnız o sırada tek başına olandır.
 */
export function finalRoles(table: Standing[]): FinalRoles {
  const at = (place: number) => table.filter((r) => r.place === place).map((r) => r.id);
  const alone = (i: number) => {
    const r = table[i];
    return r && r.place > 1 && at(r.place).length === 1 ? r : null;
  };
  const last = alone(table.length - 1);
  const secondLast = last && alone(table.length - 2);
  return {
    first: at(1),
    second: table.length > 2 ? at(2) : [],
    // İkinciyle aynı kişiyse (3 kişilik gece) bir kez: ikinci olarak
    secondLast: secondLast && secondLast.place > 2 ? secondLast.id : null,
    last: last?.id ?? null,
  };
}

/** Ara puan tablosu: yalnızca puana göre (eşit puan aynı sıra). */
export function scoreboard(state: ScoreState, ids: string[]): { id: string; total: number; place: number }[] {
  const rows = ids.map((id) => ({ id, total: state.totals[id] ?? 0, place: 0 }));
  rows.sort((a, b) => b.total - a.total);
  rows.forEach((r, i) => {
    const prev = rows[i - 1];
    r.place = prev && prev.total === r.total ? prev.place : i + 1;
  });
  return rows;
}
