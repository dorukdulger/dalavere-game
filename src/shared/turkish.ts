/**
 * Özel isme Türkçe hâl eki (saf): ünlü uyumu, kaynaştırma ünsüzü ve sertleşme.
 * Ali'nin · Doruk'un · Ece'yi · Mert'e · Selin'de · Burak'tan · Ayşe'yle
 */
export const SUFFIXES = ['in', 'i', 'e', 'de', 'den', 'le'] as const;
export type Suffix = (typeof SUFFIXES)[number];

const BACK = 'aıouâû';
const FRONT = 'eiöüî';
/** "Fıstıkçı Şahap": bunlardan sonra -de/-den → -te/-ten */
const HARD = 'fstkçşhp';

export function isSuffix(s: string): s is Suffix {
  return (SUFFIXES as readonly string[]).includes(s);
}

export function withSuffix(name: string, suffix: Suffix): string {
  const letters = [...name.toLocaleLowerCase('tr')].filter((ch) => /\p{L}/u.test(ch));
  const vowels = letters.filter((ch) => BACK.includes(ch) || FRONT.includes(ch));
  const v = vowels[vowels.length - 1] ?? 'e';
  const last = letters[letters.length - 1] ?? 'z';
  const endsVowel = BACK.includes(last) || FRONT.includes(last);
  const hard = HARD.includes(last);
  // Büyük ünlü uyumu: iki yönlü (a/e) ve dört yönlü (ı/i/u/ü)
  const A = BACK.includes(v) ? 'a' : 'e';
  const I = 'aıâ'.includes(v) ? 'ı' : 'ouû'.includes(v) ? 'u' : 'öü'.includes(v) ? 'ü' : 'i';
  const D = hard ? 't' : 'd';
  const ek = {
    in: endsVowel ? `n${I}n` : `${I}n`,
    i: endsVowel ? `y${I}` : I,
    e: endsVowel ? `y${A}` : A,
    de: `${D}${A}`,
    den: `${D}${A}n`,
    le: endsVowel ? `yl${A}` : `l${A}`,
  }[suffix];
  return `${name}'${ek}`;
}
