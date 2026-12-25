import type { ControlLayout, PlayerInput } from '../../../shared/protocol';
import { History } from '../../history';
import type { GameContext } from '../types';
import { PartyGame, esc, type PartyStep } from '../_party/base';
import { loadContent } from '../_party/content';

export const META = {
  id: 'year-wrapped',
  title: "Kimin 2026'sı?",
  rule: 'Herkes kendini ele verir; ekrandaki cevabın kime ait olduğunu bil.',
  icon: '🎁',
  tags: ['Wrapped', 'Sosyal'],
};

/** Sorular "aha bu kesin o" dedirtmeli (kullanıcı, Aralık 23): sayı ve herkesin aynı şeyi yazacağı soru yok */
interface Prompt { prompt: string; card: string; examples?: string[] }
interface Card { owner: string; prompt: Prompt; answer: string }

const PER_PLAYER = 3;
/** Önceki oyunlarda ve gecelerde sorulanlar: en az çıkan önce gelir, oyunculara da farklı sorular düşer */
const asked = new History('yp_kimin2026');
const WRITE = 80;
const GUESS = 13;
const REVEAL = 5;
const MAX_CARDS = 8;
const GUESS_POINTS = 2;
/** Kartın sahibi: yanılan her kişi için +1 (en fazla 3) */
const FOOL_POINTS = 1;
const FOOL_MAX = 3;

export class YearWrapped extends PartyGame {
  id = META.id;
  title = META.title;
  rule = META.rule;
  controlsLegend = ['Üç soruya *yalnız sana ait* cevaplar yaz', 'Çıkan kart kimin? *Tahmin et*', 'Kendi kartında *belli etme*: yanılan her kişi sana puan'];
  layout: ControlLayout = { key: 'yw-practice', text: { placeholder: 'Kısa cevap…', maxLength: 30 }, buttons: [{ id: 'submit', label: 'GÖNDER', side: 'right', color: '#ff6fb5' }] };
  private all: Prompt[] = [];
  private assigned = new Map<string, Prompt[]>();
  private written = new Map<string, string[]>();
  private writing = false;
  private cards: Card[] = [];
  private current = -1;
  private guesses = new Map<string, string>();
  private bots = new Map<string, number>();
  private stepStart = 0;

  isAvailable(ctx: Pick<GameContext, 'players'>) {
    return ctx.players.length >= 2;
  }

  async init(ctx: GameContext) {
    this.all = await loadContent<Prompt[]>('year-prompts');
    if (this.all.length < PER_PLAYER) throw new Error('content/year-prompts.json boş');
    await super.init(ctx);
  }

  protected maxScore() {
    return Math.max(1, MAX_CARDS * GUESS_POINTS);
  }

  protected buildSteps(): PartyStep[] {
    const steps: PartyStep[] = [];
    steps.push({ duration: WRITE, timer: true, enter: () => this.startWriting(), done: () => this.allWritten(), exit: () => this.buildCards() });
    for (let i = 0; i < MAX_CARDS; i++) {
      steps.push({
        duration: GUESS,
        timer: true,
        enter: () => this.showCard(i),
        done: () => !this.cards[i] || this.guesses.size >= this.players.length - 1,
      });
      steps.push({ duration: REVEAL, enter: () => this.revealCard(i), done: () => !this.cards[i] });
    }
    return steps;
  }

  // ------------------------------------------------------------ yazma
  private startWriting() {
    this.writing = true;
    this.stepStart = performance.now();
    this.setLabel('2026 · kendini ele ver');
    this.setMain(`<div class="wrapped w1"><div class="wk">2026</div><div class="wbig">Kendini ele ver.</div><div class="wsub">Telefonundaki ${PER_PLAYER} soruya <b class="vurgu">yalnız senin yazacağın</b> cevaplar ver.<br>Sonra herkes soracak: bu kim?</div></div>`);
    for (const p of this.players) {
      const mine = asked.sort(this.rng.shuffle([...this.all]), (x) => x.prompt).slice(0, PER_PLAYER);
      for (const x of mine) asked.mark(x.prompt);
      this.assigned.set(p.id, mine);
      this.written.set(p.id, []);
      this.askNext(p.id);
    }
    this.chipsWriting();
  }

  private askNext(pid: string) {
    const done = this.written.get(pid)!.length;
    const prompts = this.assigned.get(pid)!;
    if (done >= prompts.length) {
      this.lock(pid, 'Tamam!\nKartlar birazdan ekranda');
      return;
    }
    const p = prompts[done]!;
    this.ctx.setControls(pid, {
      key: `yw-${pid}-${done}`,
      text: { placeholder: 'Kısa cevap…', maxLength: 36 },
      buttons: [{ id: 'submit', label: 'GÖNDER', side: 'right', color: '#ff6fb5' }],
    }, `${p.prompt} (${done + 1}/${prompts.length})`);
  }

  private allWritten() {
    return this.players.every((p) => (this.written.get(p.id)?.length ?? 0) >= PER_PLAYER);
  }

  private chipsWriting() {
    this.renderChips((pid) => `${this.written.get(pid)?.length ?? 0}/${PER_PLAYER}`);
  }

  private buildCards() {
    this.writing = false;
    // Önce herkesten birer kart, sonra kalanlar: herkes en az bir kez sahne alsın
    const byPlayer = this.players.map((p) =>
      this.rng.shuffle((this.written.get(p.id) ?? []).map((answer, k) => ({ owner: p.id, prompt: this.assigned.get(p.id)![k]!, answer }))).filter((c) => c.answer.trim()),
    );
    const first = this.rng.shuffle(byPlayer.map((l) => l.shift()).filter((c): c is Card => !!c));
    const rest = this.rng.shuffle(byPlayer.flat());
    this.cards = [...first, ...rest].slice(0, MAX_CARDS);
  }

