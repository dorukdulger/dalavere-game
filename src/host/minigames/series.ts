/**
 * Kendi içinde birkaç tur oynanan oyun (kullanıcı isteği, Aralık 22: "hepsi Zoomies gibi").
 * Tek turluk bir oyunu alır, arka arkaya kurar: tur → ara sıralama → sonraki tur. Gece için hepsi TEK oyundur:
 * bir kez "Hazırım" denir, bir kez puan yazılır (turların toplamına göre).
 */
import { boardHtml, inGame, moveArrow, settleBoard } from '../board';
import { placesFromRanking } from '../scoring';
import type { PlayerInput } from '../../shared/protocol';
import type { GameContext, MiniGame, MiniGameResult } from './types';

/** Ara sıralama süresi; sonraki tur bunun arkasında kurulur */
const BOARD = 5;
/** Kurulum bu saniyede başlar: satırların kayması takılmasın */
const LOAD_AT = 2.4;

/** İç turun adı: yarışta pistin de "tur"u var, karışmasın */
export interface Unit { one: string; many: string }
const TUR: Unit = { one: 'tur', many: 'turda' };
export const YARIS: Unit = { one: 'yarış', many: 'yarışta' };

export interface Tally { points: number; wins: number }

/** Bir turun puanı: geçtiğin her kişi 1, turu tek başına kazanan +1 (Zoomies ile aynı) */
export function seriesPoints(ranking: string[][]): Record<string, number> {
  const out: Record<string, number> = {};
  let below = ranking.reduce((n, g) => n + g.length, 0);
  ranking.forEach((group, i) => {
    below -= group.length;
    for (const id of group) out[id] = below + (i === 0 && group.length === 1 ? 1 : 0);
  });
  return out;
}

/** Toplam puana, sonra tur birinciliğine göre; ikisi de eşitse berabere */
export function seriesRanking(tally: Map<string, Tally>): string[][] {
  const list = [...tally].sort((a, b) => b[1].points - a[1].points || b[1].wins - a[1].wins);
  const out: string[][] = [];
  let prev: Tally | null = null;
  for (const [id, t] of list) {
    if (prev && prev.points === t.points && prev.wins === t.wins) out[out.length - 1]!.push(id);
    else out.push([id]);
    prev = t;
  }
  return out;
}

export class Series implements MiniGame {
  readonly id: string;
  readonly title: string;
  readonly rule: string;
  readonly layout: MiniGame['layout'];
  readonly controlsLegend: string[];
  private ctx!: GameContext;
  private round = 1;
  private phase: 'play' | 'board' | 'done' = 'play';
  private t = 0;
  private tally = new Map<string, Tally>();
  private perf = new Map<string, number>();
  private last: MiniGameResult | null = null;
  private board: HTMLElement | null = null;
  private loading: 'no' | 'busy' | 'ready' = 'no';
  private error: unknown = null;
  private disposed = false;

  constructor(private make: () => MiniGame, private rounds: number, private unit = TUR, private game = make()) {
    ({ id: this.id, title: this.title, rule: this.rule, layout: this.layout, controlsLegend: this.controlsLegend } = game);
  }

  isAvailable(ctx: Pick<GameContext, 'players'>) {
    return this.game.isAvailable(ctx);
  }

  async init(ctx: GameContext) {
    this.ctx = ctx;
    for (const p of ctx.players) this.tally.set(p.id, { points: 0, wins: 0 });
    await this.load();
  }

  /** Her tur başka tohumla kurulur (başka pist, başka yerleşim) */
  private async load() {
    const hud = document.createElement('div');
    this.ctx.hud.prepend(hud);
    await this.game.init({ ...this.ctx, hud, round: this.round, firstSeed: this.ctx.seed, seed: (this.ctx.seed + (this.round - 1) * 7919) % 2 ** 31 });
  }

  start() {
    this.game.start();
    if (this.rounds > 1) this.badge();
  }

  /** Sağ üstte "Tur 2/3" ya da "Yarış 2/3" */
  private badge() {
    const b = document.createElement('div');
    b.className = 'series-round';
    b.textContent = this.round === this.rounds ? `Son ${this.unit.one}` : `${this.unit.one[0]!.toLocaleUpperCase('tr')}${this.unit.one.slice(1)} ${this.round}/${this.rounds}`;
    this.ctx.hud.querySelector('.series-round')?.remove();
    this.ctx.hud.append(b);
  }

