import type { PlayerInfo } from './protocol';

/** Yarım kalan gecenin kaydı: her turdan sonra sunucuya gider, TV yenilenince ya da sunucu açılınca geri gelir */
export interface NightSave {
  v: 1;
  /** Oynanacak sıradaki tur (0'dan) */
  round: number;
  totalRounds: number;
  mode: string;
  gameIds: string[];
  /** Karışık gecede torbada kalan oyunlar */
  bag: string[];
  lastGameId: string | null;
  scores: { totals: Record<string, number>; places: Record<string, number[]> };
  players: PlayerInfo[];
  /** Host'un kendi biriktirdikleri (özet geçmişi, klip hafızası, süren oyun bloğu); sunucu içine bakmaz */
  extra: Record<string, unknown>;
}

export interface SavedNight {
  savedAt: number;
  night: NightSave;
}

/** Bundan eski kayıt önerilmez: dünün gecesi bugün açılmasın */
export const NIGHT_MAX_AGE_MS = 12 * 3600_000;

const obj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Diskten ya da ağdan gelen kayıt bozuksa null */
export function parseNight(raw: unknown): NightSave | null {
  if (!obj(raw) || raw.v !== 1) return null;
  const { round, totalRounds, gameIds, bag, scores, players, extra } = raw;
  if (!Number.isInteger(round) || !Number.isInteger(totalRounds)) return null;
  if ((round as number) < 0 || (totalRounds as number) < 1 || (round as number) > (totalRounds as number)) return null;
  if (!Array.isArray(gameIds) || !gameIds.length || !Array.isArray(bag)) return null;
  if (!obj(scores) || !obj(scores.totals) || !obj(scores.places) || !obj(extra)) return null;
  if (!Array.isArray(players) || !players.every((p) => obj(p) && typeof p.id === 'string' && typeof p.name === 'string')) return null;
  return raw as unknown as NightSave;
}

export function parseSaved(raw: unknown, now: number): SavedNight | null {
  if (!obj(raw) || typeof raw.savedAt !== 'number' || now - raw.savedAt > NIGHT_MAX_AGE_MS) return null;
  const night = parseNight(raw.night);
  return night && { savedAt: raw.savedAt, night };
}