  // ------------------------------------------------------------ kartlar
  private showCard(i: number) {
    const card = this.cards[i];
    this.current = i;
    this.guesses.clear();
    this.bots.clear();
    this.stepStart = performance.now();
    if (!card) return;
    this.setLabel(`Kart ${i + 1} / ${this.cards.length} · kimin yılı?`);
    this.setMain(`<div class="wrapped w${(i % 4) + 2}">
      <div class="wk">Biri ${esc(card.prompt.card)}</div>
      <div class="wbig">${esc(card.answer)}</div>
      <div class="wsub">Sence kim?</div></div>`);
    this.renderChips((pid) => (this.guesses.has(pid) ? '✓' : undefined));
    for (const p of this.players) {
      if (p.id === card.owner) {
        this.lock(p.id, 'Bu senin kartın\nKimseye belli etme!');
        continue;
      }
      this.ctx.setControls(p.id, {
        key: `yw-card-${i}`,
        grid: true,
        // Seçenekler: kendin hariç HERKES (kartın sahibi de dahil)
        buttons: this.players.filter((o) => o.id !== p.id).map((o) => ({ id: `p:${o.id}`, label: o.name, side: 'left' as const, color: this.color(o.id) })),
      }, `"${card.answer}" kimin?`);
    }
    this.ctx.sfx.beep();
  }

  private revealCard(i: number) {
    const card = this.cards[i];
    if (!card) return;
    const right = [...this.guesses.entries()].filter(([, g]) => g === card.owner).map(([pid]) => pid);
    const wrong = this.guesses.size - right.length;
    for (const pid of right) this.addScore(pid, GUESS_POINTS);
    const fooled = Math.min(FOOL_MAX, wrong * FOOL_POINTS);
    this.addScore(card.owner, fooled);
    this.setMain(`<div class="wrapped w${(i % 4) + 2} reveal">
      <div class="wk">${esc(card.answer)}</div>
      <div class="wbig">${esc(this.name(card.owner))}</div>
      <div class="wsub">${right.length ? `Bilenler: ${right.map((p) => esc(this.name(p))).join(', ')} (+${GUESS_POINTS})` : 'Kimse bilemedi'}${fooled ? `<br>${esc(this.name(card.owner))} ${wrong} kişiyi yanılttı (+${fooled})` : ''}</div></div>`);
    this.renderChips((pid) => (pid === card.owner ? (fooled ? `+${fooled}` : '—') : right.includes(pid) ? `+${GUESS_POINTS}` : this.guesses.has(pid) ? '✗' : '—'));
    for (const p of this.players) {
      if (p.id === card.owner) this.lock(p.id, fooled ? `${wrong} kişiyi yanılttın! +${fooled}` : 'Herkes bildi');
      else this.lock(p.id, right.includes(p.id) ? `Bildin! +${GUESS_POINTS}\n${this.name(card.owner)}` : `Bilemedin\nCevap: ${this.name(card.owner)}`);
    }
    if (this.guesses.size > 1 && !right.length) this.memeOnce('mukemmel', card.owner, `${this.name(card.owner)} herkesi kandırdı`);
    else if (this.guesses.size > 1 && !wrong) this.memeOnce('berbat', card.owner, `${this.name(card.owner)} hemen belli oldu`);
    this.ctx.sfx.pickup();
  }

  // ------------------------------------------------------------ girdi
  protected onPress(pid: string, button: string, input: PlayerInput) {
    if (this.writing && button === 'submit') {
      const list = this.written.get(pid);
      const text = (input.text ?? '').trim();
      if (!list || !text || list.length >= PER_PLAYER) return;
      list.push(text);
      this.ctx.sfx.tick();
      this.askNext(pid);
      this.chipsWriting();
      return;
    }
    const card = this.cards[this.current];
    if (!card || this.writing || pid === card.owner || this.guesses.has(pid) || !button.startsWith('p:')) return;
    this.guesses.set(pid, button.slice(2));
    this.lock(pid, `Tahminin: ${this.name(button.slice(2))}`);
    this.renderChips((p) => (this.guesses.has(p) ? '✓' : undefined));
    this.ctx.sfx.tick();
  }

  protected bot(pid: string): PlayerInput | null {
    const elapsed = (performance.now() - this.stepStart) / 1000;
    let at = this.bots.get(pid);
    if (at === undefined) {
      at = this.rng.range(1.5, 7);
      this.bots.set(pid, at);
    }
    if (elapsed < at) return null;
    if (this.writing) {
      const list = this.written.get(pid);
      if (!list || list.length >= PER_PLAYER) return null;
      const p = this.assigned.get(pid)![list.length]!;
      this.bots.set(pid, elapsed + this.rng.range(1.5, 5));
      return this.botPress(pid, 'submit', { text: this.rng.pick(p.examples ?? ['bilmem']) });
    }
    const card = this.cards[this.current];
    if (!card || pid === card.owner || this.guesses.has(pid)) return null;
    const options = this.players.filter((o) => o.id !== pid);
    const guess = this.rng.next() < 0.35 ? card.owner : this.rng.pick(options).id;
    return this.botPress(pid, `p:${guess}`);
  }
}
