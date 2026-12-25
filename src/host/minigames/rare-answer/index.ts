import type { ControlLayout, PlayerInput } from '../../../shared/protocol';
import { History } from '../../history';
import type { GameContext } from '../types';
import { PartyGame, esc, type PartyStep } from '../_party/base';
import { loadContent } from '../_party/content';
import { buildAnswerIndex, groupAnswers, knownNames, MAX_POINTS, normalizeAnswer, rankOf, shareOf, startsWithLetter, UNLISTED_POINTS, worthOf, type AnswerGroup } from './match';

export const META = {
  id: 'rare-answer',
  title: 'Nadir Cevap',
  rule: 'Doğru ama en az bilinen cevabı bul: nadir cevap çok puan.',
  icon: '💎',
  tags: ['Kısa', 'Yazı'],
};

/**
 * answers: geçerli cevap listesi, "Asıl ad|eş anlamlı|...". Telefonda çıkmaz: yazılana en yakınını oyun bulur (match.ts). Ölçülen bilinirliğe göre
 * çoktan aza sıralıdır: puan sıradaki yerden gelir
 * source: bilinirlik nereden ölçüldü (yazılmazsa Türkçe Vikipedi okunması)
 *   elle: ölçülemedi, sırayı biz verdik (Aralık 25, kullanıcı onayıyla)
 * off: sorulmaz; adları yine tanınır ki başka sorunun yazım hatası sanılmasın ("Malatya" ≠ "Malezya")
 * starts: harfli soru ("M ile başlayan bir ülke"): bu harfle başlamayan cevap geçersizdir
 */
interface Prompt { prompt: string; off?: boolean; emoji?: string; starts?: string; answers: string[]; source?: keyof typeof SOURCES }
const SOURCES = { wiki: 'Vikipedi’de okunma', deezer: 'Deezer’da dinlenme', appstore: 'App Store’da oy sayısı', youtube: 'YouTube’da izlenme', 'youtube-wiki': 'YouTube ve Vikipedi', 'imdb-wiki': 'IMDb ve Vikipedi', elle: 'bizim sıralamamız' };
/** Kullanıcı isteği (Aralık 17): 7-8 tur */
const ROUNDS = 7;
/** Önceki oyunlarda ve gecelerde sorulanlar: en az çıkan önce gelir */
const asked = new History('yp_nadir');
const WRITE = 22;
const REVEAL = 10;
/** Listede olmayan cevap varsa yöneticiye karar için ek süre */
const JUDGE = 5;
/** Yöneticinin telefonunda en çok bu kadar "listede yok" cevabı sorulur */
const MAX_JUDGE = 8;
/** Sonuçta gösterilen, kimsenin yazmadığı nadir cevap sayısı */
const MISSED = 3;
const SCORING = `En bilinen +1 … en az bilinen +${MAX_POINTS} · aynısını yazanlar bölüşür`;

export class RareAnswer extends PartyGame {
  id = META.id;
  title = META.title;
  rule = META.rule;
  controlsLegend = ['Cevabı *kendin yaz*, yazım hatası sorun değil', `Herkesin bildiği +1, *en az bilinen +${MAX_POINTS}*`, 'Aynı cevabı yazanlar puanı *bölüşür*'];
  layout: ControlLayout = this.writeLayout(-1);
  private prompts: Prompt[] = [];
  private all: Prompt[] = [];
  private round = -1;
  private writing = false;
  private answers = new Map<string, string>();
  private groups: AnswerGroup[] = [];
  private invalid = new Set<string>();
  /** Yöneticinin karar vereceği, listede olmayan cevaplar */
  private unlisted: AnswerGroup[] = [];
  private bots = new Map<string, number>();
  private writeStart = 0;
  private index = new Map<string, string>();
  private known = new Set<string>();
  private missed: string[] = [];

  /** Öneri listesi yok (Aralık 24, kullanıcı: "2-3 harf yazıp bilmediğim cevabı seçebiliyorum") */
  private writeLayout(round: number): ControlLayout {
    return {
      key: `rare-${round}`,
      text: { placeholder: 'Cevabını yaz…', maxLength: 40 },
      buttons: [{ id: 'submit', label: 'GÖNDER', side: 'right', color: '#ff6fb5' }],
    };
  }

  async init(ctx: GameContext) {
    const list = (await loadContent<Prompt[]>('rare-prompts')).filter((p) => p.prompt && p.answers?.length);
    this.all = list.filter((p) => !p.off);
    if (!this.all.length) throw new Error('content/rare-prompts.json boş');
    this.known = knownNames(list.map((p) => p.answers));
    await super.init(ctx);
  }

