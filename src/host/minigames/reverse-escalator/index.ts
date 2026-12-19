import * as THREE from 'three';
import { PLAYER_COLORS } from '../../../shared/constants';
import { emptyInput, type PlayerInfo, type PlayerInput } from '../../../shared/protocol';
import { Character, sharedResources } from '../../../shared/characters';
import { makeRng, type Rng } from '../../../shared/rng';
import { disposeTree } from '../../../shared/world';
import { Bursts, HintThrottle, Shake, emojiSprite } from '../../fx';
import type { GameContext, MiniGame, MiniGameResult } from '../types';

export const META = {
  id: 'reverse-escalator',
  title: 'Ters Merdiven',
  rule: 'Aşağı akan merdivende en uzun kalan kazanır.',
  icon: '🛗',
  tags: ['Sabit kamera', 'Ritim'],
};

/** His ayarları: hepsi burada. p = merdivende yükseklik (0 dip, 1 tepe). */
export const ESCALATOR_TUNING = {
  duration: 50,
  startP: 0.55,
  /** Merdivenin aşağı akış hızı (p/sn): başlangıç + zamanla artış */
  speedStart: 0.035,
  speedGain: 0.003,
  /** Doğru sırayla her basış */
  step: 0.022,
  /** Aynı ayağa iki kez basınca tökezleme süresi */
  stumbleTime: 0.7,
  jumpTime: 1.0,
  jumpHeight: 3.4,
  /** Oyuncu bundan yukarı çıkamaz: tepeden gelen valizi önceden görsün */
  maxP: 0.74,
  /** Valiz bu kadar yakınken (p) karakterin üstünde ⚠️ ve telefonda ZIPLA çıkar */
  warnDistance: 0.2,
  /** Valiz */
  suitcaseFrom: 6,
  suitcaseEvery: [5, 9] as const,
  suitcaseExtraSpeed: 0.13,
  suitcaseHitDrop: 0.08,
  /** Olaylar: her biri bu aralıkla, kısa süreli */
  eventEvery: [9, 13] as const,
  eventTime: 3,
  /** İndirim çılgınlığında merdiven hızı çarpanı */
  saleSpeed: 1.9,
  /** Alışveriş poşeti: yakalayana sprint (her adım çift) */
  bagEvery: [2.5, 4.5] as const,
  sprintTime: 2.5,
  /** Tek kişi kalınca bu kadar sonra biter */
  lastStandingGrace: 2,
};
const T = ESCALATOR_TUNING;

type EventKind = 'blackout' | 'sale' | 'rain';
const EVENT_TEXT: Record<EventKind, { long: string; short: string }> = {
  blackout: { long: '⚡ ELEKTRİK KESİLDİ! Merdiven durdu — KOŞ!', short: '⚡ Merdiven durdu' },
  sale: { long: '🔥 İNDİRİM ÇILGINLIĞI! Merdiven hızlandı!', short: '🔥 Hızlandı' },
  rain: { long: '🧳 VALİZ YAĞMURU! Hep birlikte ⬆️ ZIPLA!', short: '🧳 Valiz yağmuru' },
};

const ANGLE = 0.55;
const LEN = 30;
const LANE_W = 4.2;
/** TV'den okunsun diye karakterler büyük */
const CHAR_SCALE = 1.55;
const U = new THREE.Vector3(0, Math.sin(ANGLE), -Math.cos(ANGLE)); // merdiven yukarı yönü
const N = new THREE.Vector3(0, Math.cos(ANGLE), Math.sin(ANGLE)); // yüzey normali

interface Runner {
  info: PlayerInfo;
  lane: number;
  char: Character;
  p: number;
  lastFoot: 'l' | 'r' | null;
  stumble: number;
  air: number;
  prev: { l: boolean; r: boolean };
  prevJump: boolean;
  out: boolean;
  outTime: number;
  fall: number;
  runRate: number;
  warn: THREE.Sprite;
  warned: boolean;
  sprint: number;
}

interface Suitcase { mesh: THREE.Mesh; lane: number; p: number }
interface Bot { next: number; rate: number; foot: 'l' | 'r'; release: boolean; jumped: Set<Suitcase> }

