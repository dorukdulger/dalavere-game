/**
 * Zoomies: ışık motorları (Tron/snake tarzı), gamebuddies.io'daki Zoomies'ten esinlenildi.
 * TV: köşeden, yukarıdan bakan 3B neon arena (herkes hep ekranda, kamera sabit).
 * Telefon: herkes kendi motorunu kendi ekranında yönetir (gidiş yönü yukarı, SOL/SAĞ 90° döner).
 * Turlar arası güç seçimi; arena bir süre sonra daralır.
 */
import { avatarSvg } from '../../../shared/avatar';
import * as THREE from 'three';
import { PLAYER_COLORS } from '../../../shared/constants';
import { emptyInput, type ControlLayout, type PlayerInfo, type PlayerInput } from '../../../shared/protocol';
import { SNAP_HZ, r1, r2, type ZoomSnap } from '../../../shared/zoomies';
import { ZoomWorld, type WorldRider } from '../../../shared/zoomies-world';
import { HintThrottle, Shake } from '../../fx';
import { makeRng, type Rng } from '../../../shared/rng';
import type { GameContext, MiniGame, MiniGameResult } from '../types';
import { Z, ZoomSim, noPerks, roundPoints, type PerkId, type Perks } from './sim';

export const META = {
  id: 'zoomies',
  title: 'Zoomies',
  rule: 'Işık motorunla dön, kimsenin izine çarpma; son kalan turu alır.',
  icon: '🏍️',
  tags: ['Aksiyon', 'Telefon ekranı'],
};

const T = {
  countdown: 3,
  overTime: 3.8,
  perkTime: 12,
  /** tur en fazla (sn); daralma zaten bitirir */
  roundCap: 75,
  /** TV kamerasının yerden açısı (°): düşük = arena yayvan, ekranı daha iyi doldurur */
  camElev: 44,
  /** TV kamerasının yandan sapması (°): 45 = tam köşeden (baklava, ekranın yarısı boş), 0 = tam yandan */
  camAzim: 20,
  /** sığdırma sınırları (1 = ekran kenarı); köşe uçları biraz taşabilir */
  fitX: 1.0,
  fitY: 1.04,
};

export const PERKS: Record<PerkId, { icon: string; name: string; desc: string; max: number }> = {
  turbo: { icon: '⚡', name: 'Turbo', desc: '+%12 hız', max: 3 },
  dash: { icon: '💨', name: 'Ekstra Dash', desc: 'Her tur +1 dash', max: 3 },
  shield: { icon: '🛡️', name: 'Kalkan', desc: 'Her tur 1 çarpmadan kurtul', max: 2 },
  short: { icon: '✂️', name: 'Kısa İz', desc: 'İzin arkadan silinir', max: 3 },
  phase: { icon: '👻', name: 'Hayalet Dash', desc: 'Dash atarken izlerden geç', max: 1 },
};
const PERK_IDS = Object.keys(PERKS) as PerkId[];
const PLAY_LAYOUT: ControlLayout = {
  key: 'zoom',
  arena: 'zoomies',
  buttons: [
    { id: 'l', label: '◀ SOL', side: 'left', color: '#2a6cff' },
    { id: 'boost', label: '💨 DASH', side: 'center', color: '#ff3fa4' },
    { id: 'r', label: '▶ SAĞ', side: 'right', color: '#2a6cff' },
  ],
};

interface Rider {
  info: PlayerInfo;
  color: string;
  perks: Perks;
  score: number;
  wins: number;
  lastPts: number;
  prev: Record<string, boolean>;
  offer: PerkId[];
  picked: PerkId | null;
}

interface Bot {
  cool: number;
  release: boolean;
  pickAt: number;
  wander: number;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

export class Zoomies implements MiniGame {
  id = META.id;
  title = META.title;
  rule = META.rule;
  controlsLegend = ['Kendi motorunu telefonundan izle', 'SOL · SAĞ : 90° dön', 'Dash: kısa süre hızlan', 'İze ya da duvara çarpan elenir'];
  layout = PLAY_LAYOUT;

