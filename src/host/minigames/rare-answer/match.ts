/** Nadir Cevap: cevapları karşılaştırma (saf, test edilebilir). */

const TR: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', i: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };

/** "  Çilek! " → "cilek". Türkçe harfsiz yazan da aynı sayılır. */
export function normalizeAnswer(raw: string): string {
  return raw
    .toLocaleLowerCase('tr')
    .replace(/[çğıöşüâîû]/g, (ch) => TR[ch] ?? ch)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function lev(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 1) return 2;
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)] as number[]);
  for (let j = 1; j <= b.length; j++) dp[0]![j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i]![j] = Math.min(dp[i - 1]![j]! + 1, dp[i]![j - 1]! + 1, dp[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[a.length]![b.length]!;
}

/** Aynı sayılır mı? Birebir aynı, ya da 5+ harfte tek harf yazım hatası. */
export function sameAnswer(a: string, b: string): boolean {
  if (a === b) return true;
  return Math.min(a.length, b.length) >= 5 && lev(a, b) <= 1;
}

export interface AnswerGroup {
  key: string;
  /** ekranda gösterilecek: listedeki asıl ad, listede yoksa ilk yazanın yazdığı */
  display: string;
  players: string[];
  /** cevap listesinde var mı (liste verilmediyse hep true) */
  listed: boolean;
}

/**
 * Cevap listesi: "Cristiano Ronaldo|Ronaldo|CR7" → ilk ad asıl, diğerleri eş anlamlı.
 * Dönüş: normalize edilmiş her ad → asıl ad. Aynı şeyi farklı yazanlar böylece birleşir.
 */
export function buildAnswerIndex(entries: readonly string[]): Map<string, string> {
  const idx = new Map<string, string>();
  for (const e of entries) {
    const names = e.split('|').map((n) => n.trim()).filter(Boolean);
    const canon = names[0];
    if (!canon) continue;
    for (const n of names) {
      const k = normalizeAnswer(n);
      if (k && !idx.has(k)) idx.set(k, canon);
    }
  }
  return idx;
}

/** Telefondaki öneri listesi: asıl adlar ve eş anlamlılar */
export function answerNames(entries: readonly string[]): string[] {
  return [...new Set(entries.flatMap((e) => e.split('|').map((n) => n.trim()).filter(Boolean)))];
}

/** Listedeki asıl ad (5+ harfte tek harf hatası da olur); listede yoksa null */
export function canonicalAnswer(raw: string, idx: ReadonlyMap<string, string>): string | null {
  const k = normalizeAnswer(raw);
  if (!k) return null;
  const hit = idx.get(k);
  if (hit) return hit;
  for (const [key, canon] of idx) if (sameAnswer(key, k)) return canon;
  return null;
}

/** Boş cevaplar gruplanmaz. idx verilirse cevaplar listedeki asıl ada çevrilip öyle gruplanır. */
export function groupAnswers(answers: Map<string, string>, idx?: ReadonlyMap<string, string>): AnswerGroup[] {
  const groups: AnswerGroup[] = [];
  for (const [pid, raw] of answers) {
    const canon = idx?.size ? canonicalAnswer(raw, idx) : null;
    const listed = !idx?.size || canon !== null;
    const key = normalizeAnswer(canon ?? raw);
    if (!key) continue;
    // Listedeki iki farklı ad (ör. Kars / Kar) yazım hatası sayılıp birleşmesin: listeliler birebir eşleşir
    const g = groups.find((x) => (listed && x.listed && idx?.size ? x.key === key : sameAnswer(x.key, key)));
    if (g) g.players.push(pid);
    else groups.push({ key, display: canon ?? raw.trim(), players: [pid], listed });
  }
  return groups.sort((a, b) => a.players.length - b.players.length || a.key.localeCompare(b.key));
}

/** "M ile başlayan ülke": cevap o harfle mi başlıyor? Türkçe harfsiz yazan da geçer (Cekya, Ç için kabul). */
export function startsWithLetter(raw: string, letter: string): boolean {
  return normalizeAnswer(raw)[0] === normalizeAnswer(letter)[0];
}

/** Cevabın genel bilinirliği: 0 herkesin aklına gelir · 1 az bilinir · 2 nadir */
export type Rarity = 0 | 1 | 2;
export const RARITY = [
  { name: 'yaygın', points: 1 },
  { name: 'az bilinen', points: 3 },
  { name: 'nadir', points: 5 },
] as const;
/** Listede olmayan ama kabul edilen cevap: gerçekten nadir mi, yoksa yanlış mı belli değil */
const UNLISTED: Rarity = 1;

/** answers çok bilinenden nadire sıralı; tiers: [yaygın sayısı, az bilinen sayısı], kalanı nadir */
export function rarityOf(display: string, listed: boolean, answers: readonly string[], tiers: readonly [number, number]): Rarity {
  const i = listed ? answers.findIndex((a) => a.split('|')[0]!.trim() === display) : -1;
  if (i < 0) return UNLISTED;
  return i < tiers[0] ? 0 : i < tiers[0] + tiers[1] ? 1 : 2;
}

/** Nadir cevap çok puan; aynı cevabı yazanlar puanı bölüşür (aşağı yuvarlanır) */
export function pointsFor(rarity: Rarity, count: number): number {
  return Math.floor(RARITY[rarity].points / Math.max(1, count));
}