  onInput(playerId: string, input: PlayerInput) {
    if (this.phase === 'play') this.game.onInput(playerId, input);
  }

  devAutopilot(playerId: string, dt: number): PlayerInput {
    return (this.phase === 'play' && this.game.devAutopilot?.(playerId, dt)) || { stick: { x: 0, y: 0 }, buttons: {} };
  }

  update(dt: number) {
    if (this.error) throw this.error;
    if (this.phase === 'play') {
      this.game.update(dt);
      if (this.game.isFinished()) this.endRound();
      return;
    }
    if (this.phase !== 'board') return;
    this.t += dt;
    if (this.loading === 'no' && this.t >= LOAD_AT) this.swap();
    if (this.loading === 'ready' && this.t >= BOARD) {
      this.board?.remove();
      this.board = null;
      this.phase = 'play';
      this.ctx.roundStart?.();
      this.start();
    }
  }

  /** Ara sıralamayı beklemeden geç: sonraki tur kurulur kurulmaz başlar */
  skip() {
    if (this.phase === 'board') this.t = Math.max(this.t, BOARD);
  }

  private endRound() {
    const result = this.game.getResult();
    this.last = result;
    const before = placesFromRanking(seriesRanking(this.tally));
    const points = seriesPoints(result.ranking);
    const old = new Map([...this.tally].map(([id, t]) => [id, t.points]));
    for (const [id, t] of this.tally) {
      t.points += points[id] ?? 0;
      if (result.ranking[0]?.length === 1 && result.ranking[0][0] === id) t.wins++;
      this.perf.set(id, (this.perf.get(id) ?? 0) + (result.performance[id] ?? 0));
    }
    if (this.round >= this.rounds) {
      this.phase = 'done';
      return;
    }
    this.phase = 'board';
    this.t = 0;
    this.loading = 'no';
    const ranking = seriesRanking(this.tally);
    const places = placesFromRanking(ranking);
    const ids = ranking.flat();
    const prevOrder = [...ids].sort((a, b) => old.get(b)! - old.get(a)!);
    const info = new Map(this.ctx.players.map((p) => [p.id, p]));
    const left = this.rounds - this.round;
    this.board = document.createElement('div');
    this.board.innerHTML = boardHtml(`${this.round}. ${this.unit.one} bitti`, `${left === 1 ? `Sırada son ${this.unit.one}` : `${left} ${this.unit.one} kaldı`}`, ids.map((id) => ({
      info: info.get(id), place: places[id]!, gain: points[id] ? `+${points[id]}` : '', total: old.get(id)!, index: prevOrder.indexOf(id),
      arrow: this.round > 1 ? moveArrow(before[id]!, places[id]!) : '',
    })), { scope: inGame(this.title), gameId: this.id });
    this.ctx.hud.querySelector('.series-round')?.remove();
    this.ctx.hud.append(this.board);
    const board = this.board;
    setTimeout(() => settleBoard(board, ids.map((id) => [old.get(id)!, this.tally.get(id)!.points])), 700);
    this.ctx.sfx.fanfare();
    this.ctx.roundOver?.(`${this.round}. ${this.unit.one} bitti`, ids.map((id) => ({ id, place: places[id]!, points: points[id] ?? 0, total: this.tally.get(id)!.points })));
  }

  /** Eski tur sökülür, yenisi tablonun arkasında kurulur */
  private swap() {
    this.loading = 'busy';
    this.ctx.musicRate?.(1);
    this.game.dispose();
    this.round++;
    this.game = this.make();
    this.load().then(
      () => (this.disposed ? this.game.dispose() : (this.loading = 'ready')),
      (err) => (this.error = err),
    );
  }

  isFinished() {
    return this.phase === 'done';
  }

  getResult(): MiniGameResult {
    const ranking = seriesRanking(this.tally);
    const performance: Record<string, number> = {};
    const notes: Record<string, string> = {};
    for (const [id, t] of this.tally) {
      performance[id] = Math.round((this.perf.get(id) ?? 0) / this.rounds);
      if (this.rounds > 1) notes[id] = `${this.rounds} ${this.unit.many} ${t.points}`;
    }
    return { ranking, performance, notes, scores: Object.fromEntries([...this.tally].map(([id, t]) => [id, t.points])), marginSeconds: this.rounds === 1 ? this.last?.marginSeconds : undefined };
  }

  dispose() {
    this.disposed = true;
    this.board?.remove();
    this.game.dispose();
  }
}