const SUIT_GEO = new THREE.BoxGeometry(2.0, 1.4, 0.9);

export class ReverseEscalator implements MiniGame {
  id = META.id;
  title = META.title;
  rule = META.rule;
  controlsLegend = ['👟 SOL · SAĞ 👟 sırayla', '⬆️ ZIPLA ortada', 'Aynı ayak = tökezle'];
  /** Kullanıcı isteği (Aralık 17): zıplama ayrı düğme — SOL · ZIPLA · SAĞ */
  layout = {
    buttons: [
      { id: 'l', label: '👟 SOL', side: 'left' as const, color: '#2f6bff' },
      { id: 'jump', label: '⬆️ ZIPLA', side: 'center' as const, color: '#ffb020' },
      { id: 'r', label: 'SAĞ 👟', side: 'right' as const, color: '#ff3fa4' },
    ],
  };

  private ctx!: GameContext;
  private rng!: Rng;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(38, 16 / 9, 1, 400);
  private runners = new Map<string, Runner>();
  private suitcases: Suitcase[] = [];
  private laneTimers: number[] = [];
  private lanes = 0;
  private stepTex: THREE.CanvasTexture | null = null;
  private suitMats: THREE.Material[] = [];
  private warnMat = new THREE.SpriteMaterial({ map: emojiTexture('⚠️'), depthTest: false });
  private bots = new Map<string, Bot>();
  private time = 0;
  private phase: 'ready' | 'countdown' | 'play' | 'done' = 'ready';
  private countdown = 3;
  private lastCount = -1;
  private graceT = -1;
  private hud!: { root: HTMLElement; timer: HTMLElement; count: HTMLElement; callout: HTMLElement; speed: HTMLElement };
  private calloutT = 0;
  private onResize = () => this.fitCamera();
  private bursts = new Bursts(0.6, 18);
  private shake = new Shake();
  private camBase = new THREE.Vector3();
  private hints = new HintThrottle(0.7);
  private event: { kind: EventKind; t: number } | null = null;
  private nextEvent: number = T.eventEvery[0];
  private bags: { sprite: THREE.Sprite; lane: number; p: number }[] = [];
  private nextBag: number = T.bagEvery[0];

  isAvailable(ctx: Pick<GameContext, 'players'>) {
    return ctx.players.length >= 1;
  }

  async init(ctx: GameContext) {
    this.ctx = ctx;
    this.rng = makeRng(ctx.seed);
    this.lanes = ctx.players.length;
    this.buildScene();
    this.scene.add(this.bursts.points);
    const order = this.rng.shuffle([...ctx.players]);
    order.forEach((info, lane) => {
      const char = new Character(info);
      char.root.scale.setScalar(CHAR_SCALE);
      this.scene.add(char.root);
      const warn = new THREE.Sprite(this.warnMat);
      warn.scale.set(2.6, 2.6, 1);
      warn.visible = false;
      this.scene.add(warn);
      this.runners.set(info.id, {
        info, lane, char, p: T.startP, lastFoot: null, stumble: 0, air: 0,
        prev: { l: false, r: false }, prevJump: false, out: false, outTime: 0, fall: 0, runRate: 0, warn, warned: false, sprint: 0,
      });
      this.laneTimers[lane] = T.suitcaseFrom + this.rng.range(0, 4);
    });
    this.placeAll(0);
    this.buildHud();
    this.fitCamera();
    window.addEventListener('resize', this.onResize);
    ctx.stage.show({ scene: this.scene, camera: this.camera });
    for (const p of ctx.players) ctx.setHint(p.id, 'Sırayla SOL-SAĞ! Valiz gelince ⬆️ ZIPLA');
  }

  start() {
    this.phase = 'countdown';
  }

  onInput(playerId: string, input: PlayerInput) {
    const r = this.runners.get(playerId);
    if (!r || r.out) return;
    const l = input.buttons.l === true;
    const rr = input.buttons.r === true;
    const j = input.buttons.jump === true;
    const lDown = l && !r.prev.l;
    const rDown = rr && !r.prev.r;
    const jDown = j && !r.prevJump;
    r.prev = { l, r: rr };
    r.prevJump = j;
    if (this.phase !== 'play') return;
    if (jDown && r.air <= 0 && r.stumble <= 0) {
      r.air = T.jumpTime;
      this.ctx.sfx.jump();
    }
    if (lDown) this.step(r, 'l');
    if (rDown) this.step(r, 'r');
  }

