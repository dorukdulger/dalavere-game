import type { ControlLayout, PlayerInput } from '../../../shared/protocol';
import type { GameContext } from '../types';
import { PartyGame, esc, type PartyStep } from '../_party/base';
import { loadContent } from '../_party/content';

export const META = {
  id: 'cards-against',
  title: 'İnsanlığa Karşı Kartlar',
  rule: 'Siyah karttaki boşluğa elindeki en komik cevabı koy; hakem kazananı seçer.',
  icon: '🃏',
  tags: ['Sosyal', 'Kart'],
};

interface Deck { black: string[]; white: string[] }

/** Herkesin elinde hep 5 cevap: oynanan kart atılır, desteden yenisi gelir */
export const HAND = 5;
const PICK = 35;
/** Okuma: kartlar TV'de tek tek açılır (sn / kart) */
const READ_EACH = 2.2;
const JUDGE = 30;
const REVEAL = 7;
const MIN_ROUNDS = 8;
const MAX_ROUNDS = 12;

/**
 * Gece boyunca oynanan kartlar: oyun tekrar seçilse de aynı cevap/soru bir daha gelmez.
 * (Sayfa yenilenirse sıfırlanır. Deste gerçekten yetmezse baştan karılır.)
 */
const usedWhite = new Set<string>();
const usedBlack = new Set<string>();

/**
 * Tur sayısı desteye göre: başta herkese 5 kart, her turda hakem hariç herkes 1 kart oynar ve 1 çeker.
 * 5·n + (n−1)·tur ≤ kalan kart. Hedef: herkes en az bir kez hakem olsun (n tur), en az 8, en fazla 12.
 * 12 kişi + 200 kart → 60 + 11·12 = 192 kart, 12 tur.
 */
export function roundsFor(players: number, available: number): number {
  const n = Math.max(2, players);
  const target = Math.min(MAX_ROUNDS, Math.max(MIN_ROUNDS, n));
  const byDeck = Math.floor((available - HAND * n) / (n - 1));
  return Math.max(0, Math.min(target, byDeck));
}

/** Siyah karttaki boşluk(lar)ı HTML'de çizgiye ya da verilen cevaba çevirir */
function fill(black: string, answer?: string) {
  return esc(black).replace(/_{3,}/g, answer ? `<b class="fill">${esc(answer)}</b>` : '<u class="blank"></u>');
}

