/** Game Show'un bölümleri, oyunu kimin seçeceği ve hangi oyunlar arasından seçeceği (saf fonksiyonlar). */
import type { Rng } from '../shared/rng';

/** Son bu kadar oyun Büyük Final'dir (puanlar 2 kat: scoring.ts multiplierFor ile aynı) */
const FINAL_GAMES = 3;

const NAMES = ['Isınma', 'Kızışma', 'Artık şaka yok', 'Dostluk bitti', 'Son düzlük'];

export interface Section {
  /** "1. Bölüm" ya da "Büyük Final" */
  title: string;
  sub: string;
  /** İlk oyunu ve bittiği yer (to dahil değil), 0'dan */
  from: number;
  to: number;
  final: boolean;
}

/** Gecenin bölümleri: 3-6 oyunluk eşit parçalar, sonda Büyük Final. Uzun gecede bölümler de uzar, ara çok sık gelmesin. */
export function sectionsOf(total: number): Section[] {
  const rest = Math.max(0, total - FINAL_GAMES);
  const count = Math.ceil(rest / (total <= 10 ? 4 : total <= 20 ? 5 : 6));
  const out: Section[] = [];
  let from = 0;
  for (let i = 0; i < count; i++) {
    const to = from + Math.ceil((rest - from) / (count - i));
    out.push({ title: `${i + 1}. Bölüm`, sub: NAMES[i % NAMES.length]!, from, to, final: false });
    from = to;
  }
  const double = rest > 0;
  out.push({ title: 'Büyük Final', sub: double ? `Son ${FINAL_GAMES} oyun, puanlar 2 kat` : `${total} oyun, tek şans`, from, to: total, final: true });
  return out;
}

export const sectionAt = (round: number, total: number): Section => sectionsOf(total).find((s) => round < s.to)!;

/** Oyunu genel sıralamanın sonuncusu seçer; aynı kişi arka arkaya seçmez, eşitlikte kura */
export function pickChooser(totals: Record<string, number>, ids: string[], last: string | null, rng: Rng): string | null {
  const pool = ids.length > 1 ? ids.filter((id) => id !== last) : ids;
  const min = Math.min(...pool.map((id) => totals[id] ?? 0));
  return rng.shuffle(pool.filter((id) => (totals[id] ?? 0) === min))[0] ?? null;
}

/** Seçene kaç oyun sunulur */
export const PICK_CHOICES = 3;
/** Koz: oyunu seçenin o oyundaki puanı bu kadar kat. Bütün oyunlar nasılsa oynanacağı için seçim, kozu nereye koyacağındır */
export const PICK_BONUS = 1.5;

/**
 * Seçenekler: önce bu gece oynanmamışlar, sıradakiyle aynı türden olanlar önde (sakin/aksiyon düzeni bozulmasın).
 * bag: gecenin kalan sırası · last: az önceki oyun (art arda gelmesin)
 */
export function pickOptions(bag: string[], played: Set<string>, kindOf: (id: string) => string, last: string | null, rng: Rng): string[] {
  const left = [...new Set(bag)];
  const other = left.filter((id) => id !== last);
  const pool = other.length ? other : left;
  const fresh = pool.filter((id) => !played.has(id));
  const list = fresh.length ? fresh : pool;
  const calm = (id: string) => kindOf(id) !== 'action';
  const kind = calm(bag[0]!);
  const sorted = rng.shuffle([...list]).sort((a, b) => Number(calm(b) === kind) - Number(calm(a) === kind));
  return sorted.slice(0, PICK_CHOICES);
}

/** Seçilen oyun sıranın başına geçer, yerine geldiği oyun onun eski yerine */
export function takeFirst(bag: string[], id: string): string[] {
  const out = [...bag];
  const k = out.indexOf(id);
  if (k > 0) [out[0], out[k]] = [out[k]!, out[0]!];
  return out;
}
