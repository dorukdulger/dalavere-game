import type { ControlLayout, PlayerInput } from '../../../shared/protocol';
import type { GameContext } from '../types';
import { PartyGame, esc, type PartyStep } from '../_party/base';
import { loadContent } from '../_party/content';
import { answerNames, buildAnswerIndex, groupAnswers, pointsFor, type AnswerGroup } from './match';

export const META = {
  id: 'rare-answer',
  title: 'Nadir Cevap',
  rule: 'Kimsenin aklına gelmeyecek ama doğru bir cevabı listeden seç.',
  icon: '💎',
  tags: ['Kısa', 'Yazı'],
};

/** answers: geçerli cevap listesi, "Asıl ad|eş anlamlı|..." (telefonda öneri olarak çıkar) */
interface Prompt { prompt: string; emoji?: string; examples?: string[]; answers?: string[] }
/** Kullanıcı isteği (Aralık 17): 7-8 tur */
const ROUNDS = 7;
const WRITE = 22;
const REVEAL = 10;

export class RareAnswer extends PartyGame {
  id = META.id;
  title = META.title;
  rule = META.rule;
  controlsLegend = ['🔎 Yazmaya başla, listeden seç', '💎 Yalnız sen seçtiysen +3', '👯 İki kişi +1 · kalabalık 0'];
  layout: ControlLayout = this.writeLayout(-1, []);
  private prompts: Prompt[] = [];
  private all: Prompt[] = [];
  private round = -1;
  private writing = false;
  private answers = new Map<string, string>();
  private groups: AnswerGroup[] = [];
  private invalid = new Set<string>();
  private bots = new Map<string, number>();
  private writeStart = 0;
  private index = new Map<string, string>();

  private writeLayout(round: number, suggestions: string[]): ControlLayout {
    return {
      key: `rare-${round}`,
      text: { placeholder: suggestions.length ? 'Yaz ve listeden seç…' : 'Cevabını yaz…', maxLength: 40, suggestions },
      buttons: [{ id: 'submit', label: '📨 GÖNDER', side: 'right', color: '#ff3fa4' }],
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
          this.setMain(`<div class="rprompt"><span>${esc(p.emoji ?? '💎')}</span>${esc(p.prompt)}</div><div class="psub">Yalnız sen yazarsan +3 · iki kişi +1 · kalabalık 0</div>`);
          this.renderChips(() => undefined);
          this.controlsAll(this.writeLayout(i, answerNames(p.answers ?? [])), p.prompt);
          this.ctx.sfx.beep();
        },
        done: () => this.answers.size >= this.players.length,
      });
      steps.push({ duration: REVEAL, enter: () => this.reveal(p), exit: () => this.settle() });
    });
    return steps;
  }

  protected onPress(pid: string, button: string, input: PlayerInput) {
    if (button !== 'submit' || !this.writing || this.answers.has(pid)) return;
    const text = (input.text ?? '').trim();
    if (!text) return;
    this.answers.set(pid, text);
    this.lock(pid, `Gönderildi ✅\n"${text}"`);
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
    this.setLabel('Sonuç · geçersiz cevaba tıklayarak iptal edebilirsin');
    this.renderReveal(p);
    for (const pl of this.players) {
      const g = this.groups.find((x) => x.players.includes(pl.id));
      this.lock(pl.id, g ? `"${g.display}"\n${g.players.length === 1 ? '💎 Bir tek sen! +3' : g.players.length === 2 ? '👯 Bir kişi daha yazdı +1' : `🫠 ${g.players.length} kişi yazdı, 0`}` : 'Cevap yok 😶');
    }
    this.ctx.sfx.pickup();
    // Köşe klibi: süre doldu, hiçbir şey yazmamış (bağlı) oyuncu
    const silent = this.players.find((pl) => !this.answers.has(pl.id) && this.ctx.isConnected(pl.id));
    if (silent) this.memeOnce('cevapsiz', silent.id);
  }

  private renderReveal(p: Prompt) {
    const card = (g: AnswerGroup) => {
      const pts = this.invalid.has(g.key) ? 0 : pointsFor(g.players.length);
      const cls = (this.invalid.has(g.key) ? 'bad' : g.players.length === 1 ? 'gem' : g.players.length === 2 ? 'pair' : 'crowd') + (g.listed ? '' : ' unlisted');
      const who = g.players.map((pid) => `<i style="background:${this.color(pid)}">${esc(this.name(pid))}</i>`).join('');
      return `<button class="rcard ${cls}" data-key="${esc(g.key)}"><b>${esc(g.display)}</b><em>${this.invalid.has(g.key) ? '❌ geçersiz' : `+${pts}`}</em>${g.listed ? '' : '<small>✍️ listede yok · kontrol et</small>'}<span>${who}</span></button>`;
    };
    this.setMain(`<div class="rprompt small"><span>${esc(p.emoji ?? '💎')}</span>${esc(p.prompt)}</div><div class="rcards">${this.groups.map(card).join('') || '<div class="psub">Kimse yazmadı 😶</div>'}</div>`);
    this.main.querySelectorAll<HTMLButtonElement>('.rcard').forEach((el) => {
      el.onclick = () => {
        const k = el.dataset.key!;
        if (this.invalid.has(k)) this.invalid.delete(k);
        else this.invalid.add(k);
        this.renderReveal(p);
      };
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
    const pool = p?.answers?.length ? p.answers.slice(0, 14).map((a) => a.split('|')[0]!) : (p?.examples ?? ['bilmem']);
    return this.botPress(pid, 'submit', { text: this.rng.pick(pool) });
  }
}
