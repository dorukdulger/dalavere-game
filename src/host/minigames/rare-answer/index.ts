import type { ControlLayout, PlayerInput } from '../../../shared/protocol';
import type { GameContext } from '../types';
import { PartyGame, esc, type PartyStep } from '../_party/base';
import { loadContent } from '../_party/content';
import { answerNames, buildAnswerIndex, groupAnswers, pointsFor, startsWithLetter, type AnswerGroup } from './match';

export const META = {
  id: 'rare-answer',
  title: 'Nadir Cevap',
  rule: 'Kimsenin aklına gelmeyecek ama doğru bir cevabı listeden seç.',
  icon: '💎',
  tags: ['Kısa', 'Yazı'],
};

/**
 * answers: geçerli cevap listesi, "Asıl ad|eş anlamlı|..." (telefonda öneri olarak çıkar)
 * starts: harfli soru ("M ile başlayan bir ülke"): bu harfle başlamayan cevap geçersizdir
 */
interface Prompt { prompt: string; emoji?: string; starts?: string; answers?: string[] }
/** Kullanıcı isteği (Aralık 17): 7-8 tur */
const ROUNDS = 7;
const WRITE = 22;
const REVEAL = 10;
/** Yöneticinin telefonunda en çok bu kadar "listede yok" cevabı sorulur */
const MAX_JUDGE = 4;

export class RareAnswer extends PartyGame {
  id = META.id;
  title = META.title;
  rule = META.rule;
  controlsLegend = ['Yazmaya başla, listeden seç', 'Yalnız sen seçtiysen +3', 'İki kişi +1 · kalabalık 0'];
  layout: ControlLayout = this.writeLayout(-1, []);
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

  /** Sorular dar: öneri hemen çıkarsa listeyi ele verir. Harfli soruda verilen harf zaten bedava, bir harf fazla iste. */
  private writeLayout(round: number, suggestions: string[], letter?: string): ControlLayout {
    return {
      key: `rare-${round}`,
      text: { placeholder: suggestions.length ? 'Yaz ve listeden seç…' : 'Cevabını yaz…', maxLength: 40, suggestions, suggestFrom: letter ? 3 : 2 },
      buttons: [{ id: 'submit', label: 'GÖNDER', side: 'right', color: '#ff6fb5' }],
    };
  }

  async init(ctx: GameContext) {
    this.all = (await loadContent<Prompt[]>('rare-prompts')).filter((p) => p.prompt);
    if (!this.all.length) throw new Error('content/rare-prompts.json boş');
    await super.init(ctx);
  }

  protected maxScore() {
    return ROUNDS * 3;
  }

  protected buildSteps(): PartyStep[] {
    this.prompts = this.rng.shuffle([...this.all]).slice(0, ROUNDS);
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
          this.index = buildAnswerIndex(p.answers ?? []);
          this.setLabel(`Soru ${i + 1} / ${ROUNDS} · herkesin yazmayacağı bir şey yaz!`);
          this.setMain(`<div class="rprompt"><span>${esc(p.emoji ?? '')}</span>${esc(p.prompt)}</div><div class="psub">Yalnız sen yazarsan +3 · iki kişi +1 · kalabalık 0</div>`);
          this.renderChips(() => undefined);
          this.controlsAll(this.writeLayout(i, answerNames(p.answers ?? []), p.starts), p.prompt);
          this.ctx.sfx.beep();
        },
        done: () => this.answers.size >= this.players.length,
      });
      steps.push({ duration: REVEAL, enter: () => this.reveal(p), exit: () => this.settle() });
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
    this.groups = groupAnswers(this.answers, this.index);
    for (const g of this.groups) if (!g.listed && p.starts && !startsWithLetter(g.display, p.starts)) this.invalid.add(g.key);
    this.unlisted = this.groups.filter((g) => !g.listed && !this.invalid.has(g.key)).slice(0, MAX_JUDGE);
    this.setLabel(this.unlisted.length ? 'Sonuç · listede olmayan cevaba yönetici karar verir' : 'Sonuç');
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
    if (this.invalid.has(g.key)) return `"${g.display}"\nGeçersiz, 0`;
    const n = g.players.length;
    return `"${g.display}"\n${n === 1 ? 'Bir tek sen! +3' : n === 2 ? 'Bir kişi daha yazdı +1' : `${n} kişi yazdı, 0`}`;
  }

  /** Telefondaki sonuç. Yöneticide ayrıca listede olmayan cevaplar için düğmeler: kimse bilgisayara gitmesin */
  private tellResult(pid: string) {
    if (!this.unlisted.length || !this.ctx.isAdmin?.(pid)) return this.lock(pid, this.resultText(pid));
    const [answer, result] = this.resultText(pid).split('\n');
    this.ctx.setControls(pid, {
      grid: true,
      summary: { big: result ?? answer, rows: result ? [{ label: 'Cevabın', text: answer }] : [], foot: 'Listede olmayan cevaplar: geçersizse dokun' },
      buttons: this.unlisted.map((g, i) => {
        const bad = this.invalid.has(g.key);
        return { id: `judge-${i}`, label: `${g.display}\n${bad ? 'geçersiz' : 'geçerli'}`, side: 'right' as const, color: bad ? '#ff8b8b' : '#8ff0c4' };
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
      const pts = this.invalid.has(g.key) ? 0 : pointsFor(g.players.length);
      const cls = (this.invalid.has(g.key) ? 'bad' : g.players.length === 1 ? 'gem' : g.players.length === 2 ? 'pair' : 'crowd') + (g.listed ? '' : ' unlisted');
      const who = g.players.map((pid) => `<i>${this.av(pid)} ${esc(this.name(pid))}</i>`).join('');
      return `<button class="rcard ${cls}" data-key="${esc(g.key)}"><b>${esc(g.display)}</b><em>${this.invalid.has(g.key) ? 'geçersiz' : `+${pts}`}</em>${g.listed || this.invalid.has(g.key) ? '' : '<small>listede yok</small>'}<span>${who}</span></button>`;
    };
    this.setMain(`<div class="rprompt small"><span>${esc(p.emoji ?? '')}</span>${esc(p.prompt)}</div><div class="rcards">${this.groups.map(card).join('') || '<div class="psub">Kimse yazmadı</div>'}</div>`);
    this.main.querySelectorAll<HTMLButtonElement>('.rcard').forEach((el) => {
      el.onclick = () => this.toggle(el.dataset.key!);
    });
    this.renderChips((pid) => {
      const g = this.groups.find((x) => x.players.includes(pid));
      if (!g) return '—';
      return `+${this.invalid.has(g.key) ? 0 : pointsFor(g.players.length)}`;
    });
  }

  private settle() {
    for (const g of this.groups) {
      if (this.invalid.has(g.key)) continue;
      for (const pid of g.players) this.addScore(pid, pointsFor(g.players.length));
    }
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
    const p = this.prompts[this.round];
    const pool = p?.answers?.length ? p.answers.slice(0, 14).map((a) => a.split('|')[0]!) : ['bilmem'];
    return this.botPress(pid, 'submit', { text: this.rng.pick(pool) });
  }
}