  private ctx!: GameContext;
  private rng!: Rng;
  private sim!: ZoomSim;
  private riders = new Map<string, Rider>();
  private phase: 'ready' | 'count' | 'play' | 'over' | 'perk' | 'done' = 'ready';
  private round = 0;
  private phaseT = 0;
  private endT = 0;
  private lastCount = -1;
  private streamT = 0;
  private winner: string | null = null;
  /** Tur başına her meme olayı en fazla 1 kez (birini-dusurme, kendi-izine, son-iki, daralma); her turda tekrar çalabilir */
  private memeUsed = new Set<string>();
  private bots = new Map<string, Bot>();
  private hints = new HintThrottle(0.5);

  private world!: ZoomWorld;
  private camera = new THREE.PerspectiveCamera(34, 16 / 9, 1, 3000);
  private camBase = new THREE.Vector3();
  private camHalf = 0;
  /** skor listesinin sağ kenarı (px) ve kameranın kullandığı sol boşluk */
  private hudRight = 0;
  private camL = -1;
  private camW = 0;
  private shake = new Shake();
  private hud!: { root: HTMLElement; top: HTMLElement; list: HTMLElement; count: HTMLElement; callout: HTMLElement; panel: HTMLElement };
  private hudT = 0;
  private calloutT = 0;

  /** Bu turda kontroller ters (5 turda 3., 3 turda 2.); tek turda yok */
  private reversedRound: number;

  constructor(private rounds = 5) {
    this.reversedRound = rounds > 1 ? Math.floor(rounds / 2) + 1 : 0;
  }

  isAvailable(ctx: Pick<GameContext, 'players'>) {
    return ctx.players.length >= 1;
  }

  async init(ctx: GameContext) {
    this.ctx = ctx;
    this.rng = makeRng(ctx.seed);
    const n = ctx.players.length;
    this.sim = new ZoomSim(Math.round(26 + 2.6 * Math.max(2, n)));
    const H = this.sim.H;
    this.world = new ZoomWorld(H, { mode: 'tv', bikeScale: Math.max(1.4, H / 24), labelScale: Math.max(7, H * 0.3) });
    for (const info of ctx.players) {
      const color = PLAYER_COLORS[info.colorIndex]?.hex ?? '#ffffff';
      this.riders.set(info.id, { info, color, perks: noPerks(), score: 0, wins: 0, lastPts: 0, prev: {}, offer: [], picked: null });
    }
    this.buildHud();
    this.newRound();
    this.phase = 'ready';
    this.fitCamera(this.sim.H, true);
    window.addEventListener('resize', this.onResize);
    ctx.stage.show({ scene: this.world.scene, camera: this.camera, actors: () => this.sim.riders.filter((r) => r.alive) });
    this.updateHud(0, true);
    this.fitCamera(this.sim.H, true); // show() en-boy oranını sıfırlar; skor listesine göre yeniden kur
    for (const p of ctx.players) ctx.setControls(p.id, PLAY_LAYOUT, 'Motorun ekranında: hep ileri gider, SOL/SAĞ ile dön');
  }

  start() {
    this.phase = 'count';
    this.phaseT = 0;
    this.lastCount = -1;
  }

  // ------------------------------------------------------------ tur akışı
  private newRound() {
    this.round++;
    this.winner = null;
    this.memeUsed.clear();
    this.grinding.clear();
    const perks = new Map([...this.riders.entries()].map(([id, r]) => [id, r.perks]));
    this.sim.spawn([...this.riders.keys()], perks, this.rng);
    for (const r of this.riders.values()) r.prev = {};
    this.world.newRound(this.round);
    this.place(0);
    if (this.reversed) this.callout('TERS TUR! SOL SAĞ yer değiştirdi');
  }

  /** Turların yarısından sonraki ilk tur: SOL sağa, SAĞ sola döndürür */
  private get reversed() {
    return this.round === this.reversedRound;
  }

  /** Ters turda basılan düğmenin gerçek yönü */
  private dir(button: 'l' | 'r'): -1 | 1 {
    const d = button === 'l' ? -1 : 1;
    return this.reversed ? (-d as -1 | 1) : d;
  }

