import type { ControlLayout, PlayerInput } from '../../../shared/protocol';
import type { GameContext } from '../types';
import { PartyGame, esc, type PartyStep } from '../_party/base';
import { loadContent } from '../_party/content';
import { capitalizeFirst, isSuffix, withSuffix } from '../../../shared/turkish';

export const META = {
  id: 'gossip',
  title: 'Dedikodu',
  rule: 'Aranızdan birileri hakkındaki cümlenin boşluğunu en komik şekilde doldur; hakem kazananı seçer.',
  icon: '🗣️',
  tags: ['Sosyal', 'Yazı'],
};

/**
 * content/gossip.json: cümlelerde {1}, {2}, {3} oyuncu adı, ____ boşluk.
 * Adın ardına hâl eki: {1:in} Ali'nin, {1:i} Ali'yi, {1:e} Ali'ye, {1:de} Ali'de, {1:den} Ali'den, {1:le} Ali'yle.
 */
interface Deck { prompts: string[] }

/** Cümledeki ad yuvaları ve boşluk */
const SLOT = /\{(\d)(?::([a-z]+))?\}|_{3,}/g;

/** Cümlede kaç farklı oyuncu adı geçiyor ({1}..{n}) */
export function castSize(prompt: string): number {
  let n = 0;
  for (const m of prompt.matchAll(SLOT)) if (m[1]) n = Math.max(n, Number(m[1]));
  return n;
}

/**
 * Cümleyi kur: adlar (ekleriyle) ve boşluk yerine cevap (yoksa çizgi).
 * html: adlar oyuncu renginde, cevap vurgulu; değilse düz metin (telefon).
 */
export function renderPrompt(
  prompt: string,
  cast: { name: string; color: string }[],
  opts: { html: boolean; answer?: string },
): string {
  const lit = (t: string) => (opts.html ? esc(t) : t);
  let out = '';
  let last = 0;
  for (const m of prompt.matchAll(SLOT)) {
    out += lit(prompt.slice(last, m.index));
    if (m[1]) {
      const p = cast[Number(m[1]) - 1] ?? { name: '?', color: '#fff' };
      let text = m[2] && isSuffix(m[2]) ? withSuffix(p.name, m[2]) : p.name;
      // Cümle başındaki ad büyük harfle (adlar "ayak yalarım" gibi küçük de yazılmış olabilir)
      if (/^\s*$|[.!?]\s+$/.test(prompt.slice(0, m.index))) text = capitalizeFirst(text);
      out += opts.html ? `<span class="gossip-who" style="color:${p.color}">${esc(text)}</span>` : text;
    } else if (opts.html) {
      out += opts.answer ? `<b class="fill">${esc(opts.answer)}</b>` : '<u class="blank"></u>';
    } else {
      out += opts.answer ?? '____';
    }
    last = m.index + m[0].length;
  }
  return out + lit(prompt.slice(last));
}

/** Cevap yazma süresi (sn) */
const PICK = 40;
/** Okuma: kartlar TV'de tek tek açılır (sn / kart) */
const READ_EACH = 2.2;
const JUDGE = 30;
const REVEAL = 7;
/** Herkes en az bir kez hakem olsun diye tur sayısı en az oyuncu sayısı kadar (ama 8-12 arası) */
const MIN_ROUNDS = 8;
const MAX_ROUNDS = 12;

/** Otopilot: gerçek oyuncu değil, sadece geliştirme sahte telefonları için örnek cevaplar */
const BOT_FILLERS = [
  'bir tabak dolusu pişmanlık', 'amcasının bıyığı', 'gizli bir Netflix hesabı', 'üç kilo baklava',
  'beklenmedik bir fatura', 'komşunun köpeği', 'bitmeyen bir toplantı', 'soğuk çay', 'trafik', 'kayıp bir çorap',
];

/**
 * Gece boyunca oynanan cümleler: oyun tekrar seçilse de aynı cümle bir daha gelmez.
 * (Sayfa yenilenirse sıfırlanır. Cümleler gerçekten yetmezse baştan karılır.)
 */
const usedPrompts = new Set<string>();

