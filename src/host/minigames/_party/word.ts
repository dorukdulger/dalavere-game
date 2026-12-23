/** Kelime sorusu: harf kutuları (saf, test edilebilir). */

/** Açılmaya başlama ve bitiş anı (sürenin oranı) */
const OPEN_FROM = 0.35;
const OPEN_TO = 0.85;
/** Bu kadar harf sonuna kadar kapalı kalır */
const KEEP_HIDDEN = 2;

/** Harf sayısı: boşluk ve noktalama sayılmaz */
export function letterCount(text: string): number {
  return [...text].filter((c) => /[\p{L}\p{N}]/u.test(c)).length;
}

/** Sürenin `at` oranında (0-1) kaç harf açık olmalı */
export function openLetters(letters: number, at: number): number {
  const max = Math.max(0, letters - KEEP_HIDDEN);
  if (at < OPEN_FROM || !max) return 0;
  return Math.min(max, 1 + Math.floor(((at - OPEN_FROM) / (OPEN_TO - OPEN_FROM)) * max));
}

/** Kelime kelime kutular; açılmamış harf null. order: harflerin açılma sırası (boşluklar hariç dizin) */
export function wordCells(answer: string, order: readonly number[], open: number): (string | null)[][] {
  const shown = new Set(order.slice(0, open));
  let i = 0;
  return answer
    .toLocaleUpperCase('tr')
    .split(' ')
    .map((w) => [...w].map((c) => (shown.has(i++) ? c : null)));
}