  private endRound() {
    const pts = roundPoints(this.sim.riders);
    const alive = this.sim.riders.filter((r) => r.alive);
    const lastDead = [...this.sim.riders].filter((r) => !r.alive).sort((a, b) => b.diedAt - a.diedAt);
    this.winner = alive.length === 1 ? alive[0]!.id : alive.length === 0 && lastDead.length && (lastDead.length < 2 || lastDead[0]!.diedAt > lastDead[1]!.diedAt) ? lastDead[0]!.id : null;
    for (const [id, p] of pts) {
      const r = this.riders.get(id)!;
      r.score += p;
      r.lastPts = p;
    }
    if (this.winner) this.riders.get(this.winner)!.wins++;
    this.phase = 'over';
    this.phaseT = 0;
    const w = this.winner ? this.riders.get(this.winner) : null;
    this.callout(w ? `${w.info.name} turu aldı!` : 'Berabere!');
    if (w) this.ctx.sfx.fanfare();
    this.renderPanel();
    this.updateHud(0, true);
    this.sendSnap();
  }

  private startPerks() {
    this.phase = 'perk';
    this.phaseT = 0;
    for (const r of this.riders.values()) {
      const pool = PERK_IDS.filter((p) => r.perks[p] < PERKS[p].max);
      r.offer = this.rng.shuffle([...pool]).slice(0, 3);
      r.picked = null;
      if (!r.offer.length) {
        r.picked = 'turbo';
        this.ctx.setControls(r.info.id, { buttons: [], locked: 'Bütün güçler sende!' });
        continue;
      }
      this.ctx.setControls(r.info.id, {
        key: `zoom-perk-${this.round}`,
        grid: true,
        buttons: r.offer.map((p, k) => ({ id: `p${k}`, label: `${PERKS[p].icon} ${PERKS[p].name}\n${PERKS[p].desc}`, side: 'left' as const, color: ['#7a3cff', '#ff3fa4', '#1f9bd6'][k] })),
      }, `Tur ${this.round + 1} için bir güç seç (${T.perkTime} sn)`);
    }
    this.renderPanel();
  }

  private pickPerk(r: Rider, k: number) {
    if (this.phase !== 'perk' || r.picked) return;
    const p = r.offer[k];
    if (!p) return;
    r.picked = p;
    r.perks[p]++;
    this.ctx.setControls(r.info.id, { buttons: [], locked: `${PERKS[p].icon} ${PERKS[p].name}\n${PERKS[p].desc}\n\nDiğerleri seçiyor…` });
    this.ctx.sfx.pickup();
    this.renderPanel();
  }

  private finishPerks() {
    for (const r of this.riders.values()) if (!r.picked && r.offer.length) this.pickPerk(r, this.rng.int(0, r.offer.length - 1));
    for (const p of this.riders.values()) this.ctx.setControls(p.info.id, PLAY_LAYOUT, this.statusHint(p));
    this.hud.panel.innerHTML = '';
    this.newRound();
    this.phase = 'count';
    this.phaseT = 0;
    this.lastCount = -1;
  }

  // ------------------------------------------------------------ girdi
  onInput(playerId: string, input: PlayerInput) {
    const r = this.riders.get(playerId);
    if (!r) return;
    const down = (id: string) => input.buttons[id] === true && !r.prev[id];
    if (this.phase === 'play') {
      if (down('l')) this.sim.turn(playerId, this.dir('l'));
      if (down('r')) this.sim.turn(playerId, this.dir('r'));
      if (down('boost') && this.sim.boost(playerId)) this.ctx.sfx.boost();
    } else if (this.phase === 'perk') {
      for (const k of [0, 1, 2]) if (down(`p${k}`)) this.pickPerk(r, k);
    }
    r.prev = { ...input.buttons };
  }