export class CardsAgainst extends PartyGame {
  id = META.id;
  title = META.title;
  rule = META.rule;
  controlsLegend = ['🃏 Elinde hep 5 cevap kartı var', '✍️ Boşluğa en komiğini koy', '👨‍⚖️ Hakem her turda değişir, kazananı seçer'];
  layout: ControlLayout = {
    key: 'cah-practice',
    grid: true,
    buttons: ['Kötü hayat tercihleri', 'Arılar?', 'Babaannemin börek tepsisi', 'Odadaki fil'].map((label, k) => ({ id: `x${k}`, label, side: 'left' as const, variant: 'card' as const })),
  };
  private deck!: Deck;
  private rounds = MIN_ROUNDS;
  private prompts: string[] = [];
  private drawPile: string[] = [];
  private hands = new Map<string, string[]>();
  private round = -1;
  private judge = '';
  private judgeOffset = 0;
  private picks = new Map<string, string>();
  private order: { pid: string; card: string }[] = [];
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
    this.deck = await loadContent<Deck>('cah');
    const n = ctx.players.length;
    let fresh = this.deck.white.filter((w) => !usedWhite.has(w));
    if (roundsFor(n, fresh.length) < Math.min(MIN_ROUNDS, roundsFor(n, this.deck.white.length))) {
      // Bu gece deste bitti: baştan karıştır
      usedWhite.clear();
      fresh = [...this.deck.white];
    }
    this.rounds = roundsFor(n, fresh.length);
    if (this.rounds < 1) throw new Error('İnsanlığa Karşı Kartlar: bu kadar oyuncu için cevap kartı yetmiyor (content/cah.json)');
    let blacks = this.deck.black.filter((b) => !usedBlack.has(b));
    if (blacks.length < this.rounds) {
      usedBlack.clear();
      blacks = [...this.deck.black];
    }
    await super.init(ctx);
    this.prompts = this.rng.shuffle(blacks).slice(0, this.rounds);
    this.drawPile = this.rng.shuffle(fresh);
    this.judgeOffset = this.rng.int(0, this.players.length - 1);
    for (const p of this.players) this.hands.set(p.id, Array.from({ length: HAND }, () => this.draw()).filter((c): c is string => !!c));
  }

  protected maxScore() {
    // Ortalama oyuncu ~tur/(n−1) kart kazanır; bunun iki katı = tam performans
    return Math.max(1, Math.ceil((2 * this.rounds) / Math.max(1, this.players.length - 1)));
  }

  protected buildSteps(): PartyStep[] {
    const steps: PartyStep[] = [];
    // init'te kartlar henüz karılmadı: adımlar tur indeksiyle çalışır
    for (let i = 0; i < this.rounds; i++) {
      steps.push({ duration: PICK, timer: true, enter: () => this.startPick(i), done: () => this.submitters().every((pid) => this.picks.has(pid)) });
      // Okuma süresi kart sayısına göre: enter'da ayarlanır
      const read: PartyStep = { duration: 2, enter: () => (read.duration = this.startRead()), tick: (_dt, t) => this.readTick(t) };
      steps.push(read);
      steps.push({ duration: JUDGE, timer: true, enter: () => this.startJudge(), done: () => this.winner !== null || !this.order.length });
      steps.push({ duration: REVEAL, enter: () => this.reveal() });
    }
    return steps;
  }

  private draw(): string | null {
    return this.drawPile.shift() ?? null;
  }

  private submitters() {
    return this.players.map((p) => p.id).filter((id) => id !== this.judge);
  }

  private get prompt() {
    return this.prompts[this.round] ?? '____';
  }

  private blackCard(small = false) {
    return `<div class="bcard${small ? ' small' : ''}"><span>${fill(this.prompt)}</span><i>İnsanlığa Karşı Kartlar</i></div>`;
  }

  private chipsPick() {
    this.renderChips((pid) => (pid === this.judge ? '👨‍⚖️' : this.picks.has(pid) ? '✓' : undefined));
  }

  // ------------------------------------------------------------ 1) cevap seç
  private startPick(i: number) {
    this.round = i;
    this.picks.clear();
    this.order = [];
    this.winner = null;
    this.bots.clear();
    this.picking = true;
    this.judging = false;
    this.stepStart = performance.now();
    this.judge = this.players[(this.judgeOffset + i) % this.players.length]!.id;
    usedBlack.add(this.prompt);
    this.setLabel(`Kart ${i + 1} / ${this.rounds} · 👨‍⚖️ Hakem: ${this.name(this.judge)}`);
    this.setMain(`${this.blackCard()}<div class="psub">Telefonundaki 5 cevaptan en komiğini seç!</div>`);
    this.chipsPick();
    const hint = `🃏 ${this.prompt}`;
    for (const pid of this.submitters()) {
      this.ctx.setControls(pid, {
        key: `cah-${i}-${pid}`,
        grid: true,
        buttons: this.hands.get(pid)!.map((c, k) => ({ id: `c${k}`, label: c, side: 'left' as const, variant: 'card' as const })),
      }, hint);
    }
    this.lock(this.judge, `👨‍⚖️ Bu turda hakem sensin!\n\n${this.prompt}\n\nCevaplar gelince en komiğini seçeceksin.`);
    this.ctx.sfx.beep();
  }

  // ------------------------------------------------------------ 2) cevaplar TV'de tek tek açılır
  private shown = 0;

  /** Okuma adımının süresini döndürür */
  private startRead(): number {
    this.picking = false;
    this.order = this.rng.shuffle([...this.picks.entries()].map(([pid, card]) => ({ pid, card })));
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
      .map((o, k) => (k < this.shown ? `<div class="wcard pop"><b>${k + 1}</b><span>${esc(o.card)}</span></div>` : '<div class="wcard back"><span>?</span></div>'))
      .join('');
    this.setLabel(`Kart ${this.round + 1} / ${this.rounds} · cevaplar`);
    this.setMain(`<div class="cah-sentence">${last ? fill(this.prompt, last.card) : fill(this.prompt)}</div><div class="wcards n${Math.min(this.order.length, 12)}">${cards}</div>`);
  }

  // ------------------------------------------------------------ 3) hakem seçer
  private startJudge() {
    this.judging = true;
    this.stepStart = performance.now();
    this.setLabel(`👨‍⚖️ ${this.name(this.judge)} seçiyor…`);
    this.setMain(`${this.blackCard(true)}<div class="wcards n${Math.min(this.order.length, 12)}">${this.order
      .map((o, k) => `<div class="wcard"><b>${k + 1}</b><span>${esc(o.card)}</span></div>`)
      .join('')}</div>`);
    for (const pid of this.submitters()) this.lock(pid, '🤔 Hakem seçiyor…');
    this.ctx.setControls(this.judge, {
      key: `cah-judge-${this.round}`,
      grid: true,
      buttons: this.order.map((o, k) => ({ id: `w${k}`, label: `${k + 1}. ${o.card}`, side: 'left' as const, variant: 'card' as const })),
    }, `👨‍⚖️ ${this.prompt}`);
  }

  // ------------------------------------------------------------ 4) kazanan
  private reveal() {
    this.judging = false;
    const win = this.order.find((o) => o.pid === this.winner);
    if (win) this.addScore(win.pid, 1);
    this.setLabel(`Kart ${this.round + 1} / ${this.rounds} · sonuç`);
    const list = this.order
      .map((o) => `<div class="${o.pid === this.winner ? 'win' : ''}"><span class="sw" style="background:${this.color(o.pid)}"></span><span>${esc(this.name(o.pid))}</span><em>${esc(o.card)}</em></div>`)
      .join('');
    this.setMain(win
      ? `<div class="cah-sentence big">${fill(this.prompt, win.card)}</div><div class="cah-winner">🏆 <span style="color:${this.color(win.pid)}">${esc(this.name(win.pid))}</span></div><div class="mclist">${list}</div>`
      : `${this.blackCard(true)}<div class="psub">Hakem seçmedi 🤷</div><div class="mclist">${list}</div>`);
    this.renderChips((pid) => (pid === this.winner ? '+1 🏆' : pid === this.judge ? '👨‍⚖️' : undefined));
    for (const pl of this.players) {
      if (pl.id === this.winner) this.lock(pl.id, `🏆 Kartın kazandı! +1\n\n${win!.card}`);
      else if (win) this.lock(pl.id, `Kazanan: ${this.name(win.pid)}\n\n${win.card}`);
      else this.lock(pl.id, 'Bu turda kazanan yok');
    }
    if (win) this.ctx.sfx.fanfare();
    // Köşe klibi: oyunun ilk iki kazanan kartında (iki klip var; sonrası tekrar olur)
    if (win && this.cardMemes < 2) {
      this.cardMemes++;
      this.ctx.emit('kart-kazandi', win.pid);
    }
  }

  // ------------------------------------------------------------ girdi
  protected onPress(pid: string, button: string, _input: PlayerInput) {
    if (this.picking && pid !== this.judge && !this.picks.has(pid) && /^c\d$/.test(button)) {
      const hand = this.hands.get(pid);
      const card = hand?.[Number(button.slice(1))];
      if (!hand || !card) return;
      this.picks.set(pid, card);
      // Oynanan kart elden çıkar ve gece boyunca bir daha gelmez; yerine desteden yenisi
      hand.splice(hand.indexOf(card), 1);
      usedWhite.add(card);
      const fresh = this.draw();
      if (fresh) hand.push(fresh);
      this.lock(pid, `Seçtin ✅\n\n${card}`);
      this.chipsPick();
      this.ctx.sfx.tick();
      return;
    }
    if (this.judging && pid === this.judge && this.winner === null && /^w\d+$/.test(button)) {
      const o = this.order[Number(button.slice(1))];
      if (!o) return;
      this.winner = o.pid;
      this.lock(pid, `Seçtin ✅\n\n${o.card}`);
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
    if (this.picking && pid !== this.judge && !this.picks.has(pid)) return this.botPress(pid, `c${this.rng.int(0, (this.hands.get(pid)?.length ?? 1) - 1)}`);
    if (this.judging && pid === this.judge && this.winner === null && this.order.length) {
      return this.botPress(pid, `w${this.rng.int(0, this.order.length - 1)}`);
    }
    return null;
  }
}

/** Testler için: gece hafızasını sıfırla */
export function resetCardsAgainstNight() {
  usedWhite.clear();
  usedBlack.clear();
}
