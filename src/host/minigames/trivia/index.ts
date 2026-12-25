import { History } from '../../history';
import type { GameContext } from '../types';
import { loadContent } from '../_party/content';
import { TypedQuizGame, type TypedQuestion } from '../_party/typed-quiz';
import { filmAliases, filmSuggestions, findFilm, type Film } from '../_party/films';
import { letterCount } from '../_party/word';
import { answerKey, byName, suggestionName } from '../../../shared/text';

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
/** Ters köşe sorusu. note: sonuçta çıkan espri ya da bilgi; all: şaka sorusu, her şık doğru */
interface Twist { q: string; a: string; wrong: string[]; note?: string; all?: boolean }
/** Kelime sorusu: esprili ipucu, tek kelimelik cevap. first: gecenin ilk kelime sorusu (tanıtım klibindeki espri) */
interface Word { q: string; a: string; accept?: string[]; first?: boolean }

/** Oyunun akışı: c = şıklı (kolaydan zora), t = ters köşe, k = kelime, y = yazmalı */
const PLAN = ['c1', 't', 'k', 'y', 't', 'c2', 'k', 'y', 'c3', 't'] as const;
const CHOICE_TIME = 16;
/** Ters köşede şıklar okunur, sonuçta da espri okunur */
const TWIST_TIME = 20;
const TWIST_REVEAL = 7;
const WORD_TIME = 26;
/** Bu gece sorulanlar: oyun ikinci kez açılırsa aynı sorular gelmesin */
const asked = new Set<string>();
/** Önceki geceler dahil sorulanlar: en az çıkan önce gelir */
const history = new History('yp_bilgi');
const KIND_LABEL: Record<string, string> = {
  person: 'Kişi', country: 'Ülke', city: 'Şehir', place: 'Yer', element: 'Element', planet: 'Gök cismi',
  number: 'Sayı', year: 'Yıl', film: 'Film', other: '',
};

export class Trivia extends TypedQuizGame {
  id = META.id;
  title = META.title;
  rule = META.rule;
  controlsLegend = ['Şıklı soruda dokun, yazılıda *harf sayısına* bak', '*Hızlı doğru* daha çok puan'];
  protected questionTime = 22;
  protected revealTime = 4.5;
  private entries: Entry[] = [];
  private choices: Choice[] = [];
  private twists: Twist[] = [];
  private words: Word[] = [];
  private bank: Record<string, string[]> = {};
  private films: Film[] = [];

  async init(ctx: GameContext) {
    const [entries, choices, twists, own, words, bank, films] = await Promise.all([loadContent<Entry[]>('trivia'), loadContent<Choice[]>('trivia-choice'), loadContent<Twist[]>('trivia-ters'), loadContent<Twist[]>('trivia-ozel').catch(() => []), loadContent<Word[]>('trivia-words'), loadContent<Record<string, string[]>>('answer-bank'), loadContent<Film[]>('films')]);
    this.entries = entries.filter((e) => e.q && e.a && e.kind);
    this.choices = choices;
    // trivia-ozel.json isteğe bağlı: git'e girmeyen, yalnız bu bilgisayardaki sorular
    this.twists = [...twists, ...own];
    this.words = words;
    if (!this.entries.length || !choices.length || !twists.length || !words.length) throw new Error('content/trivia*.json boş');
    this.bank = { ...bank, film: filmSuggestions(films) };
    this.films = films;
    // Her cevap kendi türünün listesinde de olsun
    for (const e of this.entries) {
      if (e.kind === 'number' || e.kind === 'year') continue;
      const list = (this.bank[e.kind] ??= []);
      if (!list.some((s) => suggestionName(s) === e.a)) list.push(e.a);
    }
    await super.init(ctx);
  }

  protected makeQuestions(): TypedQuestion[] {
    return PLAN.map((kind) => {
      if (kind === 'k') return this.wordQuestion(this.draw(this.words, (w) => !!w.first) ?? this.draw(this.words)!);
      if (kind === 'y') return this.typedQuestion(this.draw(this.entries)!);
      if (kind === 't') return this.twistQuestion(this.draw(this.twists)!);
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
    const x = this.rng.pick(history.least(fresh, (e) => e.q));
    asked.add(x.q);
    history.mark(x.q);
    return x;
  }

  private choiceQuestion(c: Choice): TypedQuestion {
    return { prompt: c.q, style: 'text', answer: c.a, options: this.rng.shuffle([c.a, ...c.wrong]), time: CHOICE_TIME };
  }

  private twistQuestion(t: Twist): TypedQuestion {
    return { prompt: t.q, style: 'text', sub: 'Ters köşe', answer: t.a, options: this.rng.shuffle([t.a, ...t.wrong]), allRight: t.all, note: t.note, time: TWIST_TIME, reveal: TWIST_REVEAL };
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
      suggestions: numeric ? undefined : [...(this.bank[e.kind] ?? [])].sort(byName),
    };
  }

  protected wrongGuess(q: TypedQuestion): string {
    if (q.options) return this.rng.pick(q.options.filter((o) => o !== q.answer));
    if (q.letterOrder) return this.rng.pick(this.words.filter((w) => w.a !== q.answer)).a;
    if (q.numeric) return String(Math.round(Number(q.answer) * this.rng.range(0.8, 1.2)));
    return this.rng.pick(q.suggestions?.map(suggestionName).filter((s) => s !== q.answer) ?? ['bilmem']);
  }
}

function filmAliasesFor(films: Film[], name: string): string[] {
  const f = findFilm(films, name, answerKey);
  return f ? [f.tr, ...filmAliases(f)] : [];
}
