/**
 * Kısa "parti" oyunları için ortak taban (bilgi yarışması, renk/boyut hafızası, nadir cevap...).
 * Bu dosya bir mini oyun DEĞİL, yardımcıdır: mini oyunlar birbirini değil bunu kullanır.
 * Büyük ekranda 3B sahne yerine okunaklı DOM kullanır; kamera sorunu yoktur, herkes hep ekrandadır.
 */
import { avatarSvg } from '../../../shared/avatar';
import { PLAYER_COLORS } from '../../../shared/constants';
import { emptyInput, type ControlLayout, type PlayerInfo, type PlayerInput } from '../../../shared/protocol';
import { makeRng, type Rng } from '../../../shared/rng';
import type { GameContext, MiniGame, MiniGameResult } from '../types';

export interface PartyStep {
  /** saniye */
  duration: number;
  /** üstteki süre çubuğu görünsün mü */
  timer?: boolean;
  enter?(): void;
  tick?(dt: number, elapsed: number): void;
  /** true dönerse süre dolmadan geçilir (ör. herkes cevapladı) */
  done?(): boolean;
  exit?(): void;
}

const COUNT_SECONDS = 3;

export const OPTION_COLORS = ['#ff3fa4', '#23d5ff', '#ffb020', '#5dff8a'];
export const OPTION_LETTERS = ['A', 'B', 'C', 'D'];

export const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

export abstract class PartyGame implements MiniGame {
  abstract id: string;
  abstract title: string;
  abstract rule: string;
  abstract controlsLegend: string[];
  abstract layout: ControlLayout;

  protected ctx!: GameContext;
  protected rng!: Rng;
  protected players: PlayerInfo[] = [];
  protected scores = new Map<string, number>();
  protected latest = new Map<string, PlayerInput>();
  protected root!: HTMLElement;
  protected main!: HTMLElement;
  private label!: HTMLElement;
  private timerBar!: HTMLElement;
  private chips!: HTMLElement;
  private steps: PartyStep[] = [];
  private idx = -1;
  private t = 0;
  private finished = false;
  private started = false;
  private count = 0;
  private prevButtons = new Map<string, Record<string, boolean>>();
  private botRelease = new Set<string>();
  private memesUsed = new Set<string>();

  /** Anlık meme olayı (köşe klibi): oyun başına her olaydan en fazla 1 */
  protected memeOnce(event: string, pid?: string, note?: string) {
    if (this.memesUsed.has(event)) return;
    this.memesUsed.add(event);
    this.ctx.emit(event, pid, note);
  }

  protected abstract buildSteps(): PartyStep[];
  protected abstract maxScore(): number;
  /** Düğmeye yeni basıldı (yükselen kenar) */
  protected onPress(_pid: string, _button: string, _input: PlayerInput): void {}
  /** Geliştirme otopilotu: null = bu karede bir şey yapma */
  protected bot(_pid: string, _dt: number): PlayerInput | null {
    return null;
  }

  isAvailable(ctx: Pick<GameContext, 'players'>): boolean {
    return ctx.players.length >= 1;
  }

  async init(ctx: GameContext): Promise<void> {
    this.ctx = ctx;
    this.rng = makeRng(ctx.seed);
    this.players = ctx.players;
    for (const p of ctx.players) this.scores.set(p.id, 0);
    ctx.stage.show(null);
    this.root = document.createElement('div');
    this.root.className = 'party';
    this.root.dataset.game = this.id; // örtü rengi (shared/theme.css)
    this.root.innerHTML = '<div class="ptop"><span class="plabel"></span><div class="ptimer"><i></i></div></div><div class="pmain"></div><div class="pchips"></div>';
    this.label = this.root.querySelector('.plabel')!;
    this.timerBar = this.root.querySelector('.ptimer i')!;
    this.main = this.root.querySelector('.pmain')!;
    this.chips = this.root.querySelector('.pchips')!;
    ctx.hud.append(this.root);
    this.steps = this.buildSteps();
    this.setMain(`<div class="pbig">${esc(this.title)}</div>`);
    this.renderChips(() => undefined);
  }

  /** Herkes hazır → 3, 2, 1 → oyun (kullanıcı, Aralık 23: "dan diye başlıyor"). 3B oyunların geri sayımı kendi sahnesinde */
  start(): void {
    this.count = COUNT_SECONDS;
    this.setLabel('');
    this.lockAll('Hazırlan…');
  }

  private countDown(dt: number) {
    const before = Math.ceil(this.count);
    this.count -= dt;
    const n = Math.ceil(this.count);
    if (n > 0 && (n !== before || !this.main.querySelector('.pcount'))) {
      this.setMain(`<div class="pcount">${n}</div>`);
      this.ctx.sfx.tone(520, 0.18, 'square', 0.22);
    }
    if (n > 0) return;
    this.count = 0;
    this.started = true;
    this.ctx.sfx.go();
    this.next();
  }

