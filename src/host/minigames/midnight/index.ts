import type { PlayerInput } from '../../../shared/protocol';
import { PartyGame, esc, type PartyStep } from '../_party/base';

export const META = {
  id: 'midnight',
  title: 'Gece Yarısı',
  rule: 'Saat geri sayar, sonra görünmez olur. Tam sıfırda bas!',
  icon: '🕛',
  tags: ['Kısa', 'Zamanlama'],
};

export interface MidnightRound {
  /** Saatin başladığı değer */
  from: number;
  /** Saat bu değerin altında görünmez */
  hide: number;
  /** Saatin akış hızı (1 = gerçek saniye) */
  speed: number;
  title: string;
  double?: boolean;
}

export const ROUNDS: MidnightRound[] = [
  { from: 8, hide: 3, speed: 1, title: 'Son 3 saniye görünmez' },
  { from: 10, hide: 5, speed: 1, title: 'Son 5 saniye görünmez' },
  { from: 13, hide: 5, speed: 1.4, title: 'Saat hızlı akıyor' },
  { from: 9, hide: 4, speed: 0.7, title: 'Saat yavaş akıyor' },
  { from: 13, hide: 8, speed: 1, title: 'Hoş geldin 2027: puanlar 2 kat', double: true },
];
const MAX_POINTS = 10;
/** Bu kadar sapmada puan biter (sn) */
const ZERO_AT = 2;
const READY = 3;
const REVEAL = 5;
/** Sıfırdan sonra bu kadar beklenir */
const LATE = 2.5;
const BULLSEYE = 0.08;

/** Sıfıra göre sapma (sn, eksi = erken) → 0-10 puan */
export function midnightPoints(error: number, double = false): number {
  const p = Math.round(MAX_POINTS * Math.max(0, 1 - Math.abs(error) / ZERO_AT) ** 1.6);
  return double ? p * 2 : p;
}

/** Ekranda görülen saat (sıfırın altına inmez) */
export const clockAt = (r: MidnightRound, elapsed: number) => Math.max(0, r.from - elapsed * r.speed);
/** Turun başından gerçek sıfıra kadar geçen süre */
export const zeroAt = (r: MidnightRound) => r.from / r.speed;

const LAYOUT = { exact: true, buttons: [{ id: 'now', label: 'ŞİMDİ!', side: 'center' as const, color: '#ff6fb5' }] };

export class Midnight extends PartyGame {
  id = META.id;
  title = META.title;
  rule = META.rule;
  controlsLegend = ['Saati izle, kaybolunca *içinden say*', 'Tam sıfırda [ŞİMDİ!]', '*Tek hakkın var*'];
  layout = LAYOUT;
  private round = -1;
  private elapsed = 0;
  private running = false;
  private lastTick = 0;
  /** Bu turdaki basışlar: sapma (sn) */
  private pressed = new Map<string, number>();
  private botAt = new Map<string, number>();

  protected buildSteps(): PartyStep[] {
    return ROUNDS.flatMap((r, i): PartyStep[] => [
      { duration: READY, enter: () => this.enterReady(i) },
      {
        duration: zeroAt(r) + LATE,
        enter: () => this.enterRun(),
        tick: (_dt, elapsed) => this.run(r, elapsed),
        done: () => this.players.every((p) => this.pressed.has(p.id) || !this.ctx.isConnected(p.id)),
        exit: () => (this.running = false),
      },
      { duration: REVEAL, timer: true, enter: () => this.reveal(r) },
    ]);
  }

  protected maxScore() {
    return ROUNDS.reduce((s, r) => s + midnightPoints(0, r.double), 0);
  }

  private enterReady(i: number) {
    this.round = i;
    this.pressed.clear();
    this.botAt.clear();
    const r = ROUNDS[i]!;
    this.setLabel(`Gece ${i + 1} / ${ROUNDS.length}`);
    this.setMain(`<div class="pbig">${r.title}</div>`);
    this.renderChips(() => undefined);
    this.lockAll('Hazırlan…');
    this.ctx.sfx.whoosh();
  }

  private enterRun() {
    this.running = true;
    this.elapsed = 0;
    this.lastTick = Infinity;
    // Kadran: 60 çizgi; yelkovan 12'ye doğru yürür
    const marks = Array.from({ length: 12 }, (_, k) => `<line x1="0" y1="-92" x2="0" y2="${k % 3 ? -84 : -78}" transform="rotate(${k * 30})"/>`).join('');
    this.setMain(`<div class="mn-clock"><svg viewBox="-110 -110 220 220"><circle r="97" class="face"/><g class="marks">${marks}</g>
      <line class="hour" x1="0" y1="10" x2="0" y2="-46"/><line class="hand" x1="0" y1="16" x2="0" y2="-80"/><circle r="6"/></svg><div class="mn-num"></div></div>`);
    for (const p of this.players) this.ctx.setControls(p.id, LAYOUT, 'Tam sıfırda bas');
  }

