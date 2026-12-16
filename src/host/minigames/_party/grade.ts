/** Yazılı cevap değerlendirme (saf, test edilebilir). */
import { answerKey, levenshtein } from '../../../shared/text';

export interface Gradable {
  answer: string;
  /** Kabul edilen başka yazımlar */
  accept?: string[];
  numeric?: boolean;
  /** Sayısal cevapta kabul edilen sapma (varsayılan 0) */
  tolerance?: number;
}

/** "42.195" → 42195, "1,5" → 1.5, "  300 000 " → 300000 */
export function parseNumber(raw: string): number | null {
  let t = raw.trim().replace(/\s+/g, '');
  if (!t) return null;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

const digits = (s: string) => s.replace(/\D/g, '');

export function isCorrect(q: Gradable, raw: string): boolean {
  if (q.numeric) {
    const n = parseNumber(raw);
    return n !== null && Math.abs(n - Number(q.answer)) <= (q.tolerance ?? 0);
  }
  const typed = answerKey(raw);
  if (!typed) return false;
  const targets = [q.answer, ...(q.accept ?? [])];
  for (const t of targets) {
    const key = answerKey(t);
    if (typed === key) return true;
    // "Buz Devri 3: Dinozorların Şafağı" → "Buz Devri 3" de kabul (yalnız numaralı devam filmlerinde)
    const colon = t.indexOf(':');
    if (colon > 0) {
      const head = answerKey(t.slice(0, colon));
      if (/\d/.test(head) && typed === head) return true;
    }
    // Tek harf yazım hatası: uzun cevapta ve SAYILAR aynıysa ("Arabalar 2" ≠ "Arabalar 3")
    if (key.length >= 6 && digits(key) === digits(typed) && levenshtein(key, typed, 1) <= 1) return true;
  }
  return false;
}