  /** Sırayla SOL-SAĞ: doğru sıra adım attırır, aynı ayak tökezletir */
  private step(r: Runner, foot: 'l' | 'r') {
    if (r.air > 0 || r.stumble > 0) return;
    if (r.lastFoot === foot) {
      r.stumble = T.stumbleTime;
      r.lastFoot = null;
      return;
    }
    r.lastFoot = foot;
    r.p = Math.min(T.maxP, r.p + T.step * (r.sprint > 0 ? 2 : 1));
    r.runRate = Math.min(1, r.runRate + 0.18);
  }

  update(dt: number) {
    if (this.phase === 'countdown') {
      this.countdown -= dt;
      const n = Math.ceil(this.countdown);
      if (n !== this.lastCount) {
        this.lastCount = n;
        if (n > 0) {
          this.ctx.sfx.beep();
          this.hud.count.innerHTML = `<span>${n}</span>`;
        } else {
          this.ctx.sfx.go();
          this.hud.count.innerHTML = '<span>KOŞ!</span>';
          this.phase = 'play';
          setTimeout(() => this.hud && (this.hud.count.innerHTML = ''), 700);
        }
      }
      this.placeAll(dt);
      return;
    }
    if (this.phase !== 'play') {
      this.placeAll(dt);
      return;
    }
    this.time += dt;
    this.updateEvents(dt);
    const mult = this.event?.kind === 'blackout' ? 0 : this.event?.kind === 'sale' ? T.saleSpeed : 1;
    const speed = (T.speedStart + T.speedGain * this.time) * mult;
    if (this.stepTex) this.stepTex.offset.y -= speed * dt * 12;

    for (const r of this.runners.values()) {
      if (r.out) continue;
      r.stumble = Math.max(0, r.stumble - dt);
      r.air = Math.max(0, r.air - dt);
      r.runRate = Math.max(0, r.runRate - dt * 1.5);
      r.sprint = Math.max(0, r.sprint - dt);
      r.p -= speed * dt;
      if (r.p < 0) this.eliminate(r);
    }
    this.updateSuitcases(dt, speed);
    this.updateBags(dt, speed);
    this.bursts.update(dt);
    this.camera.position.copy(this.camBase);
    this.shake.apply(this.camera, dt);

    const alive = [...this.runners.values()].filter((r) => !r.out);
    if (this.time >= T.duration || alive.length === 0) this.phase = 'done';
    else if (this.runners.size >= 2 && alive.length <= 1) {
      if (this.graceT < 0) this.graceT = T.lastStandingGrace;
      this.graceT -= dt;
      if (this.graceT <= 0) this.phase = 'done';
    }
    this.placeAll(dt);
    this.updateHud(dt, speed);
  }

  isFinished() {
    return this.phase === 'done';
  }

  getResult(): MiniGameResult {
    const all = [...this.runners.values()];
    const alive = all.filter((r) => !r.out).sort((a, b) => b.p - a.p);
    const out = all.filter((r) => r.out).sort((a, b) => b.outTime - a.outTime);
    const ranking: string[][] = [];
    const group = (list: Runner[], key: (r: Runner) => number, eps: number) => {
      let prev: number | null = null;
      for (const r of list) {
        const k = key(r);
        if (prev !== null && Math.abs(prev - k) <= eps) ranking[ranking.length - 1]!.push(r.info.id);
        else ranking.push([r.info.id]);
        prev = k;
      }
    };
    group(alive, (r) => r.p, 0.0005);
    group(out, (r) => r.outTime, 0.01);
    const performance: Record<string, number> = {};
    for (const r of all) performance[r.info.id] = r.out ? Math.round((r.outTime / T.duration) * 100) : 100;
    return { ranking, performance };
  }