  update(dt: number) {
    this.phaseT += dt;
    if (this.phase === 'count') {
      const left = T.countdown - this.phaseT;
      const n = Math.ceil(left);
      if (n !== this.lastCount) {
        this.lastCount = n;
        if (n > 0) {
          this.ctx.sfx.beep();
          this.hud.count.innerHTML = `<span>${n}</span>`;
        } else {
          this.ctx.sfx.go();
          this.hud.count.innerHTML = '<span>GAZ!</span>';
          setTimeout(() => this.hud && this.phase !== 'count' && (this.hud.count.innerHTML = ''), 700);
          this.phase = 'play';
          this.phaseT = 0;
        }
      }
    } else if (this.phase === 'play') {
      const n = this.riders.size;
      const alive = this.sim.aliveCount();
      const over = (n >= 2 && alive <= 1) || alive === 0 || this.sim.time >= T.roundCap;
      if (!over) {
        for (const e of this.sim.step(dt)) this.onCrash(e);
        this.checkGrind();
        this.endT = 0;
        // Arena daralmaya başladı · 3+ kişilik turda son iki motor kaldı
        if (this.sim.half < this.sim.H - 0.05) this.meme('daralma');
        if (n >= 3 && this.sim.aliveCount() === 2) this.meme('son-iki');
      } else {
        // Tur bitti: kalan donar, son patlama görünsün diye kısa bekleme
        this.endT += dt;
        if (this.endT > 0.8) this.endRound();
      }
      for (const r of this.riders.values()) this.hints.maybe(r.info.id, this.statusHint(r), (t) => this.ctx.setHint(r.info.id, t));
    } else if (this.phase === 'over') {
      if (this.phaseT >= T.overTime) {
        if (this.round >= this.rounds) {
          this.phase = 'done';
          this.lockAllFinal();
        } else this.startPerks();
      }
    } else if (this.phase === 'perk') {
      const all = [...this.riders.values()].every((r) => r.picked);
      if (all && this.phaseT > 1.2) this.finishPerks();
      else if (this.phaseT >= T.perkTime) this.finishPerks();
      else this.renderPanel(true);
    }
    this.place(dt);
    this.updateCamera(dt);
    this.updateHud(dt);
    this.streamT -= dt;
    if (this.streamT <= 0 && (this.phase === 'ready' || this.phase === 'count' || this.phase === 'play' || this.phase === 'over')) {
      this.streamT = 1 / SNAP_HZ;
      this.sendSnap();
    }
  }

  private onCrash(e: { id: string; by: string | null; x: number; z: number; saved: boolean }) {
    const r = this.riders.get(e.id);
    if (!r) return;
    if (e.saved) {
      this.world.burst(e.x, e.z, '#ffffff', 18);
      this.ctx.sfx.bump();
      this.ctx.setHint(r.info.id, '🛡️ Kalkan seni kurtardı!');
      return;
    }
    this.world.burst(e.x, e.z, r.color, 60);
    this.shake.shake(0.5);
    this.ctx.sfx.hit();
    const by = e.by && e.by !== e.id ? this.riders.get(e.by) : null;
    this.callout(by ? `${by.info.name} izine çarptırdı: ${r.info.name}` : e.by === e.id ? `${r.info.name} kendi izine çarptı` : `${r.info.name} duvara çarptı`);
    if (by) this.meme('birini-dusurme', by.info.id, `${by.info.name} izine çarptırdı: ${r.info.name}`);
    else if (e.by === e.id) this.meme('kendi-izine', r.info.id);
  }

  /** İz dibi hızlanması yeni başlayanlar: ses, telefon ipucu, TV'de (boşsa) kısa duyuru */
  private grinding = new Set<string>();
  private checkGrind() {
    for (const sr of this.sim.riders) {
      if (sr.grinding === this.grinding.has(sr.id)) continue;
      if (!sr.grinding) {
        this.grinding.delete(sr.id);
        continue;
      }
      this.grinding.add(sr.id);
      const r = this.riders.get(sr.id);
      if (!r) continue;
      this.ctx.sfx.boost();
      if (this.calloutT <= 0) this.callout(`${r.info.name} iz dibinde!`);
      // Köşe klibi: başkasının izine yapışmış gidiyor (tur başına 1 kez)
      this.meme('yakin-takip', r.info.id);
    }
  }

  private meme(event: string, pid?: string, note?: string) {
    if (this.memeUsed.has(event)) return;
    this.memeUsed.add(event);
    this.ctx.emit(event, pid, note);
  }

  private statusHint(r: Rider) {
    const sr = this.sim.get(r.info.id);
    const perks = PERK_IDS.filter((p) => r.perks[p] > 0).map((p) => PERKS[p].icon.repeat(r.perks[p])).join(' ');
    if (!sr) return perks;
    if (!sr.alive) return `💥 Elendin · ${r.score} puan`;
    return `${this.reversed ? '🔀 TERS TUR · ' : ''}${sr.grinding ? '⚡ İz dibi: yakın kaldıkça hızlısın · ' : ''}💨 Dash: ${sr.charges}${sr.shields ? ` · 🛡️ ${sr.shields}` : ''}${perks ? ` · ${perks}` : ''}`;
  }

