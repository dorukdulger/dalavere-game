/** Telefon ve büyük ekranın ortak metin karşılaştırması (saf). */

const TR: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };
const ROMAN: Record<string, string> = { ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', x: '10' };

/** "  Çilek! " → "cilek"; büyük/küçük harf, Türkçe harf ve noktalama farkı yok sayılır. */
export function foldText(raw: string): string {
  return raw
    .toLocaleLowerCase('tr')
    .replace(/[çğıöşüâîû]/g, (ch) => TR[ch] ?? ch)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' ve ')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    // "g o r a" (G.O.R.A.) → "gora": art arda TEK HARFLİ kelimeler birleşir ("arif v 216" değişmez)
    .replace(/(?<![a-z0-9])[a-z](?: [a-z])+(?![a-z0-9])/g, (m) => m.replace(/ /g, ''));
}

/** Cevap karşılaştırması için: ayrıca tek başına duran Roma rakamlarını sayıya çevirir ("Rocky IV" = "Rocky 4"). */
export function answerKey(raw: string): string {
  const words = foldText(raw)
    .split(' ')
    .map((w) => ROMAN[w] ?? w);
  // Baştaki "The" yazılmasa da olur ("Revenant" = "The Revenant")
  if (words.length > 1 && words[0] === 'the') words.shift();
  return words.join(' ');
}

export function levenshtein(a: string, b: string, cap = 3): number {
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length]!;
}

/**
 * Öneri listesi. Sıra: baştan eşleşen > yazılan her kelime bir kelimenin başıyla eşleşen (sıra önemsiz:
 * "prince half" = "Half-Blood Prince") > içinde geçen.
 */
export function suggest(list: readonly string[], query: string, limit = 6): string[] {
  const q = foldText(query);
  if (!q) return [];
  const qWords = q.split(' ');
  const starts: string[] = [];
  const words: string[] = [];
  const contains: string[] = [];
  for (const item of list) {
    const f = foldText(item);
    const fw = f.split(' ');
    if (f.startsWith(q)) starts.push(item);
    else if (qWords.every((w) => fw.some((x) => x.startsWith(w)))) words.push(item);
    else if (f.includes(q)) contains.push(item);
    if (starts.length >= limit) break;
  }
  return [...starts, ...words, ...contains].slice(0, limit);
}
