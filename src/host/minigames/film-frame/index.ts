import { FRAMES_PER_FILM, MIN_FRAMES, filmSlug } from '../../../shared/film-frames';
import { History } from '../../history';
import { tvUrl } from '../../net';
import type { GameContext } from '../types';
import { loadContent } from '../_party/content';
import { TypedQuizGame, type TypedQuestion } from '../_party/typed-quiz';
import { suggestionName } from '../../../shared/text';
import { filmAliases, filmLabel, filmSuggestions, seriesNames, seriesSiblings, type Film } from '../_party/films';

export const META = {
  id: 'film-frame',
  title: 'Film Karesi',
  rule: 'Ekrandaki kare hangi filmden ya da diziden? Erken bilen çok kazanır.',
  icon: '🎬',
  tags: ['Kısa', 'Yazı'],
};

/** Kareler inmemişse kullanılan yedek: emojiden bil. answer, content/films.json listesinde OLMALI. */
/** series: true → cevap serinin geneli; serinin her filmi doğru sayılır */
interface EmojiEntry { emoji: string; answer: string; accept?: string[]; hint?: string; series?: boolean }
const COUNT = 8;
/** Önceki oyunlarda ve gecelerde sorulan filmler: en az çıkan önce gelir */
const asked = new History('yp_filmler');

export class FilmFrame extends TypedQuizGame {
  id = META.id;
  title = META.title;
  rule = META.rule;
  controlsLegend = ['Kareler *zordan kolaya* açılır', 'Yaz, listeden seç: *tek hakkın var*', 'Türkçe ya da İngilizce ad olur'];
  protected questionTime = 28;
  protected revealTime = 5;
  private emojis: EmojiEntry[] = [];
  private films: Film[] = [];
  private names: string[] = [];
  /** Emoji sorularında cevap serinin geneli de olabilir */
  private emojiNames: string[] = [];
  private frames: Record<string, string[]> = {};
  /** Önden indirilen kareler (çöp toplanmasın diye tutulur) */
  private preloaded: HTMLImageElement[] = [];

  async init(ctx: GameContext) {
    const [emojis, films, frames] = await Promise.all([
      loadContent<EmojiEntry[]>('emoji-films'),
      loadContent<Film[]>('films'),
      fetch(tvUrl('/api/frames'), { cache: 'no-store' }).then((r) => (r.ok ? (r.json() as Promise<Record<string, string[]>>) : {})).catch(() => ({})),
    ]);
    this.films = films.filter((f) => f.tr);
    const known = new Set(this.films.map((f) => f.tr));
    for (const e of emojis) if (!known.has(e.answer)) this.films.push({ tr: e.answer });
    this.emojis = emojis.filter((e) => e.emoji && e.answer);
    this.frames = frames;
    this.names = filmSuggestions(films.filter((f) => f.tr));
    this.emojiNames = filmSuggestions(this.films, true);
    await super.init(ctx);
  }

  protected makeQuestions(): TypedQuestion[] {
    const ready = this.films.filter((f) => !f.isSeries && (this.frames[filmSlug(f.tr)]?.length ?? 0) >= MIN_FRAMES);
    // Seri başına en fazla bir film
    const used = new Set<string>();
    const picked = asked.sort(this.rng.shuffle([...ready]), (f) => f.tr).filter((f) => {
      const key = f.series ?? f.tr;
      return !used.has(key) && used.add(key);
    }).slice(0, COUNT);
    if (picked.length < COUNT) return this.emojiQuestions();
    return picked.map((film) => {
      asked.mark(film.tr);
      const frames = this.frames[filmSlug(film.tr)]!.slice(0, FRAMES_PER_FILM);
      for (const src of frames) {
        const img = new Image();
        img.src = src;
        this.preloaded.push(img);
      }
      return {
        prompt: '',
        style: 'huge' as const,
        sub: film.tv ? 'Hangi dizi?' : 'Hangi film?',
        frames,
        answer: film.tr,
        accept: filmAliases(film),
        related: seriesSiblings(this.films, film),
        shown: filmLabel(film),
        suggestions: this.names,
      };
    });
  }

  private emojiQuestions(): TypedQuestion[] {
    if (this.emojis.length < 3) throw new Error('Film karesi yok (npm run frames) ve content/emoji-films.json en az 3 kayıt içermeli');
    console.info('[oyun] Film Karesi: kareler inmemiş (npm run frames), emoji soruları kullanılıyor');
    return asked.sort(this.rng.shuffle([...this.emojis]), (e) => e.emoji).slice(0, COUNT).map((e) => {
      asked.mark(e.emoji);
      const film = this.films.find((f) => f.tr === e.answer)!;
      return {
        prompt: e.emoji,
        style: 'huge' as const,
        sub: e.hint ? `${e.hint}` : 'Bu emojiler hangi film ya da dizi?',
        answer: e.answer,
        accept: [...filmAliases(film), ...(e.series ? seriesNames(this.films, film) : []), ...(e.accept ?? [])],
        shown: filmLabel(film),
        suggestions: this.emojiNames,
      };
    });
  }

  protected wrongGuess(): string {
    return suggestionName(this.rng.pick(this.names));
  }

  dispose(): void {
    this.preloaded = [];
    super.dispose();
  }
}