  onInput(pid: string, input: PlayerInput): void {
    this.latest.set(pid, input);
    const prev = this.prevButtons.get(pid) ?? {};
    for (const [id, down] of Object.entries(input.buttons)) {
      if (down && !prev[id] && this.started && !this.finished) this.onPress(pid, id, input);
    }
    this.prevButtons.set(pid, { ...input.buttons });
  }

  update(dt: number): void {
    if (this.count > 0) return this.countDown(dt);
    if (!this.started || this.finished) return;
    const step = this.steps[this.idx];
    if (!step) return;
    this.t += dt;
    step.tick?.(dt, this.t);
    this.timerBar.parentElement!.style.visibility = step.timer ? 'visible' : 'hidden';
    this.timerBar.style.transform = `scaleX(${Math.max(0, 1 - this.t / step.duration)})`;
    if (this.t >= step.duration || step.done?.()) this.next();
  }

  private next() {
    this.steps[this.idx]?.exit?.();
    this.idx++;
    this.t = 0;
    const step = this.steps[this.idx];
    if (!step) {
      this.finished = true;
      return;
    }
    step.enter?.();
  }

  isFinished(): boolean {
    return this.finished;
  }

  getResult(): MiniGameResult {
    const sorted = [...this.scores.entries()].sort((a, b) => b[1] - a[1]);
    const ranking: string[][] = [];
    let prev: number | null = null;
    for (const [id, sc] of sorted) {
      if (prev !== null && sc === prev) ranking[ranking.length - 1]!.push(id);
      else ranking.push([id]);
      prev = sc;
    }
    const max = Math.max(1, this.maxScore());
    const performance: Record<string, number> = {};
    for (const [id, sc] of this.scores) performance[id] = Math.max(0, Math.min(100, Math.round((sc / max) * 100)));
    return { ranking, performance, scores: Object.fromEntries(this.scores) };
  }

  dispose(): void {
    this.root?.remove();
  }

  devAutopilot(pid: string, dt: number): PlayerInput {
    if (this.botRelease.has(pid)) {
      this.botRelease.delete(pid);
      const last = this.latest.get(pid);
      return { ...emptyInput(), values: last?.values, text: last?.text };
    }
    if (!this.started || this.finished) return this.latest.get(pid) ?? emptyInput();
    return this.bot(pid, dt) ?? { ...emptyInput(), values: this.latest.get(pid)?.values, text: this.latest.get(pid)?.text };
  }

  // ------------------------------------------------------------ yardımcılar
  /** Otopilot için: bu karede düğmeye bas, sonraki karede bırak */
  protected botPress(pid: string, button: string, extra: Partial<PlayerInput> = {}): PlayerInput {
    this.botRelease.add(pid);
    return { ...emptyInput(), ...extra, buttons: { [button]: true } };
  }

  protected setLabel(text: string) {
    this.label.textContent = text;
  }

  protected setMain(html: string) {
    this.main.innerHTML = html;
  }

  /** Oyuncular yalnız resmiyle. status(pid): '✓' = yalnız parlasın, başka metin (puan vb.) altına yazılır; undefined = sönük */
  protected renderChips(status: (pid: string) => string | undefined) {
    this.chips.innerHTML = this.players
      .map((p) => {
        const st = status(p.id);
        return `<div class="pchip${st && st !== '—' ? ' on' : ''}">${avatarSvg(p)}${st && st !== '✓' ? `<b>${esc(st)}</b>` : ''}</div>`;
      })
      .join('');
  }

  protected controlsAll(layout: ControlLayout, hint?: string) {
    for (const p of this.players) this.ctx.setControls(p.id, layout, hint);
  }

  protected lock(pid: string, message: string) {
    this.ctx.setControls(pid, { buttons: [], locked: message });
  }

  protected lockAll(message: string) {
    for (const p of this.players) this.lock(p.id, message);
  }

  protected addScore(pid: string, pts: number) {
    this.scores.set(pid, (this.scores.get(pid) ?? 0) + pts);
  }

  protected name(pid: string) {
    return this.players.find((p) => p.id === pid)?.name ?? '?';
  }

  /** Oyuncunun küçük resmi (HTML) */
  protected av(pid: string) {
    return avatarSvg(this.players.find((p) => p.id === pid));
  }

  protected color(pid: string) {
    const p = this.players.find((x) => x.id === pid);
    return PLAYER_COLORS[p?.colorIndex ?? 0]?.hex ?? '#fff';
  }

  /** Sıralı küçük puan tablosu (oyun içi) */
  protected miniBoard(extra?: (pid: string) => string): string {
    const rows = [...this.scores.entries()].sort((a, b) => b[1] - a[1]);
    return `<div class="pboard">${rows
      .map(([id, sc]) => `<div>${this.av(id)}<span>${esc(this.name(id))}</span><b>${extra ? extra(id) : Math.round(sc)}</b></div>`)
      .join('')}</div>`;
  }
}
