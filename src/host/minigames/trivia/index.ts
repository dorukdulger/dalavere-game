import type { GameContext } from '../types';
import { loadContent } from '../_party/content';
import { TypedQuizGame, type TypedQuestion } from '../_party/typed-quiz';
import { filmAliases, filmSuggestions, findFilm, type Film } from '../_party/films';
import { answerKey } from '../../../shared/text';

export const META = {
  id: 'trivia',
  title: 'Bilgi Yarışması',
  rule: 'Cevabı yaz ya da listeden seç; en hızlı doğru yazan kazanır.',
  icon: '🧠',
  tags: ['Kısa', 'Yazı'],
};

/** kind: öneri listesinin türü (answer-bank.json). number/year: sayı yazılır. */
interface Entry { q: string; a: string; kind: string; accept?: string[]; tol?: number }
const COUNT = 8;
const KIND_LABEL: Record<string, string> = {
  person: '👤 Kişi', country: '🌍 Ülke', city: '🏙️ Şehir', place: '📍 Yer', element: '⚗️ Element', planet: '🪐 Gök cismi',
  number: '🔢 Sayı', year: '📅 Yıl', film: '🎬 Film', other: '💡',
};

export class Trivia extends TypedQuizGame {
  id = META.id;
  title = META.title;
  rule = META.rule;
  controlsLegend = ['Ekranda soru', '✍️ Yaz, listeden seç', 'Hızlı doğru = çok puan'];
  protected questionTime = 22;
  protected revealTime = 4;
  private entries: Entry[] = [];
  private bank: Record<string, string[]> = {};
  private films: Film[] = [];

  async init(ctx: GameContext) {
    const [entries, bank, films] = await Promise.all([loadContent<Entry[]>('trivia'), loadContent<Record<string, string[]>>('answer-bank'), loadContent<Film[]>('films')]);
    this.entries = entries.filter((e) => e.q && e.a && e.kind);
    if (!this.entries.length) throw new Error('content/trivia.json boş');
    this.bank = { ...bank, film: filmSuggestions(films) };
    this.films = films;
    // Her cevap kendi türünün listesinde de olsun
    for (const e of this.entries) {
      if (e.kind === 'number' || e.kind === 'year') continue;
      const list = (this.bank[e.kind] ??= []);
      if (!list.includes(e.a)) list.push(e.a);
    }
    await super.init(ctx);
  }

  protected makeQuestions(): TypedQuestion[] {
    return this.rng.shuffle([...this.entries]).slice(0, COUNT).map((e) => {
      const numeric = e.kind === 'number' || e.kind === 'year';
      return {
        prompt: e.q,
        style: 'text' as const,
        sub: KIND_LABEL[e.kind] ?? '💡',
        answer: e.a,
        // Film sorularında filmin İngilizce ve diğer adları da doğru
        accept: [...(e.accept ?? []), ...(e.kind === 'film' ? filmAliasesFor(this.films, e.a) : [])],
        numeric,
        tolerance: e.tol,
        suggestions: numeric ? undefined : [...(this.bank[e.kind] ?? [])].sort((a, b) => a.localeCompare(b, 'tr')),
      };
    });
  }

  protected wrongGuess(q: TypedQuestion): string {
    if (q.numeric) return String(Math.round(Number(q.answer) * this.rng.range(0.8, 1.2)));
    return this.rng.pick(q.suggestions?.filter((s) => s !== q.answer) ?? ['bilmem']);
  }
}

function filmAliasesFor(films: Film[], name: string): string[] {
  const f = findFilm(films, name, answerKey);
  return f ? [f.tr, ...filmAliases(f)] : [];
}