  dispose() {
    window.removeEventListener('resize', this.onResize);
    for (const r of this.runners.values()) r.char.dispose();
    const keep = sharedResources();
    keep.add(SUIT_GEO);
    disposeTree(this.scene, keep);
    this.suitMats.forEach((m) => m.dispose());
    this.bursts.dispose();
    for (const b of this.bags) b.sprite.material.dispose();
    this.warnMat.map?.dispose();
    this.warnMat.dispose();
    this.scene.clear();
    this.hud?.root.remove();
    this.ctx?.stage.show(null);
  }

  devAutopilot(playerId: string, dt: number): PlayerInput {
    const r = this.runners.get(playerId);
    if (!r || r.out || this.phase !== 'play') return emptyInput();
    let b = this.bots.get(playerId);
    if (!b) {
      b = { next: 0, rate: this.rng.range(6, 9.5), foot: 'l', release: false, jumped: new Set() };
      this.bots.set(playerId, b);
    }
    if (b.release) {
      b.release = false;
      return emptyInput();
    }
    // Valiz yaklaşıyorsa zıpla
    const threat = this.suitcases.find((s) => s.lane === r.lane && s.p > r.p && s.p - r.p < 0.09 && !b!.jumped.has(s));
    if (threat && r.air <= 0) {
      b.jumped.add(threat);
      if (this.rng.next() < 0.8) {
        b.release = true;
        return { stick: { x: 0, y: 0 }, buttons: { jump: true } };
      }
    }
    b.next -= dt;
    if (b.next > 0) return emptyInput();
    b.next = 1 / (b.rate * (1 - Math.min(0.35, this.time / 200)));
    const mistake = this.rng.next() < 0.03;
    if (!mistake) b.foot = b.foot === 'l' ? 'r' : 'l';
    b.release = true;
    return { stick: { x: 0, y: 0 }, buttons: { [b.foot]: true } };
  }

  // ------------------------------------------------------------
  private laneX(lane: number) {
    return (lane - (this.lanes - 1) / 2) * LANE_W;
  }

  private surface(p: number, lane: number, out = new THREE.Vector3()) {
    return out.set(this.laneX(lane), 0, 0).addScaledVector(U, p * LEN);
  }

  private eliminate(r: Runner) {
    this.bursts.emit(this.surface(0, r.lane).addScaledVector(N, 1), PLAYER_COLORS[r.info.colorIndex]?.hex ?? '#fff', 40, 12);
    this.shake.shake(0.8);
    r.out = true;
    r.outTime = this.time;
    r.p = 0;
    this.ctx.sfx.hit();
    const place = [...this.runners.values()].filter((o) => !o.out).length + 1;
    this.callout(`💀 ${r.info.name} düştü!`);
    this.ctx.markDone(r.info.id, `Düştün! ${place}. oldun 💀`);
  }

  private updateSuitcases(dt: number, speed: number) {
    for (let lane = 0; lane < this.lanes; lane++) {
      const runner = [...this.runners.values()].find((r) => r.lane === lane);
      if (!runner || runner.out || this.time < T.suitcaseFrom) continue;
      this.laneTimers[lane]! -= dt;
      if (this.laneTimers[lane]! <= 0) {
        const hurry = Math.max(0.5, 1 - this.time / 120);
        this.laneTimers[lane] = this.rng.range(T.suitcaseEvery[0], T.suitcaseEvery[1]) * hurry;
        const mesh = new THREE.Mesh(SUIT_GEO, this.rng.pick(this.suitMats));
        this.scene.add(mesh);
        this.suitcases.push({ mesh, lane, p: 1.0 });
      }
    }
    for (let k = this.suitcases.length - 1; k >= 0; k--) {
      const s = this.suitcases[k]!;
      s.p -= (speed + T.suitcaseExtraSpeed) * dt;
      const pos = this.surface(s.p, s.lane).addScaledVector(N, 0.7);
      s.mesh.position.copy(pos);
      s.mesh.rotation.set(-ANGLE + Math.sin(this.time * 8 + k) * 0.15, 0, Math.sin(this.time * 5 + k) * 0.1);
      const r = [...this.runners.values()].find((x) => x.lane === s.lane && !x.out);
      let gone = s.p < -0.05;
      if (r && Math.abs(s.p - r.p) < 0.025) {
        if (r.air <= 0) {
          r.p -= T.suitcaseHitDrop;
          r.stumble = T.stumbleTime;
          this.ctx.sfx.bump();
          this.bursts.emit(this.surface(r.p, r.lane).addScaledVector(N, 2), '#ffd84a', 30, 10);
          this.shake.shake(0.6);
          if (r.p < 0) this.eliminate(r);
          gone = true;
        }
      }
      if (gone) {
        this.scene.remove(s.mesh);
        this.suitcases.splice(k, 1);
      }
    }
  }