  protected maxScore() {
    return ROUNDS * MAX_POINTS;
  }

  protected buildSteps(): PartyStep[] {
    this.prompts = asked.sort(this.rng.shuffle([...this.all]), (p) => p.prompt).slice(0, ROUNDS);
    for (const p of this.prompts) asked.mark(p.prompt);
    const steps: PartyStep[] = [];
    this.prompts.forEach((p, i) => {
      steps.push({
        duration: WRITE,
        timer: true,
        enter: () => {
          this.round = i;
          this.writing = true;
          this.writeStart = performance.now();
          this.answers.clear();
          this.invalid.clear();
          this.bots.clear();
          this.index = buildAnswerIndex(p.answers);
          this.setLabel(`Soru ${i + 1} / ${ROUNDS} · en az bilineni yaz!`);
          this.setMain(`<div class="rprompt"><span>${esc(p.emoji ?? '')}</span>${esc(p.prompt)}</div><div class="psub">${SCORING}</div>`);
          this.renderChips(() => undefined);
          this.controlsAll(this.writeLayout(i), p.prompt);
          this.ctx.sfx.beep();
        },
        done: () => this.answers.size >= this.players.length,
      });
      const show: PartyStep = {
        duration: REVEAL,
        enter: () => {
          this.reveal(p);
          show.duration = REVEAL + (this.unlisted.length ? JUDGE : 0);
        },
        exit: () => this.settle(),
      };
      steps.push(show);
    });
    return steps;
  }

  protected onPress(pid: string, button: string, input: PlayerInput) {
    if (button.startsWith('judge-')) return this.judge(pid, Number(button.slice(6)));
    if (button !== 'submit' || !this.writing || this.answers.has(pid)) return;
    const text = (input.text ?? '').trim();
    if (!text) return;
    this.answers.set(pid, text);
    this.lock(pid, `Gönderildi\n"${text}"`);
    this.renderChips((p) => (this.answers.has(p) ? '✓' : undefined));
    this.ctx.sfx.tick();
  }

  private reveal(p: Prompt) {
    this.writing = false;
    // Süre dolunca yazılmış ama gönderilmemiş cevaplar da sayılır
    for (const pl of this.players) {
      if (this.answers.has(pl.id)) continue;
      const t = this.latest.get(pl.id)?.text?.trim();
      if (t) this.answers.set(pl.id, t);
    }
    this.groups = groupAnswers(this.answers, this.index, { starts: p.starts, known: this.known });
    // Listede yoksa yönetici sayana kadar 0: rastgele yazan puan almasın
    for (const g of this.groups) if (!g.listed) this.invalid.add(g.key);
    this.unlisted = this.groups.filter((g) => !g.listed && (!p.starts || startsWithLetter(g.display, p.starts))).slice(0, MAX_JUDGE);
    this.missed = this.pickMissed(p);
    this.setLabel(this.unlisted.length ? 'Sonuç · listede olmayan cevaba yönetici karar verir' : `Sonuç · bilinirlik: ${SOURCES[p.source ?? 'wiki']}`);
    this.renderReveal(p);
    for (const pl of this.players) this.tellResult(pl.id);
    this.ctx.sfx.pickup();
    // Köşe klibi: süre doldu, hiçbir şey yazmamış (bağlı) oyuncu
    const silent = this.players.find((pl) => !this.answers.has(pl.id) && this.ctx.isConnected(pl.id));
    if (silent) this.memeOnce('cevapsiz', silent.id);
  }

  private resultText(pid: string): string {
    const g = this.groups.find((x) => x.players.includes(pid));
    if (!g) return 'Cevap yok';
    // Yazım farkı varsa ne yazdığı da görünsün
    const typed = this.answers.get(pid) ?? '';
    const answer = normalizeAnswer(typed) === normalizeAnswer(g.display) ? `"${g.display}"` : `"${g.display}" (${typed})`;
    if (this.invalid.has(g.key)) return `${answer}\n${g.listed ? 'Geçersiz' : 'Listede yok'}: 0`;
    const n = g.players.length;
    const why = g.listed ? `Bilinirlikte ${this.rank(g)}. / ${this.prompts[this.round]!.answers.length}` : 'Listede yok';
    return `${answer}\n${why}${n > 1 ? `, ${n} kişi bölüştü` : ''}: +${this.points(g)}`;
  }

  /** 1: en bilinen; listede yoksa 0 */
  private rank(g: AnswerGroup) {
    return g.listed ? rankOf(g.display, this.prompts[this.round]!.answers) : 0;
  }

  /** Cevabın bölüşülmeden önceki değeri */
  private worth(g: AnswerGroup) {
    return worthOf(this.rank(g), this.prompts[this.round]!.answers.length);
  }

