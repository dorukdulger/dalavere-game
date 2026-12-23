/**
 * Sonuç durumu seçimi (GAME_DESIGN 4.1). Saf fonksiyon: aynı girdi → aynı çıktı.
 * Öncelik sırasıyla TÜM uyan durumları döndürür; klibi olmayan atlanıp sonrakine geçilir.
 */
/** Eşikler: hepsi burada. */
export const SITUATION_THRESHOLDS = {
  lastStreak: 3,
  leaderFromRound: 4,
  dropFromRound: 4,
  dropPlaces: 3,
  dropPlacesSmallGroup: 2,
  smallGroupMax: 5,
  crushPerformance: 25,
  crushSeconds: 5,
  closePerformance: 3,
  closeSeconds: 0.5,
  lastFarPerformance: 25,
  /** basabas-zirve: genel 1. ile 2. arası en fazla bu kadar puan (ya da liderin %5'i); bir oyunun birinciliği 20-30 puan */
  neckAndNeckPoints: 6,
  neckAndNeckRatio: 0.05,
  neckFromRound: 3,
  cliffRatio: 0.6,
  cliffFromRound: 5,
  /** orta-sirada: kaç tur üst üste genel sıralamanın ortasında (ne 1. ne sonuncu) */
  midStreak: 4,
  /** orta-sirada en az bu kadar oyuncuyla anlamlı */
  midMinPlayers: 4,
  /** sonuncu: sonda en fazla bu kadar kişi berabereyse */
  lastMax: 3,
};
const T = SITUATION_THRESHOLDS;

export interface SituationMemory {
  /** Tek başına sonuncu kalan ve kaç tur üst üste */
  lastAlone: { id: string; streak: number } | null;
  cliffUsed: boolean;
  /** Oyuncu → kaç tur üst üste genel sıralamanın ortasında */
  mid?: Record<string, number>;
  /** orta-sirada klibi çalmış oyuncular (kişi başı gecede 1 kez) */
  midDone?: string[];
}

export const freshMemory = (): SituationMemory => ({ lastAlone: null, cliffUsed: false, mid: {}, midDone: [] });

export interface RoundFacts {
  /** 1'den başlar */
  round: number;
  ranking: string[][];
  performance: Record<string, number>;
  marginSeconds?: number;
  totalsBefore: Record<string, number>;
  totalsAfter: Record<string, number>;
  /** Genel sıralamadaki herkes */
  players: string[];
  /** O ana dek bir oyuncunun alabileceği en yüksek puan */
  maxPossible: number;
  /** Oyunun kendi içinde toplanan puan, gecenin puanı değil (dort-puan) */
  gameScores?: Record<string, number>;
}

export interface SituationPick {
  id: string;
  /** Durumun öznesi (klip üstünde adı yazılır) */
  subject?: string;
  /** İkinci özne (ör. başa baş giden ikinci kişi) */
  subject2?: string;
  /** Özneyle aynı sırayı paylaşanlar, özne dahil (beraberlikte klipte hepsinin adı yazar) */
  tied?: string[];
}

function overallPlaces(totals: Record<string, number>, players: string[]): Record<string, number> {
  const sorted = [...players].sort((a, b) => (totals[b] ?? 0) - (totals[a] ?? 0));
  const out: Record<string, number> = {};
  sorted.forEach((id, i) => {
    const prev = sorted[i - 1];
    out[id] = prev !== undefined && (totals[prev] ?? 0) === (totals[id] ?? 0) ? out[prev]! : i + 1;
  });
  return out;
}

function leaders(totals: Record<string, number>, players: string[]): Set<string> {
  const max = Math.max(...players.map((p) => totals[p] ?? 0));
  return new Set(players.filter((p) => (totals[p] ?? 0) === max));
}

export type ClipSlot = 'event' | 'last' | 'winner';
const WINNER = ['uyanis', 'ezici-galibiyet', 'son-anda', 'normal-galibiyet'];
const LAST = ['ust-uste-sonuncu', 'acik-ara-sonuncu', 'son-ikili', 'sonuncu'];
/** Durum oyun sonundaki hangi klibe aday: olay, sonuncu, birinci (bu sırayla çalarlar) */
export function clipSlot(id: string): ClipSlot {
  return WINNER.includes(id) ? 'winner' : LAST.includes(id) ? 'last' : 'event';
}