  private placeAll(dt: number) {
    const v = new THREE.Vector3();
    for (const r of this.runners.values()) {
      const root = r.char.root;
      if (r.out) {
        r.fall += dt;
        this.surface(0, r.lane, v).addScaledVector(U, -r.fall * 6);
        v.y -= r.fall * r.fall * 12;
        root.position.copy(v);
        root.rotation.x = r.fall * 6;
        root.visible = r.fall < 2;
        r.warn.visible = false;
        root.scale.setScalar(CHAR_SCALE);
        continue;
      }
      // Valiz yaklaşıyor mu? Karakterin üstünde ⚠️, telefonda ZIPLA. Değilse canlı durum.
      const threat = this.suitcases.some((sc) => sc.lane === r.lane && sc.p > r.p - 0.02 && sc.p - r.p < T.warnDistance);
      r.warn.visible = threat && Math.floor(performance.now() / 150) % 2 === 0;
      if (this.phase === 'play') {
        const urgent = threat !== r.warned;
        r.warned = threat;
        const place = [...this.runners.values()].filter((o) => !o.out && o.p > r.p).length + 1;
        const status = threat
          ? '⚠️ VALİZ GELİYOR — ZIPLA!'
          : `📈 %${Math.round((r.p / T.maxP) * 100)} · ${place}. sıradasın${r.sprint > 0 ? ' · 🛍️ SPRINT!' : ''}${this.event ? ` · ${EVENT_TEXT[this.event.kind].short}` : ''}`;
        this.hints.maybe(r.info.id, status, (t) => this.ctx.setHint(r.info.id, t), urgent);
      }
      this.surface(r.p, r.lane, v);
      const jump = r.air > 0 ? Math.sin((1 - r.air / T.jumpTime) * Math.PI) * T.jumpHeight : 0;
      root.position.copy(v).addScaledVector(N, 0.2 + jump);
      r.warn.position.copy(root.position).addScaledVector(N, 5.6);
      root.rotation.set(0, Math.PI * 0.82, r.stumble > 0 ? Math.sin(r.stumble * 30) * 0.35 : 0);
      r.char.animate(dt, r.stumble > 0 ? 0.1 : Math.max(0.15, r.runRate), r.air > 0);
    }
  }

  /** Olaylar: elektrik kesintisi, indirim çılgınlığı, valiz yağmuru */
  private updateEvents(dt: number) {
    if (this.event) {
      this.event.t -= dt;
      if (this.event.t <= 0) this.event = null;
      return;
    }
    this.nextEvent -= dt;
    if (this.nextEvent > 0 || this.time > T.duration - 4) return;
    this.nextEvent = this.rng.range(T.eventEvery[0], T.eventEvery[1]);
    const kind = this.rng.pick<EventKind>(['blackout', 'sale', 'rain']);
    this.event = { kind, t: T.eventTime };
    this.callout(EVENT_TEXT[kind].long);
    if (kind === 'blackout') this.ctx.emit('kacin', undefined, '⚡ Elektrikler kesildi, kaçın!');
    this.ctx.sfx.fanfare();
    if (kind === 'rain') {
      for (const r of this.runners.values()) {
        if (r.out) continue;
        const mesh = new THREE.Mesh(SUIT_GEO, this.rng.pick(this.suitMats));
        this.scene.add(mesh);
        this.suitcases.push({ mesh, lane: r.lane, p: 1.0 });
      }
    }
  }