  private run(r: MidnightRound, elapsed: number) {
    this.elapsed = elapsed;
    const v = clockAt(r, elapsed);
    const hidden = v < r.hide;
    const clock = this.main.querySelector<HTMLElement>('.mn-clock');
    if (!clock) return;
    clock.classList.toggle('gizli', hidden);
    if (hidden) return;
    clock.querySelector('.mn-num')!.textContent = v.toFixed(1).replace('.', ',');
    // Yelkovan son 15 saniyeyi çeyrek turda gösterir
    clock.querySelector('.hand')!.setAttribute('transform', `rotate(${-v * 6})`);
    clock.querySelector('.hour')!.setAttribute('transform', `rotate(${-v * 0.5})`);
    if (Math.ceil(v) < this.lastTick) this.ctx.sfx.tick();
    this.lastTick = Math.ceil(v);
  }

  protected onPress(pid: string, button: string) {
    if (!this.running || button !== 'now' || this.pressed.has(pid)) return;
    this.pressed.set(pid, this.elapsed - zeroAt(ROUNDS[this.round]!));
    this.lock(pid, 'Bastın!');
    this.ctx.sfx.beep();
    this.renderChips((id) => (this.pressed.has(id) ? '✓' : undefined));
  }

  private reveal(r: MidnightRound) {
    const list = [...this.pressed].sort((a, b) => Math.abs(a[1]) - Math.abs(b[1]));
    const text = (e: number) => (Math.abs(e) < 0.005 ? 'tam sıfır' : `${Math.abs(e).toFixed(2).replace('.', ',')} sn ${e < 0 ? 'erken' : 'geç'}`);
    for (const [pid, e] of list) this.addScore(pid, midnightPoints(e, r.double));
    const best = list[0];
    // Zaman çizgisi: ortası gece yarısı, uçlar ±SPAN sn; üst üste binenler alta iner
    const SPAN = Math.max(1, ...list.map(([, e]) => Math.min(4, Math.abs(e)))) * 1.08;
    const lanes: number[] = [];
    const pins = [...list].sort((a, b) => a[1] - b[1]).map(([pid, e]) => {
      const x = 50 + (Math.max(-SPAN, Math.min(SPAN, e)) / SPAN) * 50;
      let lane = lanes.findIndex((last) => x - last > 5.4);
      if (lane < 0) lane = lanes.length;
      lanes[lane] = x;
      const pts = midnightPoints(e, r.double);
      return `<div class="mn-pin${best && pid === best[0] ? ' best' : ''}" style="left:${x}%;top:${lane * 6.9}rem">${this.av(pid)}<b>+${pts}</b></div>`;
    });
    this.setMain(`<div class="mn-head">${best ? `${this.av(best[0])} <b>${esc(this.name(best[0]))}</b> ${text(best[1])}` : 'Kimse basmadı!'}</div>
      <div class="mn-line"><span>erken</span><i></i><span>geç</span></div>
      <div class="mn-pins" style="height:${Math.max(1, lanes.length) * 6.9}rem">${pins.join('')}</div>`);
    this.renderChips((pid) => String(this.scores.get(pid) ?? 0));
    for (const p of this.players) {
      const e = this.pressed.get(p.id);
      this.lock(p.id, e === undefined ? 'Basmadın' : `${text(e)}\n+${midnightPoints(e, r.double)} puan`);
    }
    if (best && Math.abs(best[1]) <= BULLSEYE) {
      this.ctx.sfx.fanfare();
      this.memeOnce('mukemmel', best[0], `${this.name(best[0])} tam gece yarısında bastı`);
    } else this.ctx.sfx.finish();
    const worst = list[list.length - 1];
    if (list.length > 2 && worst && Math.abs(worst[1]) > ZERO_AT) this.memeOnce('berbat', worst[0], `${this.name(worst[0])} başka saat diliminde`);
  }

  protected bot(pid: string): PlayerInput | null {
    if (!this.running || this.pressed.has(pid)) return null;
    let at = this.botAt.get(pid);
    if (at === undefined) {
      at = zeroAt(ROUNDS[this.round]!) + (Math.random() + Math.random() + Math.random() - 1.5) * 1.2;
      this.botAt.set(pid, at);
    }
    return this.elapsed >= at ? this.botPress(pid, 'now') : null;
  }
}
