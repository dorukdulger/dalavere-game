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

/** Öneri satırı: "Ad|diğer adı|bir diğeri". Listede yalnız ilk ad görünür, öteki adlar da aranır */
export const suggestionName = (item: string): string => item.split('|')[0]!;

/** Alfabetik, yalnız görünen ada göre; "Buz Devri" < "Buz Devri 2" */
export const byName = (a: string, b: string): number => suggestionName(a).localeCompare(suggestionName(b), 'tr', { numeric: true });

export interface Suggestion {
  name: string;
  /** Yazılan, asıl ada değil bu diğer ada uyuyorsa o ad ("Ice Age 2" → Buz Devri 2) */
  via?: string;
}

/**
 * Öneri listesi: her cevap TEK satır (kullanıcı, Aralık 24: "hem Buz Devri hem Buz Devri 1 var").
 * Sıra: baştan eşleşen > yazılan her kelime bir kelimenin başıyla eşleşen (sıra önemsiz:
 * "prince half" = "Half-Blood Prince") > içinde geçen.
 */
export function suggestItems(list: readonly string[], query: string, limit = 6): Suggestion[] {
  const q = foldText(query);
  if (!q) return [];
  const qWords = q.split(' ');
  const rank = (name: string): 0 | 1 | 2 | 3 => {
    const f = foldText(name);
    if (f.startsWith(q)) return 0;
    const fw = f.split(' ');
    if (qWords.every((w) => fw.some((x) => x.startsWith(w)))) return 1;
    return f.includes(q) ? 2 : 3;
  };
  const out: Suggestion[][] = [[], [], []];
  for (const item of list) {
    const names = item.split('|');
    const ranks = names.map(rank);
    const best = Math.min(...ranks) as 0 | 1 | 2 | 3;
    if (best < 3) out[best]!.push({ name: names[0]!, via: ranks[0] === 3 ? names[ranks.indexOf(best)] : undefined });
    if (out[0]!.length >= limit) break;
  }
  return out.flat().slice(0, limit);
}

export const suggest = (list: readonly string[], query: string, limit = 6): string[] => suggestItems(list, query, limit).map((s) => s.name);