  private points(g: AnswerGroup) {
    return this.invalid.has(g.key) ? 0 : shareOf(this.worth(g), g.players.length);
  }

  /** Kimsenin yazmadığı, en az bilinen dilimden birkaç cevap */
  private pickMissed(p: Prompt): string[] {
    const said = new Set(this.groups.map((g) => g.display));
    return this.rng.shuffle(p.answers.slice(-Math.ceil(p.answers.length / MAX_POINTS)).map((a) => a.split('|')[0]!).filter((a) => !said.has(a))).slice(0, MISSED);
  }

  /** Telefondaki sonuç. Yöneticide ayrıca listede olmayan cevaplar için düğmeler: kimse bilgisayara gitmesin */
  private tellResult(pid: string) {
    if (!this.unlisted.length || !this.ctx.isAdmin?.(pid)) return this.lock(pid, this.resultText(pid));
    const [answer, result] = this.resultText(pid).split('\n');
    this.ctx.setControls(pid, {
      grid: true,
      summary: { big: result ?? answer, rows: result ? [{ label: 'Cevabın', text: answer }] : [], foot: 'Listede olmayan cevaplar: doğruysa dokun' },
      buttons: this.unlisted.map((g, i) => {
        const bad = this.invalid.has(g.key);
        return { id: `judge-${i}`, label: `${g.display}\n${bad ? 'sayılmadı' : `sayıldı, +${this.points(g)}`}`, side: 'right' as const, color: bad ? '#ff8b8b' : '#8ff0c4' };
      }),
    });
  }

  private judge(pid: string, i: number) {
    const g = this.unlisted[i];
    if (this.writing || !g || !this.ctx.isAdmin?.(pid)) return;
    this.toggle(g.key);
  }

  private toggle(key: string) {
    if (!this.invalid.delete(key)) this.invalid.add(key);
    this.renderReveal(this.prompts[this.round]!);
    const g = this.groups.find((x) => x.key === key);
    for (const pl of this.players) if (g?.players.includes(pl.id) || this.ctx.isAdmin?.(pl.id)) this.tellResult(pl.id);
    this.ctx.sfx.tick();
  }

  private renderReveal(p: Prompt) {
    const card = (g: AnswerGroup) => {
      const bad = this.invalid.has(g.key);
      const cls = (bad ? 'bad' : this.worth(g) >= 4 ? 'gem' : this.worth(g) >= UNLISTED_POINTS ? 'pair' : 'crowd') + (g.listed ? '' : ' unlisted');
      const who = g.players.map((pid) => `<i>${this.av(pid)} ${esc(this.name(pid))}</i>`).join('');
      return `<button class="rcard ${cls}" data-key="${esc(g.key)}"><b>${esc(g.display)}</b><em>${bad ? (g.listed ? 'geçersiz' : 'listede yok · 0') : `${g.listed ? `${this.rank(g)}. / ${p.answers.length}` : 'listede yok'} · +${this.points(g)}`}</em><span>${who}</span></button>`;
    };
    this.setMain(`<div class="rprompt small"><span>${esc(p.emoji ?? '')}</span>${esc(p.prompt)}</div><div class="rcards">${[...this.groups].sort((a, b) => this.points(b) - this.points(a) || this.rank(b) - this.rank(a)).map(card).join('') || '<div class="psub">Kimse yazmadı</div>'}</div>${this.missed.length ? `<div class="psub">Kimsenin yazmadığı nadirler: ${this.missed.map(esc).join(' · ')}</div>` : ''}`);
    this.main.querySelectorAll<HTMLButtonElement>('.rcard').forEach((el) => {
      el.onclick = () => this.toggle(el.dataset.key!);
    });
    this.renderChips((pid) => {
      const g = this.groups.find((x) => x.players.includes(pid));
      if (!g) return '—';
      return `+${this.points(g)}`;
    });
  }

  private settle() {
    for (const g of this.groups) for (const pid of g.players) this.addScore(pid, this.points(g));
  }

  protected bot(pid: string): PlayerInput | null {
    if (!this.writing || this.answers.has(pid)) return null;
    let at = this.bots.get(pid);
    if (at === undefined) {
      at = this.rng.range(3, 15);
      this.bots.set(pid, at);
    }
    if ((performance.now() - this.writeStart) / 1000 < at) return null;
    // Botlar çoğunlukla listenin başındaki yaygın cevapları seçer (çakışma olsun)
    const { answers } = this.prompts[this.round]!;
    return this.botPress(pid, 'submit', { text: answers[Math.floor(this.rng.next() ** 1.8 * answers.length)]!.split('|')[0]! });
  }
}