  /** Alışveriş poşetleri: yakalayan 2,5 sn sprint atar */
  private updateBags(dt: number, speed: number) {
    this.nextBag -= dt;
    if (this.nextBag <= 0) {
      this.nextBag = this.rng.range(T.bagEvery[0], T.bagEvery[1]);
      const alive = [...this.runners.values()].filter((r) => !r.out);
      if (alive.length) {
        const sprite = emojiSprite('🛍️', 2.4);
        this.scene.add(sprite);
        this.bags.push({ sprite, lane: this.rng.pick(alive).lane, p: 1.0 });
      }
    }
    for (let k = this.bags.length - 1; k >= 0; k--) {
      const b = this.bags[k]!;
      b.p -= (speed + 0.05) * dt;
      b.sprite.position.copy(this.surface(b.p, b.lane)).addScaledVector(N, 1.6 + Math.sin(this.time * 6 + k) * 0.2);
      const r = [...this.runners.values()].find((x) => x.lane === b.lane && !x.out);
      let gone = b.p < -0.05;
      if (r && Math.abs(b.p - r.p) < 0.035) {
        r.sprint = T.sprintTime;
        this.bursts.emit(b.sprite.position.clone(), '#ff3fa4', 26, 8);
        this.ctx.sfx.pickup();
        gone = true;
      }
      if (gone) {
        this.scene.remove(b.sprite);
        b.sprite.material.dispose();
        this.bags.splice(k, 1);
      }
    }
  }

  private fitCamera() {
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    const half = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const w = Math.max(this.lanes, 4) * LANE_W + 8;
    const h = LEN + 8;
    const dist = Math.max(h / 2 / Math.tan(half), w / 2 / (Math.tan(half) * aspect));
    const center = this.surface(0.5, (this.lanes - 1) / 2).setX(0);
    this.camera.up.copy(U);
    // biraz aşağıdan bak: merdiven 3B görünsün
    this.camera.position.copy(center).addScaledVector(N, dist * 0.92).addScaledVector(U, -dist * 0.38);
    this.camera.lookAt(center.clone().addScaledVector(U, 1));
    this.camBase.copy(this.camera.position);
  }