/** Bütün gecenin sıralamasını anlatan durumlar; kalanlar az önce biten oyunu anlatır */
const NIGHT_WIDE = ['lider-devrildi', 'siralamada-dusus', 'basabas-zirve', 'puan-ucurumu', 'orta-sirada'];
export const isNightWide = (id: string) => NIGHT_WIDE.includes(id);

/** Bir oyunun bitişinden sonraki oyuna kadar en fazla bu kadar video (kullanıcı, Aralık 23: "4 fazla oluyor") */
export const MAX_CLIPS_BETWEEN = 3;

/**
 * Oyun sonunda birinciden önce kaç olay ve sonuncu klibi çalsın. Birincinin yeri hep ayrılır.
 * ahead: sıradaki oyuna girerken çalacaklar (tanıtım, "son 3 oyun", "son oyun"); onlar da sayıdan düşer.
 * lastFirst: tek yer kaldıysa sonuncu mu olay mı (oyundan oyuna değişir ki ikisi de görülsün).
 */
export function clipPlan(ahead: number, hasEvent: boolean, hasLast: boolean, lastFirst: boolean): { events: number; last: boolean } {
  const room = Math.max(0, MAX_CLIPS_BETWEEN - 1 - ahead);
  const last = hasLast && room > 0 && (room > 1 || lastFirst || !hasEvent);
  return { events: hasEvent ? room - (last ? 1 : 0) : 0, last };
}

const shared = (ids: string[]) => (ids.length > 1 ? ids : undefined);