  private lockAllFinal() {
    const sorted = [...this.riders.values()].sort((a, b) => b.score - a.score);
    sorted.forEach((r, i) => this.ctx.setControls(r.info.id, { buttons: [], locked: `Zoomies bitti\n${i + 1}. oldun · ${r.score} puan · ${r.wins} tur` }));
  }

  private sendSnap() {
    const snap: ZoomSnap = {
      g: 'zoomies',
      r: this.round,
      rs: this.rounds,
      rv: this.reversed ? 1 : 0,
      ph: this.phase === 'play' ? 'play' : this.phase === 'over' ? 'over' : 'count',
      cd: this.phase === 'count' ? Math.max(0, T.countdown - this.phaseT) : this.phase === 'ready' ? T.countdown : 0,
      h: r1(this.sim.half),
      H: this.sim.H,
      ts: Math.round(performance.now()),
      w: this.winner ?? undefined,
      p: this.sim.riders.map((sr) => {
        const r = this.riders.get(sr.id)!;
        const solid = this.sim.trailSolid(sr);
        return {
          id: sr.id,
          c: r.color,
          n: r.info.name,
          x: r2(sr.x),
          z: r2(sr.z),
          d: sr.d,
          a: sr.alive ? 1 : 0,
          g: this.sim.isGhost(sr) ? 1 : 0,
          s: r2(this.sim.speedOf(sr)),
          t: sr.turns,
          b: sr.charges,
          o: sr.boostT > 0 ? 1 : 0,
          k: sr.shields,
          gr: sr.grinding ? 2 : sr.alive && sr.grindT > 0 ? 1 : 0,
          tr: solid ? sr.pts.map(r1) : [],
        };
      }),
    };
    this.ctx.stream(snap);
  }

  isFinished() {
    return this.phase === 'done';
  }

  getResult(): MiniGameResult {
    const all = [...this.riders.values()].sort((a, b) => b.score - a.score || b.wins - a.wins);
    const ranking: string[][] = [];
    let prev: string | null = null;
    for (const r of all) {
      const k = `${r.score}/${r.wins}`;
      if (prev === k) ranking[ranking.length - 1]!.push(r.info.id);
      else ranking.push([r.info.id]);
      prev = k;
    }
    const max = Math.max(1, this.rounds * this.riders.size);
    const performance: Record<string, number> = {};
    for (const r of all) performance[r.info.id] = Math.min(100, Math.round((r.score / max) * 100));
    return { ranking, performance, scores: Object.fromEntries(all.map((r) => [r.info.id, r.score])), notes: Object.fromEntries(all.map((r) => [r.info.id, `${this.rounds} turda ${r.score}`])) };
  }

  dispose() {
    window.removeEventListener('resize', this.onResize);
    this.hud?.root.remove();
    this.world?.dispose();
  }

  // ------------------------------------------------------------ geliştirme botu
  devAutopilot(playerId: string, dt: number): PlayerInput {
    let b = this.bots.get(playerId);
    if (!b) {
      b = { cool: 0, release: false, pickAt: 0, wander: this.rng.range(0.2, 0.6) };
      this.bots.set(playerId, b);
    }
    if (b.release) {
      b.release = false;
      return emptyInput();
    }
    const press = (id: string): PlayerInput => {
      b!.release = true;
      return { ...emptyInput(), buttons: { [id]: true } };
    };
    if (this.phase === 'perk') {
      const r = this.riders.get(playerId);
      if (!r || r.picked) return emptyInput();
      if (!b.pickAt) b.pickAt = this.phaseT + this.rng.range(1, 5);
      if (this.phaseT >= b.pickAt) {
        b.pickAt = 0;
        return press(`p${this.rng.int(0, Math.max(0, r.offer.length - 1))}`);
      }
      return emptyInput();
    }
    const sr = this.sim.get(playerId);
    if (this.phase !== 'play' || !sr?.alive) return emptyInput();
    b.cool -= dt;
    if (b.cool > 0 || sr.queue.length) return emptyInput();
    const ahead = this.sim.freeAhead(sr, sr.d);
    const look = 3 + this.sim.speedOf(sr) * 0.25 + b.wander * 4;
    const left = this.sim.freeAhead(sr, (sr.d + 3) % 4);
    const right = this.sim.freeAhead(sr, (sr.d + 1) % 4);
    if (ahead < look) {
      b.cool = 0.12;
      if (Math.max(left, right) < 1.2) return emptyInput();
      return press(this.reversed === (left > right) ? 'r' : 'l');
    }
    // Ara sıra keyfi dönüş, açık alanda dash
    if (this.rng.next() < dt * b.wander && Math.max(left, right) > 12) {
      b.cool = 0.4;
      return press(this.reversed === (left > right) ? 'r' : 'l');
    }
    if (ahead > 30 && sr.charges > 0 && this.rng.next() < dt * 0.15) return press('boost');
    return emptyInput();
  }

