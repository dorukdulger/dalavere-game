import type { GameContext } from '../types';
import { loadContent } from '../_party/content';
import { TypedQuizGame, type TypedQuestion } from '../_party/typed-quiz';
import { filmAliases, filmLabel, filmSuggestions, seriesNames, type Film } from '../_party/films';

export const META = {
  id: 'emoji-film',
  title: 'Emoji Film',
  rule: 'Emojilerdeki filmi, diziyi ya da seriyi yaz (Türkçe ya da İngilizce).',
  icon: '🎬',
  tags: ['Kısa', 'Yazı'],
};

/** answer, content/films.json listesinde OLMALI (telefonda oradan seçilir). */
/** series: true → cevap serinin geneli; serinin her filmi doğru sayılır */
interface Entry { emoji: string; answer: string; accept?: string[]; hint?: string; series?: boolean }
const COUNT = 8;

export class EmojiFilm extends TypedQuizGame {
  id = META.id;
  title = META.title;
  rule = META.rule;
  controlsLegend = ['Ekranda emojiler', '✍️ Yaz, listeden seç', 'Türkçe ya da İngilizce ad olur'];
  protected questionTime = 25;
  protected revealTime = 4;
  private entries: Entry[] = [];
  private films: Film[] = [];
  private names: string[] = [];

  async init(ctx: GameContext) {
    const [entries, films] = await Promise.all([loadContent<Entry[]>('emoji-films'), loadContent<Film[]>('films')]);
    this.films = films.filter((f) => f.tr);
    const known = new Set(this.films.map((f) => f.tr));
    for (const e of entries) if (!known.has(e.answer)) this.films.push({ tr: e.answer });
    this.entries = entries.filter((e) => e.emoji && e.answer);
    this.names = filmSuggestions(this.films);
    if (this.entries.length < 3) throw new Error('content/emoji-films.json en az 3 kayıt içermeli');
    await super.init(ctx);
  }

  protected makeQuestions(): TypedQuestion[] {
    return this.rng.shuffle([...this.entries]).slice(0, COUNT).map((e) => {
      const film = this.films.find((f) => f.tr === e.answer)!;
      return {
        prompt: e.emoji,
        style: 'huge' as const,
        sub: e.hint ? `💡 ${e.hint}` : undefined,
        answer: e.answer,
        accept: [...filmAliases(film), ...(e.series ? seriesNames(this.films, film) : []), ...(e.accept ?? [])],
        shown: filmLabel(film),
        suggestions: this.names,
      };
    });
  }

  protected wrongGuess(q: TypedQuestion): string {
    // Aynı serinin başka filmi ya da rastgele bir film
    return this.rng.pick(this.names);
  }
}