export function pickSituations(f: RoundFacts, memory: SituationMemory): { picks: SituationPick[]; memory: SituationMemory } {
  const picks: SituationPick[] = [];
  const mem: SituationMemory = {
    lastAlone: memory.lastAlone ? { ...memory.lastAlone } : null,
    cliffUsed: memory.cliffUsed,
    mid: { ...(memory.mid ?? {}) },
    midDone: [...(memory.midDone ?? [])],
  };
  const groups = f.ranking.filter((g) => g.length);
  const winner = groups[0]?.[0];
  const winners = groups[0] ?? [];
  const perf = (id: string | undefined) => (id ? f.performance[id] ?? 0 : 0);

  // 1. ust-uste-sonuncu
  const lastGroup = groups.length >= 2 ? groups[groups.length - 1]! : null;
  if (lastGroup && lastGroup.length === 1) {
    const id = lastGroup[0]!;
    mem.lastAlone = mem.lastAlone?.id === id ? { id, streak: mem.lastAlone.streak + 1 } : { id, streak: 1 };
    if (mem.lastAlone.streak >= T.lastStreak) {
      picks.push({ id: 'ust-uste-sonuncu', subject: id });
      mem.lastAlone = null; // tetiklenince sayaç sıfırlanır
    }
  } else {
    mem.lastAlone = null;
  }

  // 2. lider-devrildi
  if (f.round >= T.leaderFromRound && f.players.length >= 2) {
    const before = leaders(f.totalsBefore, f.players);
    const after = leaders(f.totalsAfter, f.players);
    const hadPoints = f.players.some((p) => (f.totalsBefore[p] ?? 0) > 0);
    if (hadPoints && ![...after].some((id) => before.has(id))) picks.push({ id: 'lider-devrildi', subject: [...after][0], tied: shared([...after]) });
  }

  // 3. siralamada-dusus
  if (f.round >= T.dropFromRound && f.players.length >= 3) {
    const need = f.players.length <= T.smallGroupMax ? T.dropPlacesSmallGroup : T.dropPlaces;
    const before = overallPlaces(f.totalsBefore, f.players);
    const after = overallPlaces(f.totalsAfter, f.players);
    let worst: { id: string; drop: number } | null = null;
    for (const id of f.players) {
      const drop = (after[id] ?? 0) - (before[id] ?? 0);
      if (drop >= need && (!worst || drop > worst.drop)) worst = { id, drop };
    }
    if (worst) picks.push({ id: 'siralamada-dusus', subject: worst.id });
  }

  // 3b. uyanis: bir önceki turun tek sonuncusu bu turu tek başına kazandı
  if (memory.lastAlone && groups[0]?.length === 1 && winner === memory.lastAlone.id && f.ranking.flat().length >= 3) {
    picks.push({ id: 'uyanis', subject: winner });
  }

  // 4-5. ezici-galibiyet / son-anda (1. ile 2. arası)
  if (groups.length >= 1 && f.ranking.flat().length >= 2) {
    const topTie = groups[0]!.length > 1;
    const second = groups[1]?.[0];
    if (topTie) {
      picks.push({ id: 'son-anda', subject: winner, tied: shared(winners) });
    } else if (second) {
      const race = f.marginSeconds !== undefined;
      const gap = race ? f.marginSeconds! : perf(winner) - perf(second);
      if (race ? gap >= T.crushSeconds : gap >= T.crushPerformance) picks.push({ id: 'ezici-galibiyet', subject: winner });
      if (race ? gap <= T.closeSeconds : gap <= T.closePerformance) picks.push({ id: 'son-anda', subject: winner });
    }
  }

  // 5b. basabas-zirve: genel sıralamada 1. ile 2. puan olarak başa baş
  if (f.round >= T.neckFromRound && f.players.length >= 2) {
    const sorted = [...f.players].sort((a, b) => (f.totalsAfter[b] ?? 0) - (f.totalsAfter[a] ?? 0));
    const top = f.totalsAfter[sorted[0]!] ?? 0;
    const second = f.totalsAfter[sorted[1]!] ?? 0;
    if (top > 0 && top - second <= Math.max(T.neckAndNeckPoints, top * T.neckAndNeckRatio)) {
      picks.push({ id: 'basabas-zirve', subject: sorted[0], subject2: sorted[1] });
    }
  }

  // 6. acik-ara-sonuncu
  if (lastGroup && lastGroup.length === 1 && groups.length >= 2) {
    const prev = groups[groups.length - 2]!;
    const prevBest = Math.min(...prev.map((id) => perf(id)));
    if (prevBest - perf(lastGroup[0]) >= T.lastFarPerformance) picks.push({ id: 'acik-ara-sonuncu', subject: lastGroup[0] });
  }

  // 7. puan-ucurumu (oyun başına 1 kez — oynatılınca markPlayed ile işaretlenir)
  if (f.round >= T.cliffFromRound && !mem.cliffUsed && f.maxPossible > 0 && f.players.length >= 2) {
    const vals = f.players.map((p) => f.totalsAfter[p] ?? 0);
    if (Math.max(...vals) - Math.min(...vals) >= T.cliffRatio * f.maxPossible) {
      picks.push({ id: 'puan-ucurumu', subject: [...leaders(f.totalsAfter, f.players)][0] });
    }
  }

  // 7b. orta-sirada: biri uzun süredir genel sıralamanın ortasında takılı (kişi başı 1 kez, çalınca markPlayed)
  if (f.players.length >= T.midMinPlayers) {
    const places = overallPlaces(f.totalsAfter, f.players);
    const worst = Math.max(...f.players.map((p) => places[p] ?? 0));
    let stuck: { id: string; streak: number } | null = null;
    for (const id of f.players) {
      const pl = places[id] ?? 0;
      const streak = pl > 1 && pl < worst ? (mem.mid![id] ?? 0) + 1 : 0;
      mem.mid![id] = streak;
      if (streak >= T.midStreak && !mem.midDone!.includes(id) && (!stuck || streak > stuck.streak)) stuck = { id, streak };
    }
    if (stuck) picks.push({ id: 'orta-sirada', subject: stuck.id });
  }

  // 7c. son-ikili: oyunun sıralamasında sonda tam 2 kişi berabere
  if (lastGroup && lastGroup.length === 2 && f.ranking.flat().length >= 3) {
    picks.push({ id: 'son-ikili', subject: lastGroup[0], subject2: lastGroup[1] });
  }

  // 7d. dort-puan: oyunun içinde tam 4 puan topladı
  const four = f.ranking.flat().find((id) => f.gameScores?.[id] === 4);
  if (four) picks.push({ id: 'dort-puan', subject: four });

  // 7e. sonuncu: üsttekiler tutmasa da her oyunun sonuncusu anılır (kalabalık beraberlikte sonuncu denmez)
  if (lastGroup && lastGroup.length <= T.lastMax) picks.push({ id: 'sonuncu', subject: lastGroup[0], tied: shared(lastGroup) });

  // 8. normal-galibiyet
  picks.push({ id: 'normal-galibiyet', subject: winner, tied: shared(winners) });

  // Ekleme sırası = 4.1 öncelik sırası.
  return { picks, memory: mem };
}

export function markPlayed(memory: SituationMemory, id: string, subject?: string): SituationMemory {
  if (id === 'puan-ucurumu') return { ...memory, cliffUsed: true };
  if (id === 'orta-sirada' && subject) return { ...memory, midDone: [...(memory.midDone ?? []), subject] };
  return memory;
}
