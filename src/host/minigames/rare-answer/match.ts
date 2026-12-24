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

/** Kulaktan yazım: "Vaşington" = "Washington", "Maroco" = "Marocco". Yalnız yakınlık ölçerken kullanılır. */
function bySound(k: string): string {
  return k
    .replace(/ /g, '')
    .replace(/ph/g, 'f')
    .replace(/([sct])h/g, '$1')
    .replace(/w/g, 'v')
    .replace(/x/g, 'ks')
    .replace(/q|ck/g, 'k')
    .replace(/(.)\1+/g, '$1');
}

/** Harf hatası sayısı: eksik, fazla, yanlış harf ya da yer değiştirmiş iki komşu harf 1 sayılır */
function typos(a: string, b: string): number {
  let before: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      let d = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, before[j - 2]! + 1);
      row.push(d);
    }
    before = prev;
    prev = row;
  }
  return prev[b.length]!;
}

/** Bu uzunluktaki adda kaç harf hatası affedilir: kısa ad başka bir şey olabilir */
function allowed(length: number): number {
  return length < 4 ? 0 : length < 7 ? 1 : length < 10 ? 2 : 3;
}

/** Yazılanın ada uzaklığı (0: aynı okunuyor); çok uzaksa Infinity */
function distance(typed: string, name: string): number {
  const a = bySound(typed);
  const b = bySound(name);
  // Kısa adda ilk harf tutmalı: "Pars" ile "Kars" başka şey
  if (Math.min(a.length, b.length) < 6 && a[0] !== b[0]) return Infinity;
  const d = typos(a, b);
  return d <= allowed(Math.min(a.length, b.length)) ? d : Infinity;
}

const letters = (words: string[]) => words.join('').length;

/** Eksik ya da fazla kelimeyle yazılmış mı: "sarı çizmeli" → "Sarı Çizmeli Mehmet Ağa", "Kıbrıs adası" → "Kıbrıs" */
function partOf(typed: string, name: string, real: boolean): boolean {
  const t = typed.split(' ');
  const n = name.split(' ');
  // Fazla kelime başka bir ad kuruyorsa benzetilmez: "Güney Sudan" → "Sudan" değil
  if (t.length === n.length || (real && t.length > n.length)) return false;
  const [few, many] = t.length < n.length ? [t, n] : [n, t];
  return letters(few) >= 3 && letters(few) / letters(many) >= 0.4 && few.every((w) => many.some((m) => distance(w, m) <= (real ? 0 : 1)));
}

export interface MatchHints {
  /** Harfli soru: başka harfle başlayan yazı hiçbir cevaba benzetilmez */
  starts?: string;
  /** Oyundaki bütün adlar (normalize): "Nijerya" yazan "Nijer"i yanlış yazmış sayılmaz, başka bir şey demiştir */
  known?: ReadonlySet<string>;
}

/** Bütün soruların bütün adları: canonicalAnswer'ın known'ı */
export function knownNames(lists: readonly (readonly string[])[]): Set<string> {
  return new Set(lists.flatMap((l) => l.flatMap((e) => e.split('|').map(normalizeAnswer))));
}

/**
 * Yazılana en yakın cevap (Aralık 24, kullanıcı isteği: telefonda liste çıkmaz, en yakınını oyun bulur). Sırayla:
 * birebir → az harf hatası → eksik ya da fazla kelime. Birkaç cevaba eşit yakınsa en bilineni, yani en az puanlısı
 * sayılır: belirsiz yazmak kazandırmasın. Hiçbirine yakın değilse null.
 * idx en bilinenden aza sıralıdır.
 */
export function canonicalAnswer(raw: string, idx: ReadonlyMap<string, string>, { starts, known }: MatchHints = {}): string | null {
  const k = normalizeAnswer(raw);
  if (!k) return null;
  const hit = idx.get(k);
  if (hit) return hit;
  if (starts && !startsWithLetter(raw, starts)) return null;
  const real = known?.has(k) ?? false;
  let best = Infinity;
  let found: string | null = null;
  if (!real) for (const [name, canon] of idx) {
    const d = distance(k, name);
    if (d >= best) continue;
    best = d;
    found = canon;
  }
  if (found) return found;
  for (const [name, canon] of idx) if (partOf(k, name, real)) return canon;
  return null;
}

/** Boş cevaplar gruplanmaz. idx verilirse cevaplar listedeki asıl ada çevrilip öyle gruplanır. */
export function groupAnswers(answers: Map<string, string>, idx?: ReadonlyMap<string, string>, hints?: MatchHints): AnswerGroup[] {
  const groups: AnswerGroup[] = [];
  for (const [pid, raw] of answers) {
    const canon = idx?.size ? canonicalAnswer(raw, idx, hints) : null;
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

/** En bilinen cevap 1, en az bilinen bu kadar puan */
export const MAX_POINTS = 5;
/** Listede olmayan ama kabul edilen cevap: gerçekten nadir mi, yoksa yanlış mı belli değil */
export const UNLISTED_POINTS = 3;

/** Cevabın bilinirlik sırası (1: en bilinen). answers ölçülen bilinirliğe göre çoktan aza sıralıdır. Listede yoksa 0 */
export function rankOf(display: string, answers: readonly string[]): number {
  return answers.findIndex((a) => a.split('|')[0]!.trim() === display) + 1;
}

/** Liste beş eşit dilime bölünür: en bilinen beşte bir 1 puan, en az bilinen beşte bir 5 puan */
export function worthOf(rank: number, total: number): number {
  return rank < 1 ? UNLISTED_POINTS : 1 + Math.floor(((rank - 1) * MAX_POINTS) / total);
}

/** Aynı cevabı yazanlar puanı bölüşür (aşağı yuvarlanır) */
export function shareOf(worth: number, count: number): number {
  return Math.floor(worth / Math.max(1, count));
}
