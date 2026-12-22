import type { GameContext } from '../types';
import { loadContent } from '../_party/content';
import { TypedQuizGame, type TypedQuestion } from '../_party/typed-quiz';
import { filmAliases, filmSuggestions, findFilm, type Film } from '../_party/films';
import { letterCount } from '../_party/word';
import { answerKey } from '../../../shared/text';

export const META = {
  id: 'trivia',
  title: 'Bilgi Yarışması',
  rule: 'Bazen şık seç, bazen cevabı yaz; hızlı doğru daha çok puan.',
  icon: '🧠',
  tags: ['Kısa', 'Yazı'],
};

/** kind: öneri listesinin türü (answer-bank.json). number/year: sayı yazılır. */
interface Entry { q: string; a: string; kind: string; accept?: string[]; tol?: number }
/** Şıklı soru; level: 1 kolay, 3 zor */
interface Choice { q: string; a: string; wrong: string[]; level: number }
/** Kelime sorusu: esprili ipucu, tek kelimelik cevap. first: gecenin ilk kelime sorusu (tanıtım klibindeki espri) */
interface Word { q: string; a: string; accept?: string[]; first?: boolean }

/** Oyunun akışı: c = şıklı (kolaydan zora), k = kelime, y = yazmalı */
const PLAN = ['c1', 'k', 'y', 'c2', 'k', 'y', 'c2', 'k', 'y', 'c3'] as const;
const CHOICE_TIME = 16;
const WORD_TIME = 26;
/** Bu gece sorulanlar: oyun ikinci kez açılırsa aynı sorular gelmesin */
const asked = new Set<string>();
const KIND_LABEL: Record<string, string> = {
  person: 'Kişi', country: 'Ülke', city: 'Şehir', place: 'Yer', element: 'Element', planet: 'Gök cismi',
  number: 'Sayı', year: 'Yıl', film: 'Film', other: '',
};

export class Trivia extends TypedQuizGame {
  id = META.id;
  title = META.title;
  rule = META.rule;
  controlsLegend = ['Şıklı soruda dokun', 'Kelimede harf sayısına bak, yaz', 'Hızlı doğru = çok puan'];
  protected questionTime = 22;
  protected revealTime = 4.5;
  private entries: Entry[] = [];
  private choices: Choice[] = [];
  private words: Word[] = [];
  private bank: Record<string, string[]> = {};
  private films: Film[] = [];

  async init(ctx: GameContext) {
    const [entries, choices, words, bank, films] = await Promise.all([loadContent<Entry[]>('trivia'), loadContent<Choice[]>('trivia-choice'), loadContent<Word[]>('trivia-words'), loadContent<Record<string, string[]>>('answer-bank'), loadContent<Film[]>('films')]);
    this.entries = entries.filter((e) => e.q && e.a && e.kind);
    this.choices = choices;
    this.words = words;
    if (!this.entries.length || !choices.length || !words.length) throw new Error('content/trivia*.json boş');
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
    return PLAN.map((kind) => {
      if (kind === 'k') return this.wordQuestion(this.draw(this.words, (w) => !!w.first) ?? this.draw(this.words)!);
      if (kind === 'y') return this.typedQuestion(this.draw(this.entries)!);
      const level = Number(kind[1]);
      return this.choiceQuestion(this.draw(this.choices, (c) => c.level === level) ?? this.draw(this.choices)!);
    });
  }

  /** Bu gece sorulmamış bir soru çeker; hepsi sorulduysa baştan başlar. Koşula uyan yeni soru yoksa undefined */
  private draw<T extends { q: string }>(pool: T[], want?: (x: T) => boolean): T | undefined {
    let fresh = pool.filter((x) => !asked.has(x.q) && (!want || want(x)));
    if (!fresh.length) {
      if (want) return undefined;
      for (const x of pool) asked.delete(x.q);
      fresh = pool;
    }
    const x = this.rng.pick(fresh);
    asked.add(x.q);
    return x;
  }

  private choiceQuestion(c: Choice): TypedQuestion {
    return { prompt: c.q, style: 'text', answer: c.a, options: this.rng.shuffle([c.a, ...c.wrong]), time: CHOICE_TIME };
  }

  private wordQuestion(w: Word): TypedQuestion {
    const n = letterCount(w.a);
    return { prompt: w.q, style: 'text', sub: `${n} harf`, answer: w.a, accept: w.accept, time: WORD_TIME, letterOrder: this.rng.shuffle([...Array(n).keys()]) };
  }

  private typedQuestion(e: Entry): TypedQuestion {
    const numeric = e.kind === 'number' || e.kind === 'year';
    return {
      prompt: e.q,
      style: 'text' as const,
      sub: KIND_LABEL[e.kind] ?? '',
      answer: e.a,
      // Film sorularında filmin İngilizce ve diğer adları da doğru
      accept: [...(e.accept ?? []), ...(e.kind === 'film' ? filmAliasesFor(this.films, e.a) : [])],
      numeric,
      tolerance: e.tol,
      suggestions: numeric ? undefined : [...(this.bank[e.kind] ?? [])].sort((a, b) => a.localeCompare(b, 'tr')),
    };
  }

  protected wrongGuess(q: TypedQuestion): string {
    if (q.options) return this.rng.pick(q.options.filter((o) => o !== q.answer));
    if (q.letterOrder) return this.rng.pick(this.words.filter((w) => w.a !== q.answer)).a;
    if (q.numeric) return String(Math.round(Number(q.answer) * this.rng.range(0.8, 1.2)));
    return this.rng.pick(q.suggestions?.filter((s) => s !== q.answer) ?? ['bilmem']);
  }
}

function filmAliasesFor(films: Film[], name: string): string[] {
  const f = findFilm(films, name, answerKey);
  return f ? [f.tr, ...filmAliases(f)] : [];
}