/**
 * Tur sayısı: herkes en az bir kez hakem olsun diye hedef oyuncu sayısı kadar,
 * ama en az 8 en fazla 12 (bu kadar cümle yoksa kısılır).
 */
export function roundsFor(players: number, availablePrompts: number): number {
  const n = Math.max(2, players);
  const target = Math.min(MAX_ROUNDS, Math.max(MIN_ROUNDS, n));
  return Math.max(0, Math.min(target, availablePrompts));
}

export class Gossip extends PartyGame {
  id = META.id;
  title = META.title;
  rule = META.rule;
  controlsLegend = ['✍️ Aranızdan birileri hakkındaki cümlenin boşluğunu sen doldur', '🏆 En komik cevap kazanır', '👨‍⚖️ Hakem her turda değişir, kazananı seçer'];
  layout: ControlLayout = {
    key: 'gossip-practice',
    text: { placeholder: 'Cevabını yaz…', maxLength: 60 },
    buttons: [{ id: 'submit', label: 'GÖNDER', side: 'right', color: '#ff3fa4' }],
  };
  private deck!: Deck;
  private rounds = MIN_ROUNDS;
  private prompts: string[] = [];
  private round = -1;
  /** Bu turun cümlesindeki {1}, {2}, ... oyuncuları */
  private cast: string[] = [];
  /** Oyun boyunca kim kaç cümlede geçti: adı az geçen önce seçilir */
  private mentions = new Map<string, number>();
  private judge = '';
  private judgeOffset = 0;
  private answers = new Map<string, string>();
  private order: { pid: string; answer: string }[] = [];
  private picking = false;
  private judging = false;
  private winner: string | null = null;
  private cardMemes = 0;
  private bots = new Map<string, number>();
  private stepStart = 0;

  isAvailable(ctx: Pick<GameContext, 'players'>) {
    return ctx.players.length >= 3;
  }

  async init(ctx: GameContext) {
    this.deck = await loadContent<Deck>('gossip');
    const n = ctx.players.length;
    // Oyuncu sayısından fazla ad isteyen cümleler bu oyunda çıkmaz
    const fits = this.deck.prompts.filter((p) => castSize(p) <= n);
    this.rounds = roundsFor(n, fits.length);
    if (this.rounds < 1) throw new Error('Dedikodu: yeterli cümle yok (content/gossip.json)');
    let fresh = fits.filter((p) => !usedPrompts.has(p));
    if (fresh.length < this.rounds) {
      for (const p of fits) usedPrompts.delete(p);
      fresh = [...fits];
    }
    await super.init(ctx);
    this.prompts = this.rng.shuffle(fresh).slice(0, this.rounds);
    this.mentions.clear();
    this.judgeOffset = this.rng.int(0, this.players.length - 1);
  }

  protected maxScore() {
    // Ortalama oyuncu ~tur/(n−1) kart kazanır; bunun iki katı = tam performans
    return Math.max(1, Math.ceil((2 * this.rounds) / Math.max(1, this.players.length - 1)));
  }

  protected buildSteps(): PartyStep[] {
    const steps: PartyStep[] = [];
    for (let i = 0; i < this.rounds; i++) {
      steps.push({ duration: PICK, timer: true, enter: () => this.startPick(i), done: () => this.submitters().every((pid) => this.answers.has(pid)) });
      // Okuma süresi cevap sayısına göre: enter'da ayarlanır
      const read: PartyStep = { duration: 2, enter: () => (read.duration = this.startRead()), tick: (_dt, t) => this.readTick(t) };
      steps.push(read);
      steps.push({ duration: JUDGE, timer: true, enter: () => this.startJudge(), done: () => this.winner !== null || !this.order.length });
      steps.push({ duration: REVEAL, enter: () => this.reveal() });
    }
    return steps;
  }

  private submitters() {
    return this.players.map((p) => p.id).filter((id) => id !== this.judge);
  }

  private get prompt() {
    return this.prompts[this.round] ?? '____';
  }

  /** Bu turun cümlesi: TV'de adlar renkli (html), telefonda düz metin */
  private sentence(html: boolean, answer?: string) {
    const cast = this.cast.map((pid) => ({ name: this.name(pid), color: this.color(pid) }));
    return renderPrompt(this.prompt, cast, { html, answer });
  }

