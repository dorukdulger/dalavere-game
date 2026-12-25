import { TypedQuizGame, type TypedQuestion } from '../_party/typed-quiz';

export const META = {
  id: 'quick-math',
  title: 'Hızlı Hesap',
  rule: 'Sonucu telefona yaz; en hızlı doğru yazan kazanır.',
  icon: '➕',
  tags: ['Kısa', 'Yazı'],
};

export class QuickMath extends TypedQuizGame {
  id = META.id;
  title = META.title;
  rule = META.rule;
  controlsLegend = ['Ekrandaki işlemi çöz, sonucu yaz', '*Hızlı doğru* daha çok puan'];
  protected questionTime = 15;
  protected revealTime = 3;
  protected wrongMeme = 'yanlis-hesap';

  /** Zorluk soru soru artar. Tüm sonuçlar pozitif tam sayıdır. */
  protected makeQuestions(): TypedQuestion[] {
    const r = this.rng;
    const q = (prompt: string, answer: number): TypedQuestion => ({ prompt: `${prompt} = ?`, style: 'huge', answer: String(answer), numeric: true });
    const out: TypedQuestion[] = [];
    { const a = r.int(12, 19), b = r.int(4, 9); out.push(q(`${a} × ${b}`, a * b)); }
    { const a = r.int(128, 489), b = r.int(137, 488); out.push(q(`${a} + ${b}`, a + b)); }
    { const a = r.int(512, 974), b = r.int(138, 489); out.push(q(`${a} − ${b}`, a - b)); }
    { const p = r.pick([15, 25, 35, 45, 60, 75]); const n = 20 * r.int(3, 24); out.push(q(`${n} sayısının %${p}'i`, (n * p) / 100)); }
    { const d = r.int(6, 15), k = r.int(12, 29); out.push(q(`${d * k} ÷ ${d}`, k)); }
    { const n = r.int(13, 29); out.push(q(`${n}²`, n * n)); }
    { const a = r.int(14, 59), b = r.int(6, 9), c = r.int(7, 14); out.push(q(`${a} + ${b} × ${c}`, a + b * c)); }
    { const a = r.int(7, 19), b = r.int(6, 18), c = r.int(3, 8), d = r.int(5, 30); out.push(q(`(${a} + ${b}) × ${c} − ${d}`, (a + b) * c - d)); }
    return out;
  }

  protected wrongGuess(q: TypedQuestion): string {
    return String(Number(q.answer) + this.rng.pick([-10, -2, -1, 1, 2, 10]));
  }
}
