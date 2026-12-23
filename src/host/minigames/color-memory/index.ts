import { hslToCss, hslToRgb, type HSL } from '../../../shared/color';

type HSB = HSL;
import type { ControlLayout, PlayerInput } from '../../../shared/protocol';
import type { Rng } from '../../../shared/rng';
import { PartyGame, esc, type PartyStep } from '../_party/base';

export const META = {
  id: 'color-memory',
  title: 'Renk Hafızası',
  rule: 'Ekrandaki rengi aklında tut, telefonunda aynısını yap.',
  icon: '🎨',
  tags: ['Kısa', 'Hafıza'],
};

/** Kullanıcı isteği (Aralık 17): 7-8 tur */
const ROUNDS = 7;
const SHOW = 3;
const PICK = 15;
const REVEAL = 5;
/** Köşe klibi eşikleri (10 üzerinden) */
const PERFECT = 9;
const AWFUL = 2.5;

/**
 * Hedef renkler elle seçildi (kullanıcı, Aralık 23: "çoğu renk aynı gibiydi"): rastgele tonda yeşil ile mavi
 * çok yer kaplıyordu. Ton derece, doygunluk ve açıklık yüzde. Aile: bir oyunda aynı aileden iki renk gelmez.
 */
const PALETTE: Record<string, [number, number, number][]> = {
  kirmizi: [[352, 88, 52], [2, 78, 42]],
  turuncu: [[24, 98, 54], [14, 92, 66]],
  sari: [[50, 98, 54], [44, 100, 70]],
  fistik: [[78, 80, 50], [92, 72, 66]],
  yesil: [[140, 72, 38], [150, 68, 56]],
  turkuaz: [[176, 82, 42], [184, 78, 66]],
  mavi: [[212, 92, 52], [204, 92, 70]],
  lacivert: [[232, 72, 40], [236, 82, 66]],
  mor: [[268, 78, 54], [276, 72, 74]],
  eflatun: [[304, 76, 54], [312, 82, 74]],
  pembe: [[334, 92, 60], [340, 90, 78]],
  kahve: [[24, 62, 34], [30, 55, 62]],
};
/** Yan yana iki tur birbirine benzemesin diye ardışık ton farkı en az bu (derece) */
const HUE_GAP = 60;

export function pickColors(r: Pick<Rng, 'shuffle' | 'pick'>): HSB[] {
  const draw = () => r.shuffle(Object.keys(PALETTE)).slice(0, ROUNDS).map((k) => r.pick(PALETTE[k]!));
  const gap = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
  const calm = (l: ReturnType<typeof draw>) => l.every((c, i) => !i || gap(c[0], l[i - 1]![0]) >= HUE_GAP);
  let order = draw();
  // Bazı yedililer hiç dizilemez (kırmızı, turuncu, kahve, sarı bir arada); o yüzden her denemede renkler de yeniden çekilir
  for (let k = 0; k < 2000 && !calm(order); k++) order = draw();
  return order.map(([h, s, l]) => ({ h: h / 360, s: s / 100, l: l / 100 }));
}

/** Telefonla AYNI formül (shared/color.ts) */
export const css = (c: HSL) => hslToCss(c);