  // ------------------------------------------------------------ çizim
  /** Simülasyonu ortak 3B dünyaya yansıt (telefonlar aynı dünyayı arkadan görür) */
  private place(dt: number) {
    const list: WorldRider[] = [];
    for (const r of this.riders.values()) {
      const sr = this.sim.get(r.info.id);
      if (!sr) continue;
      const solid = this.sim.trailSolid(sr);
      // Ölünce iz söner, sonra kalkar
      const fade = !solid ? 0 : sr.alive ? 1 : 0.3 + 0.7 * Math.max(0, 1 - (this.sim.time - sr.diedAt) / Z.clearAfter);
      list.push({
        id: sr.id,
        color: r.color,
        name: r.info.name,
        x: sr.x,
        z: sr.z,
        d: sr.d,
        alive: sr.alive,
        ghost: this.sim.isGhost(sr),
        boost: sr.boostT > 0 || sr.grinding,
        trail: solid ? sr.pts : [],
        fade,
      });
    }
    this.world.setArena(this.sim.half);
    this.world.update(list, dt);
  }

  /**
   * Hafif köşeden, yukarıdan. Arena, soldaki skor listesinin SAĞINDAKİ boş alana sığdırılır ve oraya
   * ortalanır (setViewOffset ile görüntü merkezi kaydırılır); uç köşeler biraz taşabilir.
   */
  private fitCamera(half: number, snap = false) {
    const W = window.innerWidth;
    const Hs = window.innerHeight;
    const wantL = Math.max(0, Math.min(W * 0.32, this.hudRight + 14));
    if (!snap && Math.abs(half - this.camHalf) < 0.05 && Math.abs(wantL - this.camL) < 1 && this.camW === W) return;
    this.camHalf = snap ? half : this.camHalf + (half - this.camHalf) * 0.08;
    this.camL = snap || this.camL < 0 ? wantL : this.camL + (wantL - this.camL) * 0.15;
    this.camW = W;
    const Wv = Math.max(100, W - this.camL);
    const h = Math.max(this.camHalf + 2, Z.minHalf + 4);
    const elev = THREE.MathUtils.degToRad(T.camElev);
    const az = THREE.MathUtils.degToRad(T.camAzim);
    const dir = new THREE.Vector3(-Math.cos(elev) * Math.sin(az), Math.sin(elev), Math.cos(elev) * Math.cos(az)).normalize();
    const target = new THREE.Vector3(0, 0, h * 0.04);
    this.camera.clearViewOffset();
    this.camera.aspect = Wv / Hs;
    this.camera.updateProjectionMatrix();
    const pts = [
      [-h, 0, -h], [h, 0, -h], [-h, 0, h], [h, 0, h], [-h, 2, -h], [h, 2, -h],
    ].map(([x, y, z]) => new THREE.Vector3(x, y, z));
    let d = h * 2.5;
    for (let i = 0; i < 8; i++) {
      this.camera.position.copy(target).addScaledVector(dir, d);
      this.camera.lookAt(target);
      this.camera.updateMatrixWorld();
      let m = 0;
      for (const p of pts) {
        const v = p.clone().project(this.camera);
        m = Math.max(m, Math.abs(v.x) / T.fitX, Math.abs(v.y) / T.fitY);
      }
      d *= m;
    }
    this.camera.position.copy(target).addScaledVector(dir, d);
    this.camera.lookAt(target);
    this.camBase.copy(this.camera.position);
    // Görünen pencere: sanal görüntünün solundan camL kadar fazlası (skor listesinin altı)
    this.camera.setViewOffset(Wv, Hs, -this.camL, 0, W, Hs);
  }