  private promptCard(small = false) {
    return `<div class="gossip-card${small ? ' small' : ''}"><span>${this.sentence(true)}</span><i>🗣️ Dedikodu</i></div>`;
  }

  /** Cümleye girecek oyuncular: en az adı geçenler, eşitlikte rastgele */
  private pickCast() {
    const ids = this.rng.shuffle(this.players.map((p) => p.id));
    ids.sort((a, b) => (this.mentions.get(a) ?? 0) - (this.mentions.get(b) ?? 0));
    this.cast = this.rng.shuffle(ids.slice(0, castSize(this.prompt)));
    for (const pid of this.cast) this.mentions.set(pid, (this.mentions.get(pid) ?? 0) + 1);
  }

  private chipsPick() {
    this.renderChips((pid) => (pid === this.judge ? '👨‍⚖️' : this.answers.has(pid) ? '✓' : undefined));
  }

  // ------------------------------------------------------------ 1) cevap yaz
  private startPick(i: number) {
    this.round = i;
    this.answers.clear();
    this.order = [];
    this.winner = null;
    this.bots.clear();
    this.picking = true;
    this.judging = false;
    this.stepStart = performance.now();
    this.judge = this.players[(this.judgeOffset + i) % this.players.length]!.id;
    usedPrompts.add(this.prompt);
    this.pickCast();
    this.setLabel(`Cümle ${i + 1} / ${this.rounds} · 👨‍⚖️ Hakem: ${this.name(this.judge)}`);
    this.setMain(`${this.promptCard()}<div class="psub">Boşluğa en komik cevabı yaz!</div>`);
    this.chipsPick();
    const text = this.sentence(false);
    const layout: ControlLayout = {
      key: `gossip-${i}`,
      text: { placeholder: 'Cevabını yaz…', maxLength: 60 },
      buttons: [{ id: 'submit', label: 'GÖNDER', side: 'right', color: '#ff3fa4' }],
    };
    for (const pid of this.submitters()) this.ctx.setControls(pid, layout, `🗣️ ${text}`);
    this.lock(this.judge, `👨‍⚖️ Bu turda hakem sensin!\n\n${text}\n\nCevaplar gelince en komiğini seçeceksin.`);
    this.ctx.sfx.beep();
  }

  // ------------------------------------------------------------ 2) cevaplar TV'de tek tek açılır
  private shown = 0;

  /** Okuma adımının süresini döndürür */
  private startRead(): number {
    this.picking = false;
    this.order = this.rng.shuffle([...this.answers.entries()].map(([pid, answer]) => ({ pid, answer })));
    this.shown = 0;
    this.lockAll('📺 Ekrana bak!\nCevaplar açılıyor…');
    this.renderRead();
    return this.order.length ? 1.2 + READ_EACH * this.order.length : 0.1;
  }

  private readTick(t: number) {
    const want = Math.min(this.order.length, Math.floor((t + READ_EACH - 0.3) / READ_EACH));
    if (want !== this.shown) {
      this.shown = want;
      this.renderRead();
      this.ctx.sfx.tick();
    }
  }

  private renderRead() {
    const last = this.order[this.shown - 1];
    const cards = this.order
      .map((o, k) => (k < this.shown ? `<div class="gossip-answer pop"><b>${k + 1}</b><span>${esc(o.answer)}</span></div>` : '<div class="gossip-answer back"><span>?</span></div>'))
      .join('');
    this.setLabel(`Cümle ${this.round + 1} / ${this.rounds} · cevaplar`);
    this.setMain(`<div class="gossip-sentence">${this.sentence(true, last?.answer)}</div><div class="gossip-answers n${Math.min(this.order.length, 12)}">${cards}</div>`);
  }