function toLab(c: HSB): [number, number, number] {
  const lin = hslToRgb(c).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const [r, g, b] = lin as [number, number, number];
  const x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047;
  const y = r * 0.2126 + g * 0.7152 + b * 0.0722;
  const z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

/** 0-10 arası puan. Renk farkı (CIE76 ΔE) 0 → 10, 60+ → 0. */
export function colorScore(target: HSB, guess: HSB): number {
  const a = toLab(target);
  const b = toLab(guess);
  const dE = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  return Math.round(10 * Math.max(0, 1 - dE / 60) ** 1.3 * 10) / 10;
}

export class ColorMemory extends PartyGame {
  id = META.id;
  title = META.title;
  rule = META.rule;
  controlsLegend = ['Rengi *aklında tut*', 'Ton, doygunluk ve açıklıkla aynısını yap', '[BU RENK] ile gönder'];
  layout: ControlLayout = this.pickLayout(0, 0.5);
  private targets: HSB[] = [];
  private round = -1;
  private sent = new Map<string, HSB>();
  private bots = new Map<string, number>();
  private pickStart = 0;
  /** yalnızca 'telefonunda yap' adımında gönderim kabul edilir */
  private picking = false;

  private pickLayout(round: number, startHue: number): ControlLayout {
    return {
      key: `color-${round}`,
      colorPreview: true,
      sliders: [
        { id: 'h', label: 'Ton', value: startHue },
        { id: 's', label: 'Doygunluk', value: 0.85 },
        { id: 'l', label: 'Açıklık', value: 0.6 },
      ],
      buttons: [{ id: 'submit', label: 'BU RENK', side: 'right', color: '#ff6fb5' }],
    };
  }

  protected maxScore() {
    return ROUNDS * 10;
  }

  protected buildSteps(): PartyStep[] {
    const r = this.rng;
    this.targets = pickColors(r);
    const steps: PartyStep[] = [];
    for (let i = 0; i < ROUNDS; i++) {
      steps.push({
        duration: SHOW,
        timer: true,
        enter: () => {
          this.round = i;
          this.picking = false;
          this.sent.clear();
          this.bots.clear();
          this.setLabel(`Renk ${i + 1} / ${ROUNDS} · aklında tut!`);
          this.setMain(`<div class="cswatch big" style="background:${css(this.targets[i]!)}"></div>`);
          this.renderChips(() => undefined);
          // Hedef renk TELEFONDA gösterilir: TV ile telefon ekranı farklı renk verebilir, ezber ve cevap aynı ekranda olsun
          for (const p of this.players) this.ctx.setControls(p.id, { buttons: [], fill: css(this.targets[i]!), locked: 'Bu rengi aklında tut!' });
          this.ctx.sfx.beep();
        },
      });
      steps.push({
        duration: PICK,
        timer: true,
        enter: () => {
          this.pickStart = performance.now();
          this.picking = true;
          this.setLabel(`Renk ${i + 1} / ${ROUNDS} · telefonunda yap`);
          this.setMain('<div class="cswatch empty">?</div><div class="psub">Kaydırıcılarla rengi yeniden yap, sonra gönder</div>');
          this.controlsAll(this.pickLayout(i, r.next()), 'Rengi yap, sonra BU RENK');
        },
        done: () => this.sent.size >= this.players.length,
      });
      steps.push({ duration: REVEAL, enter: () => this.reveal(i) });
    }
    return steps;
  }

  protected onPress(pid: string, button: string, input: PlayerInput) {
    if (button !== 'submit' || !this.picking || this.sent.has(pid) || !input.values) return;
    this.sent.set(pid, { h: input.values.h ?? 0, s: input.values.s ?? 0, l: input.values.l ?? 0 });
    this.lock(pid, 'Gönderildi');
    this.renderChips((p) => (this.sent.has(p) ? '✓' : undefined));
    this.ctx.sfx.tick();
  }

  private reveal(i: number) {
    this.picking = false;
    const target = this.targets[i]!;
    const rows: { pid: string; c: HSB | null; sc: number }[] = this.players.map((p) => {
      // Göndermeyen: son kaydırıcı durumu sayılır (hiç dokunmadıysa 0)
      const v = this.latest.get(p.id)?.values;
      const c = this.sent.get(p.id) ?? (v ? { h: v.h ?? 0, s: v.s ?? 0, l: v.l ?? 0 } : null);
      const sc = c ? colorScore(target, c) : 0;
      this.addScore(p.id, sc);
      return { pid: p.id, c, sc };
    });
    rows.sort((a, b) => b.sc - a.sc);
    this.setLabel(`Renk ${i + 1} / ${ROUNDS} · sonuç`);
    this.setMain(`
      <div class="creveal">
        <div class="cswatch target" style="background:${css(target)}"><span>Hedef</span></div>
        <div class="cgrid">${rows
          .map((r) => `<div class="cguess"><div class="cswatch small" style="background:${r.c ? css(r.c) : '#222'}"></div><span>${this.av(r.pid)} ${esc(this.name(r.pid))} <b>${r.sc.toFixed(1)}</b></span></div>`)
          .join('')}</div>
      </div>`);
    this.renderChips((pid) => (this.scores.get(pid) ?? 0).toFixed(1));
    // Telefonda hedef ve senin rengin YAN YANA: aynı ekranda karşılaştır (TV ile telefon ekranı farklı gösterebilir)
    for (const r of rows) {
      this.ctx.setControls(r.pid, {
        buttons: [],
        swatches: [{ label: 'Hedef', color: css(target) }, { label: 'Senin rengin', color: r.c ? css(r.c) : '#222' }],
        locked: `${r.sc.toFixed(1)} / 10`,
      });
    }
    this.ctx.sfx.pickup();
    // Köşe klipleri: kusursuza yakın renk · denemiş ama berbat
    const best = rows[0];
    const worst = [...rows].reverse().find((r) => r.c);
    if (best && best.sc >= PERFECT) this.memeOnce('mukemmel', best.pid);
    else if (worst && worst.sc <= AWFUL) this.memeOnce('berbat', worst.pid);
  }

  protected bot(pid: string): PlayerInput | null {
    if (!this.picking || this.sent.has(pid) || performance.now() - this.pickStart < 300) return null;
    let at = this.bots.get(pid);
    if (at === undefined) {
      at = this.rng.range(2, 9);
      this.bots.set(pid, at);
    }
    if ((performance.now() - this.pickStart) / 1000 < at) return null;
    const t = this.targets[this.round]!;
    const n = () => this.rng.range(-0.12, 0.12);
    const values = { h: (t.h + n() * 0.6 + 1) % 1, s: Math.max(0, Math.min(1, t.s + n())), l: Math.max(0, Math.min(1, t.l + n() * 0.6)) };
    return this.botPress(pid, 'submit', { values });
  }
}