  private updateCamera(dt: number) {
    // Arena daraldıkça kamera yaklaşır; skor listesi genişleyince arena kayar
    this.fitCamera(this.sim.half);
    this.camera.position.copy(this.camBase);
    this.shake.apply(this.camera, dt);
  }

  private onResize = () => this.fitCamera(this.camHalf || this.sim.H, true);

  // ------------------------------------------------------------ HUD
  private buildHud() {
    const root = document.createElement('div');
    root.className = 'race-hud zoom-hud';
    root.innerHTML = '<div class="timer"></div><div class="pos"></div><div class="count"></div><div class="callout"></div><div class="zpanel"></div>';
    this.ctx.hud.append(root);
    this.hud = {
      root,
      top: root.querySelector('.timer')!,
      list: root.querySelector('.pos')!,
      count: root.querySelector('.count')!,
      callout: root.querySelector('.callout')!,
      panel: root.querySelector('.zpanel')!,
    };
    this.hud.callout.style.display = 'none';
  }

  private callout(text: string) {
    this.hud.callout.textContent = text;
    this.hud.callout.style.display = 'block';
    this.hud.callout.style.animation = 'none';
    void this.hud.callout.offsetWidth;
    this.hud.callout.style.animation = '';
    this.calloutT = 2;
  }

  private updateHud(dt: number, force = false) {
    this.calloutT -= dt;
    if (this.calloutT <= 0) this.hud.callout.style.display = 'none';
    this.hudT -= dt;
    if (this.hudT > 0 && !force) return;
    this.hudT = 0.2;
    const alive = this.sim.aliveCount();
    this.hud.top.textContent = this.phase === 'perk'
      ? `Güç seçimi · Tur ${this.round + 1}/${this.rounds} geliyor${this.round + 1 === this.reversedRound ? ' · ters kontrol turu!' : ''}`
      : `Tur ${this.round}/${this.rounds} · ${alive} canlı${this.reversed ? ' · TERS KONTROL' : ''}`;
    this.hud.top.classList.toggle('warn', this.sim.half < this.sim.H - 0.05 && this.phase === 'play');
    const rows = [...this.riders.values()]
      .sort((a, b) => b.score - a.score || b.wins - a.wins)
      .map((r) => {
        const sr = this.sim.get(r.info.id);
        const dead = this.phase === 'play' && sr && !sr.alive;
        const perks = PERK_IDS.filter((p) => r.perks[p] > 0).map((p) => PERKS[p].icon + (r.perks[p] > 1 ? r.perks[p] : '')).join('');
        const gain = this.phase === 'over' && r.lastPts ? ` <em>+${r.lastPts}</em>` : '';
        return `<div class="${dead ? 'gone' : ''}">${avatarSvg(r.info)}<span>${esc(r.info.name)}</span><b>${r.score}</b>${gain}<span class="it">${perks}</span></div>`;
      });
    this.hud.list.innerHTML = rows.join('');
    this.hudRight = this.hud.list.getBoundingClientRect().right;
  }

  private panelKey = '';
  private renderPanel(onlyIfChanged = false) {
    if (this.phase !== 'perk') {
      if (this.phase !== 'over') this.hud.panel.innerHTML = '';
      return;
    }
    const left = Math.max(0, Math.ceil(T.perkTime - this.phaseT));
    const rows = [...this.riders.values()].map((r) => `<div class="${r.picked ? 'ok' : ''}">${avatarSvg(r.info)}<span>${esc(r.info.name)}</span><b>${r.picked ? `${PERKS[r.picked].icon} ${PERKS[r.picked].name}` : ''}</b></div>`);
    const html = `<h2>Güç seç! <small>${left}</small></h2><p>Telefonundan bir güç seç: bir sonraki turlarda seninle.</p><div class="zrows">${rows.join('')}</div>`;
    if (onlyIfChanged && html === this.panelKey) return;
    this.panelKey = html;
    this.hud.panel.innerHTML = html;
  }
}