  private buildScene() {
    const s = this.scene;
    s.background = new THREE.Color('#160a2e');
    s.add(new THREE.HemisphereLight('#c8b8ff', '#20102a', 1.4));
    const sun = new THREE.DirectionalLight('#ffffff', 1.4);
    sun.position.copy(N).multiplyScalar(30).add(new THREE.Vector3(10, 10, 0));
    s.add(sun);

    // Kayan basamak dokusu
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const g = c.getContext('2d')!;
    g.fillStyle = '#3a3f5c';
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#272a40';
    for (let y = 0; y < 64; y += 16) g.fillRect(0, y, 64, 5);
    g.fillStyle = '#5a6088';
    for (let x = 2; x < 64; x += 6) g.fillRect(x, 0, 2, 64);
    this.stepTex = new THREE.CanvasTexture(c);
    this.stepTex.wrapS = this.stepTex.wrapT = THREE.RepeatWrapping;
    this.stepTex.repeat.set(1, LEN / 2.2);
    const stepMat = new THREE.MeshStandardMaterial({ map: this.stepTex, metalness: 0.5, roughness: 0.5 });
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), N);
    const laneGeo = new THREE.BoxGeometry(LANE_W - 0.5, 0.3, LEN);
    const railGeo = new THREE.BoxGeometry(0.35, 0.9, LEN + 1);
    const neon = ['#ff3fa4', '#23d5ff'];
    for (let lane = 0; lane < this.lanes; lane++) {
      const m = new THREE.Mesh(laneGeo, stepMat);
      m.quaternion.copy(quat);
      m.position.copy(this.surface(0.5, lane)).addScaledVector(N, -0.15);
      s.add(m);
    }
    for (let k = 0; k <= this.lanes; k++) {
      const rail = new THREE.Mesh(railGeo, new THREE.MeshBasicMaterial({ color: neon[k % 2] }));
      rail.quaternion.copy(quat);
      rail.position.copy(this.surface(0.5, k - 0.5)).addScaledVector(N, 0.3);
      s.add(rail);
    }
    // Tepe: ÇIKIŞ
    const top = this.surface(1, (this.lanes - 1) / 2).setX(0);
    const landing = new THREE.Mesh(new THREE.BoxGeometry(this.lanes * LANE_W + 6, 0.6, 8), new THREE.MeshStandardMaterial({ color: '#2b2f4a' }));
    landing.position.copy(top).add(new THREE.Vector3(0, -0.3, -4));
    s.add(landing);
    s.add(signMesh('ÇIKIŞ ⬆', '#5dff8a', 16, 3.2, top.clone().add(new THREE.Vector3(0, 6, -6))));
    // Dip: tehlike
    const pit = new THREE.Mesh(new THREE.BoxGeometry(this.lanes * LANE_W + 6, 0.5, 10), new THREE.MeshBasicMaterial({ color: '#ff2040' }));
    pit.position.set(0, -6, 6);
    s.add(pit);
    s.add(signMesh('⚠ DÜŞME ⚠', '#ff2040', 14, 2.6, new THREE.Vector3(0, -2.5, 5)));
    // AVM duvarı ve neon tabelalar
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(400, 200), new THREE.MeshLambertMaterial({ color: '#1d1238' }));
    wall.position.copy(this.surface(0.5, 0).setX(0)).addScaledVector(N, -25);
    wall.quaternion.copy(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), N));
    s.add(wall);
    const signs: [string, string][] = [['İNDİRİM %90', '#ffd84a'], ['YILBAŞI AVM', '#ff3fa4'], ['SON GÜN!', '#23d5ff'], ['KASA ➜', '#5dff8a']];
    signs.forEach(([t, col], i) => {
      const side = i % 2 ? 1 : -1;
      const p = this.surface(0.25 + (i >> 1) * 0.45, 0).setX(side * (this.lanes * LANE_W / 2 + 12)).addScaledVector(N, -2);
      const m = signMesh(t, col, 14, 3, p);
      m.quaternion.copy(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), N));
      m.up.copy(U);
      s.add(m);
    });
    this.suitMats = ['#ff8c1a', '#8a4dff', '#ffd600', '#00c48c'].map((col) => new THREE.MeshStandardMaterial({ color: col, roughness: 0.4 }));
  }

  private buildHud() {
    const root = document.createElement('div');
    root.className = 'race-hud';
    root.innerHTML = '<div class="timer"></div><div class="pos"></div><div class="count"></div><div class="callout"></div>';
    this.ctx.hud.append(root);
    this.hud = {
      root,
      timer: root.querySelector('.timer')!,
      speed: root.querySelector('.pos')!,
      count: root.querySelector('.count')!,
      callout: root.querySelector('.callout')!,
    };
    this.hud.callout.style.display = 'none';
    this.hud.timer.textContent = String(T.duration);
  }

  private callout(text: string) {
    this.hud.callout.textContent = text;
    this.hud.callout.style.display = 'block';
    this.calloutT = 2;
  }

  private updateHud(dt: number, speed: number) {
    this.calloutT -= dt;
    if (this.calloutT <= 0) this.hud.callout.style.display = 'none';
    const left = Math.max(0, T.duration - this.time);
    this.hud.timer.textContent = String(Math.ceil(left));
    this.hud.timer.classList.toggle('warn', left <= 10);
    const alive = [...this.runners.values()].filter((r) => !r.out).length;
    this.hud.speed.innerHTML = `<div>⚡ Hız ×${(speed / T.speedStart).toFixed(1)}</div><div>🧍 Ayakta: ${alive}/${this.runners.size}</div>`;
    void PLAYER_COLORS;
  }
}

function signMesh(text: string, color: string, w: number, h: number, pos: THREE.Vector3): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = Math.round((512 * h) / w);
  const g = c.getContext('2d')!;
  g.fillStyle = '#0b0620';
  g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = color;
  g.lineWidth = 8;
  g.strokeRect(6, 6, c.width - 12, c.height - 12);
  g.font = `900 ${Math.round(c.height * 0.55)}px system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = color;
  g.shadowColor = color;
  g.shadowBlur = 20;
  g.fillText(text, c.width / 2, c.height / 2 + 4);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex }));
  m.position.copy(pos);
  return m;
}

function emojiTexture(emoji: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.font = '100px system-ui, "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(emoji, 64, 70);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