  // ------------------------------------------------------------ 3) hakem seçer
  private startJudge() {
    this.judging = true;
    this.stepStart = performance.now();
    this.setLabel(`👨‍⚖️ ${this.name(this.judge)} seçiyor…`);
    this.setMain(`${this.promptCard(true)}<div class="gossip-answers n${Math.min(this.order.length, 12)}">${this.order
      .map((o, k) => `<div class="gossip-answer"><b>${k + 1}</b><span>${esc(o.answer)}</span></div>`)
      .join('')}</div>`);
    for (const pid of this.submitters()) this.lock(pid, '🤔 Hakem seçiyor…');
    this.ctx.setControls(this.judge, {
      key: `gossip-judge-${this.round}`,
      grid: true,
      buttons: this.order.map((o, k) => ({ id: `w${k}`, label: `${k + 1}. ${o.answer}`, side: 'left' as const, variant: 'card' as const })),
    }, `👨‍⚖️ ${this.sentence(false)}`);
  }

  // ------------------------------------------------------------ 4) kazanan
  private reveal() {
    this.judging = false;
    const win = this.order.find((o) => o.pid === this.winner);
    if (win) this.addScore(win.pid, 1);
    this.setLabel(`Cümle ${this.round + 1} / ${this.rounds} · sonuç`);
    const list = this.order
      .map((o) => `<div class="${o.pid === this.winner ? 'win' : ''}"><span class="sw" style="background:${this.color(o.pid)}"></span><span>${esc(this.name(o.pid))}</span><em>${esc(o.answer)}</em></div>`)
      .join('');
    this.setMain(win
      ? `<div class="gossip-sentence big">${this.sentence(true, win.answer)}</div><div class="gossip-winner">🏆 <span style="color:${this.color(win.pid)}">${esc(this.name(win.pid))}</span></div><div class="mclist">${list}</div>`
      : `${this.promptCard(true)}<div class="psub">Hakem seçmedi 🤷</div><div class="mclist">${list}</div>`);
    this.renderChips((pid) => (pid === this.winner ? '+1 🏆' : pid === this.judge ? '👨‍⚖️' : undefined));
    for (const pl of this.players) {
      if (pl.id === this.winner) this.lock(pl.id, `🏆 Cevabın kazandı! +1\n\n${win!.answer}`);
      else if (win) this.lock(pl.id, `Kazanan: ${this.name(win.pid)}\n\n${win.answer}`);
      else this.lock(pl.id, 'Bu turda kazanan yok');
    }
    if (win) this.ctx.sfx.fanfare();
    // Köşe klibi: oyunun ilk üç kazanan cevabında (üç klip var; sonrası tekrar olur)
    if (win && this.cardMemes < 3) {
      this.cardMemes++;
      this.ctx.emit('kart-kazandi', win.pid);
    }
  }

  // ------------------------------------------------------------ girdi
  protected onPress(pid: string, button: string, input: PlayerInput) {
    if (this.picking && pid !== this.judge && !this.answers.has(pid) && button === 'submit') {
      const text = (input.text ?? '').trim();
      if (!text) return;
      this.answers.set(pid, text);
      this.lock(pid, `Gönderildi ✅\n\n${text}`);
      this.chipsPick();
      this.ctx.sfx.tick();
      return;
    }
    if (this.judging && pid === this.judge && this.winner === null && /^w\d+$/.test(button)) {
      const o = this.order[Number(button.slice(1))];
      if (!o) return;
      this.winner = o.pid;
      this.lock(pid, `Seçtin ✅\n\n${o.answer}`);
    }
  }

  protected bot(pid: string): PlayerInput | null {
    const elapsed = (performance.now() - this.stepStart) / 1000;
    let at = this.bots.get(pid);
    if (at === undefined) {
      at = this.rng.range(2, 8);
      this.bots.set(pid, at);
    }
    if (elapsed < at) return null;
    if (this.picking && pid !== this.judge && !this.answers.has(pid)) {
      return this.botPress(pid, 'submit', { text: BOT_FILLERS[this.rng.int(0, BOT_FILLERS.length - 1)] });
    }
    if (this.judging && pid === this.judge && this.winner === null && this.order.length) {
      return this.botPress(pid, `w${this.rng.int(0, this.order.length - 1)}`);
    }
    return null;
  }
}

/** Testler için: gece hafızasını sıfırla */
export function resetGossipNight() {
  usedPrompts.clear();
}
