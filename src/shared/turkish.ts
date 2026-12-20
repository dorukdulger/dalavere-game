/**
 * İsme Türkçe hâl eki (saf): ünlü uyumu, kaynaştırma ünsüzü ve sertleşme.
 * Ali'nin · Doruk'un · Ece'yi · Mert'e · Selin'de · Burak'tan · Ayşe'yle
 *
 * Adlar oyuncunun yazdığı her şey olabilir ("Kanye West", "ayak yalarım", "Ali 2", "BMW", "Doruk 🎅"):
 * ek, adın SON okunan kısmına göre seçilir (son kelime ya da sayı nasıl okunuyorsa). Ad olduğu gibi kalır.
 */
export const SUFFIXES = ['in', 'i', 'e', 'de', 'den', 'le'] as const;
export type Suffix = (typeof SUFFIXES)[number];

const BACK = 'aıou';
const FRONT = 'eiöü';
/** "Fıstıkçı Şahap": bunlardan sonra -de/-den → -te/-ten */
const HARD = 'fstkçşhp';

/** Yabancı harfleri Türkçe okunuşa yaklaştır (José → jose, Zoë → zoe, Ångström → angström) */
const FOREIGN: Record<string, string> = {
  á: 'a', à: 'a', â: 'a', ã: 'a', å: 'a', ā: 'a',
  é: 'e', è: 'e', ê: 'e', ë: 'e', ē: 'e', ä: 'e', æ: 'e',
  í: 'i', ì: 'i', î: 'i', ï: 'i', ī: 'i',
  ó: 'o', ò: 'o', ô: 'o', õ: 'o', ō: 'o', ø: 'ö', œ: 'ö',
  ú: 'u', ù: 'u', û: 'u', ū: 'u',
  ñ: 'n', ß: 's', w: 'v', q: 'k', x: 'ks',
};

const ONES = ['sıfır', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz'];
const TENS = ['', 'on', 'yirmi', 'otuz', 'kırk', 'elli', 'altmış', 'yetmiş', 'seksen', 'doksan'];

/** Sayının okunuşunda son kelime: 3 → üç, 20 → yirmi, 100 → yüz, 2000 → bin, 1000000 → milyon */
export function numberTail(digits: string): string {
  const d = digits.replace(/^0+(?=\d)/, '');
  const at = (k: number) => Number(d[d.length - 1 - k] ?? '0');
  if (/^0+$/.test(d)) return 'sıfır';
  if (at(0)) return ONES[at(0)]!;
  if (at(1)) return TENS[at(1)]!;
  if (at(2)) return 'yüz';
  if (at(3) || at(4) || at(5)) return 'bin';
  if (at(6) || at(7) || at(8)) return 'milyon';
  return 'milyar';
}

/** Adın sonunda okunan kelime (küçük harf, Türkçe okunuşa yakın); okunacak bir şey yoksa boş */
function spokenTail(name: string): string {
  // Sondaki emoji, noktalama ve boşlukları atla
  // (birleşik işaretler yalnız harften sonra sayılır: ❤️'deki görünmez U+FE0F harf değil)
  const m = name.match(/(\p{L}[\p{L}\p{M}]*|\d+)[^\p{L}\d]*$/u);
  if (!m) return '';
  const tail = m[1]!;
  if (/^\d+$/.test(tail)) return numberTail(tail);
  let w = [...tail.toLocaleLowerCase('tr').normalize('NFC')].map((ch) => FOREIGN[ch] ?? ch).join('');
  // İngilizce: ünsüzden sonra sondaki y "i" okunur (Tony'nin, Kelly'ye); Ay, Bey gibi ünlüden sonra ünsüz kalır
  if (/[^aeıioöuü]y$/.test(w)) w = w.slice(0, -1) + 'i';
  // Hiç ünlü yoksa harf harf okunur (BMW: be-me-ve), harf adlarının çoğu "e" ile biter
  if (![...w].some((ch) => BACK.includes(ch) || FRONT.includes(ch))) w += 'e';
  return w;
}

export function isSuffix(s: string): s is Suffix {
  return (SUFFIXES as readonly string[]).includes(s);
}

export function withSuffix(name: string, suffix: Suffix): string {
  const w = spokenTail(name) || 'e';
  const chars = [...w];
  const vowels = chars.filter((ch) => BACK.includes(ch) || FRONT.includes(ch));
  const v = vowels[vowels.length - 1] ?? 'e';
  const last = chars[chars.length - 1]!;
  const endsVowel = BACK.includes(last) || FRONT.includes(last);
  const hard = HARD.includes(last);
  // Büyük ünlü uyumu: iki yönlü (a/e) ve dört yönlü (ı/i/u/ü)
  const A = BACK.includes(v) ? 'a' : 'e';
  const I = 'aı'.includes(v) ? 'ı' : 'ou'.includes(v) ? 'u' : 'öü'.includes(v) ? 'ü' : 'i';
  const D = hard ? 't' : 'd';
  const ek = {
    in: endsVowel ? `n${I}n` : `${I}n`,
    i: endsVowel ? `y${I}` : I,
    e: endsVowel ? `y${A}` : A,
    de: `${D}${A}`,
    den: `${D}${A}n`,
    le: endsVowel ? `yl${A}` : `l${A}`,
  }[suffix];
  return `${name.trimEnd()}'${ek}`;
}

/** Cümle başındaki adın ilk harfini büyüt ("ayak yalarım dün..." → "Ayak yalarım dün...") */
export function capitalizeFirst(text: string): string {
  const [first = '', ...rest] = [...text];
  return first.toLocaleUpperCase('tr') + rest.join('');
}
