import * as THREE from 'three';
import { PLAYER_COLORS } from '../../../shared/constants';
import { emptyInput, type PlayerInfo, type PlayerInput } from '../../../shared/protocol';
import { Character, sharedResources, spreadLabels } from '../../../shared/characters';
import { makeRng, type Rng } from '../../../shared/rng';
import { halo, Kit, sign } from '../../../shared/kit';
import { disposeTree, withShadow } from '../../../shared/world';
import { Bursts, HintThrottle, Shake, emojiSprite } from '../../fx';
import type { GameContext, MiniGame, MiniGameResult } from '../types';
import { Climber } from './climb';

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
  eventEvery: [7, 10] as const,
  eventTime: 3,
  /** Güvenlik: önce uyarı, sonra bakış (sn). Bakarken adım atan yakalanır */
  guardWarn: 1.3,
  guardWatch: 2.4,
  /** Güvenlik varken merdivenin hız çarpanı: durmak elemesin */
  guardSpeed: 0.2,
  guardDrop: 0.09,
  guardStun: 1.1,
  /** İndirim çılgınlığında merdiven hızı çarpanı */
  saleSpeed: 1.9,
  /** Valizin üstünden temiz atlayana küçük ödül */
  jumpBonus: 0.02,
  /** Yakalananların bu kadarı kargo: öndeki rakibe fazladan valiz yollar */
  cargoChance: 0.3,
  /** Alışveriş poşeti: yakalayana sprint (her adım çift) */
  bagEvery: [2.5, 4.5] as const,
  sprintTime: 2.5,
  /** Tek kişi kalınca bu kadar sonra biter */
  lastStandingGrace: 2,
};
const T = ESCALATOR_TUNING;

type EventKind = 'blackout' | 'sale' | 'rain' | 'guard';
/** Her turun ilk olayı başka: üç tur birbirine benzemesin (kullanıcı, Aralık 23) */
const FIRST_EVENT: EventKind[] = ['guard', 'rain', 'sale', 'blackout'];
const EVENT_TEXT: Record<EventKind, { long: string; short: string }> = {
  blackout: { long: '⚡ ELEKTRİK KESİLDİ! Merdiven durdu — KOŞ!', short: '⚡ Merdiven durdu' },
  sale: { long: '🔥 İNDİRİM ÇILGINLIĞI! Merdiven hızlandı!', short: '🔥 Hızlandı' },
  rain: { long: '🧳 VALİZ YAĞMURU! Hep birlikte ⬆️ ZIPLA!', short: '🧳 Valiz yağmuru' },
  guard: { long: 'Güvenlik geliyor… DURMAYA HAZIRLAN!', short: 'Güvenlik' },
};

const ANGLE = 0.55;
const LEN = 30;
const LANE_W = 4.2;
/** TV'den okunsun diye karakterler büyük */
const CHAR_SCALE = 1.85;
const U = new THREE.Vector3(0, Math.sin(ANGLE), -Math.cos(ANGLE)); // merdiven yukarı yönü
const N = new THREE.Vector3(0, Math.cos(ANGLE), Math.sin(ANGLE)); // yüzey normali

interface Runner {
  info: PlayerInfo;
  lane: number;
  char: Character;
  climb: Climber;
  /** Ekranda görünen yükseklik: her adımda p'ye yumuşak yetişir */
  shown: number;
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
  /** Valiz için zıpladı: havadayken merdiven onu taşımaz */
  clean: boolean;
}

const WARN_UP = new THREE.Vector3(0, 7.2, 0);

interface Suitcase { mesh: THREE.Object3D; lane: number; p: number; cleared?: boolean }
interface Bot { next: number; rate: number; foot: 'l' | 'r'; release: boolean; jumped: Set<Suitcase> }

const SUIT_GEO = new THREE.BoxGeometry(2.3, 1.6, 1.1);
const STRAP_GEO = new THREE.BoxGeometry(0.22, 1.68, 1.18);
const HANDLE_GEO = new THREE.TorusGeometry(0.36, 0.09, 6, 12, Math.PI);
const TRIM = new THREE.MeshLambertMaterial({ color: '#3a2a35' });

/** Bir basamağın eğim boyunca boyu */
const PITCH = 1.5;
const HALL = { wall: '#8c2f3f', wall2: '#a83d4d', cream: '#ffe9c4', floor: '#d9b98a' };

const PACKS = [['#e0203a', '#fff3d9'], ['#fff3d9', '#e0203a'], ['#ffc93c', '#8c2f3f'], ['#2f7a4e', '#ffc93c']] as const;
/** Sırttaki hediye paketi: tırmanırken seyirci sırtları görür, hareket ve yön oradan okunur */
function giftPack(i: number): THREE.Group {
  const [box, ribbon] = PACKS[i % PACKS.length]!;
  const kit = new Kit();
  kit.mat('box', box, 0, 0, 0, 0.78, 0.7, 0.42).mat('box', ribbon, 0, 0, 0, 0.16, 0.72, 0.44).mat('box', ribbon, 0, 0, 0, 0.8, 0.14, 0.44);
  for (const s of [-1, 1]) kit.mat('ball', ribbon, s * 0.15, 0.42, 0, 0.28, 0.17, 0.17, { rz: s * 0.5 });
  const g = kit.build();
  g.position.set(0, 0.86, -0.86);
  return g;
}

export class ReverseEscalator implements MiniGame {
  id = META.id;
  title = META.title;
  rule = META.rule;
  controlsLegend = ['[SOL] [SAĞ] *sırayla* bas, aynı ayak tökezletir', 'Valiz gelince [ZIPLA]: *yer kaybetmezsin*', 'Güvenlik bakarken *DUR*, basan yakalanır'];
  /** Kullanıcı isteği (Aralık 17): zıplama ayrı düğme — SOL · ZIPLA · SAĞ */
  layout = {
    buttons: [
      { id: 'l', label: 'SOL', side: 'left' as const, color: '#5cd6f7' },
      { id: 'jump', label: 'ZIPLA', side: 'center' as const, color: '#ff6fb5' },
      { id: 'r', label: 'SAĞ', side: 'right' as const, color: '#ffdc85' },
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
  /** Bütün basamaklar tek grup: grup eğim boyunca bir basamak boyu kayıp başa döner */
  private steps = new THREE.Group();
  private scroll = 0;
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
  private bags: { sprite: THREE.Sprite; lane: number; p: number; cargo: boolean }[] = [];
  private deck: EventKind[] = [];
  private guard: Character | null = null;
  private guardLook = 0;
  private wasWatching = false;
  /** Bu bakışta yakalananlar */
  private caught = new Set<string>();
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
      char.body.add(giftPack(lane));
      // Yan yana isimler çakışırsa spreadLabels birini yukarı kaldırır
      const crowded = ctx.players.length > 5;
      char.setLabelScale(crowded ? 0.82 : 0.95);
      char.setLabelHeight(3);
      this.scene.add(char.root);
      const warn = new THREE.Sprite(this.warnMat);
      warn.scale.set(2.6, 2.6, 1);
      warn.visible = false;
      this.scene.add(warn);
      this.runners.set(info.id, {
        info, lane, char, climb: new Climber(char, 0), shown: T.startP, p: T.startP, lastFoot: null, stumble: 0, air: 0,
        prev: { l: false, r: false }, prevJump: false, out: false, outTime: 0, fall: 0, runRate: 0, warn, warned: false, sprint: 0, clean: false,
      });
      this.laneTimers[lane] = T.suitcaseFrom + this.rng.range(0, 4);
    });
    // Güvenlik: üst katın kenarında, kepli
    const guard = new Character({ id: 'guvenlik', name: 'Güvenlik', colorIndex: 11, hat: 1, ready: true, connected: true, fake: true, admin: false } as PlayerInfo, false);
    guard.root.scale.setScalar(3.2);
    guard.root.position.set(0, LEN * U.y, LEN * U.z - 2.2);
    guard.root.visible = false;
    this.guard = guard;
    this.scene.add(guard.root);
    this.placeAll(0);
    this.buildHud();
    this.fitCamera();
    window.addEventListener('resize', this.onResize);
    ctx.stage.show({ scene: this.scene, camera: this.camera, actors: () => [...this.runners.values()].filter((r) => !r.out).map((r) => r.char.root.position) });
    for (const p of ctx.players) ctx.setHint(p.id, 'Sırayla SOL-SAĞ! Valiz gelince ZIPLA');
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
      r.clean = this.threat(r);
      r.climb.jump(r.clean);
      this.ctx.sfx.jump();
    }
    if (lDown) this.step(r, 'l');
    if (rDown) this.step(r, 'r');
  }

  /** Güvenlik şu an merdivene bakıyor mu */
  private get watching() {
    return this.event?.kind === 'guard' && this.event.t <= T.guardWatch;
  }

  private catchRunner(r: Runner) {
    if (this.caught.has(r.info.id)) return;
    this.caught.add(r.info.id);
    r.p -= T.guardDrop;
    r.stumble = T.guardStun;
    r.lastFoot = null;
    r.climb.stumble('hit');
    this.ctx.sfx.sample('vizt', { vol: 0.5 });
    this.news(`${r.info.name} güvenliğe yakalandı`);
    if (r.p < 0) this.eliminate(r);
  }

  /** Sırayla SOL-SAĞ: doğru sıra adım attırır, aynı ayak tökezletir */
  private step(r: Runner, foot: 'l' | 'r') {
    if (r.air > 0 || r.stumble > 0) return;
    if (this.watching) return this.catchRunner(r);
    if (r.lastFoot === foot) {
      r.stumble = T.stumbleTime;
      r.lastFoot = null;
      r.climb.stumble('trip');
      this.ctx.sfx.bump();
      return;
    }
    r.lastFoot = foot;
    r.climb.step(foot === 'l' ? 0 : 1);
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
    const kind = this.event?.kind;
    const mult = kind === 'blackout' ? 0 : kind === 'sale' ? T.saleSpeed : kind === 'guard' ? T.guardSpeed : 1;
    const speed = (T.speedStart + T.speedGain * this.time) * mult;
    this.scroll = (this.scroll + speed * dt * LEN) % PITCH;
    this.steps.position.copy(U).multiplyScalar(-this.scroll);

    for (const r of this.runners.values()) {
      if (r.out) continue;
      r.stumble = Math.max(0, r.stumble - dt);
      r.air = Math.max(0, r.air - dt);
      r.runRate = Math.max(0, r.runRate - dt * 1.5);
      r.sprint = Math.max(0, r.sprint - dt);
      // Valiz için zıplayan yer kaybetmez: sona doğru doğru zıplayış bile geri düşürüyordu (kullanıcı, Aralık 23)
      if (r.air <= 0) r.clean = false;
      if (!r.clean) r.p -= speed * dt;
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
    this.guard?.dispose();
    const keep = sharedResources();
    [SUIT_GEO, STRAP_GEO, HANDLE_GEO, TRIM].forEach((k) => keep.add(k));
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
    if (b.next > 0 || (this.watching && this.rng.next() < 0.97)) return emptyInput();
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
    this.news(`${r.info.name} düştü!`);
    this.ctx.markDone(r.info.id, `Düştün! ${place}. oldun`);
  }

  private updateSuitcases(dt: number, speed: number) {
    for (let lane = 0; lane < this.lanes; lane++) {
      const runner = [...this.runners.values()].find((r) => r.lane === lane);
      if (!runner || runner.out || this.time < T.suitcaseFrom) continue;
      if (this.event?.kind === 'guard') continue; // dur derken valizle zorlamak haksızlık
      this.laneTimers[lane]! -= dt;
      if (this.laneTimers[lane]! <= 0) {
        const hurry = Math.max(0.5, 1 - this.time / 120);
        this.laneTimers[lane] = this.rng.range(T.suitcaseEvery[0], T.suitcaseEvery[1]) * hurry;
        const mesh = this.makeSuitcase();
        this.scene.add(mesh);
        this.suitcases.push({ mesh, lane, p: 1.0 });
      }
    }
    for (let k = this.suitcases.length - 1; k >= 0; k--) {
      const s = this.suitcases[k]!;
      s.p -= (speed + T.suitcaseExtraSpeed) * dt;
      const pos = this.surface(s.p, s.lane).addScaledVector(N, 0.95);
      s.mesh.position.copy(pos);
      s.mesh.rotation.set(-ANGLE + Math.sin(this.time * 8 + k) * 0.15, 0, Math.sin(this.time * 5 + k) * 0.1);
      const r = [...this.runners.values()].find((x) => x.lane === s.lane && !x.out);
      let gone = s.p < -0.05;
      if (r && Math.abs(s.p - r.p) < 0.025) {
        if (r.air <= 0) {
          r.p -= T.suitcaseHitDrop;
          r.stumble = T.stumbleTime;
          r.climb.stumble('hit');
          this.ctx.sfx.bump();
          this.bursts.emit(this.surface(r.p, r.lane).addScaledVector(N, 2), '#ffd84a', 30, 10);
          this.shake.shake(0.6);
          if (r.p < 0) this.eliminate(r);
          gone = true;
        } else if (r.clean && !s.cleared) {
          s.cleared = true;
          r.p = Math.min(T.maxP, r.p + T.jumpBonus);
        }
      }
      if (gone) {
        this.scene.remove(s.mesh);
        this.suitcases.splice(k, 1);
      }
    }
  }

  /** Bu şeritte valiz yaklaşıyor mu */
  private threat(r: Runner) {
    return this.suitcases.some((sc) => sc.lane === r.lane && sc.p > r.p - 0.02 && sc.p - r.p < T.warnDistance);
  }

  private placeAll(dt: number) {
    this.moveGuard(dt);
    const alone = this.runners.size > 1 && [...this.runners.values()].filter((o) => !o.out).length === 1;
    const v = new THREE.Vector3();
    for (const r of this.runners.values()) {
      const root = r.char.root;
      if (r.out) {
        r.fall += dt;
        // Dipten hediye yığınına doğru küçük bir sıçrayışla düşer
        this.surface(0, r.lane, v);
        v.y += r.fall * 9 - r.fall * r.fall * 17;
        v.z += r.fall * 5;
        root.position.copy(v);
        r.climb.fall(dt);
        root.visible = r.fall < 1.1;
        r.warn.visible = false;
        continue;
      }
      // Valiz yaklaşıyor mu? Karakterin üstünde ⚠️, telefonda ZIPLA. Değilse canlı durum.
      const threat = this.threat(r);
      r.warn.visible = threat && Math.floor(performance.now() / 150) % 2 === 0;
      if (this.phase === 'play') {
        const urgent = threat !== r.warned;
        r.warned = threat;
        const place = [...this.runners.values()].filter((o) => !o.out && o.p > r.p).length + 1;
        const status = this.watching ? 'DUR! BASMA!' : this.event?.kind === 'guard' ? 'Güvenlik geliyor, DURMAYA HAZIRLAN' : threat
          ? '⚠️ VALİZ GELİYOR — ZIPLA!'
          : `📈 %${Math.round((r.p / T.maxP) * 100)} · ${place}. sıradasın${r.sprint > 0 ? ' · 🛍️ SPRINT!' : ''}${this.event ? ` · ${EVENT_TEXT[this.event.kind].short}` : ''}`;
        this.ctx.setAlarm?.(r.info.id, this.watching ? 'DUR! BASMA!' : null);
        this.hints.maybe(r.info.id, status, (t) => this.ctx.setHint(r.info.id, t), urgent || this.watching !== this.wasWatching);
      }
      r.shown += (r.p - r.shown) * Math.min(1, dt * 18);
      this.surface(r.shown, r.lane, v);
      const jump = r.air > 0 ? Math.sin((1 - r.air / T.jumpTime) * Math.PI) * T.jumpHeight : 0;
      root.position.copy(v).addScaledVector(N, jump);
      root.position.y += 0.42;
      r.warn.position.copy(root.position).add(WARN_UP);
      const playing = this.phase === 'play' || this.phase === 'done';
      const resting = r.runRate < 0.04 && r.air <= 0 && r.stumble <= 0;
      const cheer = playing && alone && resting;
      // Tırmanırken merdivenin tepesine bakar (sırtı seyirciye); geri sayımda ve zaferde seyirciye döner
      const inward = this.laneX(r.lane) > 0 ? -1 : 1;
      r.climb.update(dt, {
        rate: r.runRate,
        air: r.air > 0 ? 1 - r.air / T.jumpTime : null,
        stumble: r.stumble > 0 ? 1 - r.stumble / T.stumbleTime : null,
        sprint: r.sprint > 0,
        panic: playing ? Math.max(0, Math.min(1, (0.16 - r.p) / 0.12)) : 0,
        alert: threat,
        cheer,
        yaw: inward * (!playing || cheer ? 0.15 : Math.PI),
      });
      if (r.climb.landed && playing) this.bursts.emit(root.position.clone(), '#e8ecff', 10, 5);
    }
    this.wasWatching = this.watching;
    spreadLabels([...this.runners.values()].filter((r) => !r.out).map((r) => r.char), this.camera, dt, 3);
  }

  /** Olaylar: elektrik kesintisi, indirim çılgınlığı, valiz yağmuru */
  private updateEvents(dt: number) {
    if (this.event) {
      const before = this.watching;
      this.event.t -= dt;
      if (this.watching && !before) {
        this.callout('DUR! KIPIRDAMA!', 'dur');
        this.ctx.sfx.siren();
      }
      if (this.event.t <= 0) this.event = null;
      return;
    }
    this.nextEvent -= dt;
    if (this.nextEvent > 0 || this.time > T.duration - 5) return;
    this.nextEvent = this.rng.range(T.eventEvery[0], T.eventEvery[1]);
    // Hepsi görülmeden aynı olay tekrar gelmez
    if (!this.deck.length) {
      const first = FIRST_EVENT[((this.ctx.round ?? 1) - 1) % FIRST_EVENT.length]!;
      this.deck = this.rng.shuffle([...FIRST_EVENT]);
      if (this.time < 15) this.deck = [first, ...this.deck.filter((k) => k !== first)];
    }
    const kind = this.deck.shift()!;
    this.event = { kind, t: kind === 'guard' ? T.guardWarn + T.guardWatch : T.eventTime };
    this.caught.clear();
    this.callout(EVENT_TEXT[kind].long);
    if (kind === 'blackout') this.ctx.emit('kacin', undefined, 'Elektrikler kesildi, kaçın!');
    if (kind === 'guard') this.ctx.sfx.whoosh();
    else this.ctx.sfx.fanfare();
    if (kind === 'rain') {
      for (const r of this.runners.values()) {
        if (r.out) continue;
        const mesh = this.makeSuitcase();
        this.scene.add(mesh);
        this.suitcases.push({ mesh, lane: r.lane, p: 1.0 });
      }
    }
  }

  /** Üst katta sırtı dönük durur, bakış anında merdivene döner */
  private moveGuard(dt: number) {
    const g = this.guard;
    if (!g) return;
    g.root.visible = this.event?.kind === 'guard';
    this.guardLook += ((this.watching ? 1 : 0) - this.guardLook) * Math.min(1, dt * 12);
    g.root.rotation.y = Math.PI * (1 - this.guardLook);
    if (g.root.visible) g.animate(dt, this.watching ? 0.05 : 0.5);
  }

  /** Kargo: en öndeki rakibin şeridine valiz */
  private sendCargo(from: Runner) {
    const target = [...this.runners.values()].filter((r) => !r.out && r !== from).sort((a, b) => b.p - a.p)[0];
    if (!target) return;
    const mesh = this.makeSuitcase();
    this.scene.add(mesh);
    this.suitcases.push({ mesh, lane: target.lane, p: 1.0 });
    this.news(`${from.info.name} valiz yolladı: ${target.info.name}`);
  }

  /** Alışveriş poşetleri: yakalayan 2,5 sn sprint atar. Kargo: öndekine valiz yollar */
  private updateBags(dt: number, speed: number) {
    this.nextBag -= dt;
    if (this.nextBag <= 0) {
      this.nextBag = this.rng.range(T.bagEvery[0], T.bagEvery[1]);
      const alive = [...this.runners.values()].filter((r) => !r.out);
      if (alive.length) {
        const cargo = this.runners.size > 1 && this.rng.next() < T.cargoChance;
        const sprite = emojiSprite(cargo ? '📦' : '🛍️', 2.4);
        this.scene.add(sprite);
        this.bags.push({ sprite, lane: this.rng.pick(alive).lane, p: 1.0, cargo });
      }
    }
    for (let k = this.bags.length - 1; k >= 0; k--) {
      const b = this.bags[k]!;
      b.p -= (speed + 0.05) * dt;
      b.sprite.position.copy(this.surface(b.p, b.lane)).addScaledVector(N, 1.6 + Math.sin(this.time * 6 + k) * 0.2);
      const r = [...this.runners.values()].find((x) => x.lane === b.lane && !x.out);
      let gone = b.p < -0.05;
      if (r && Math.abs(b.p - r.p) < 0.035) {
        if (b.cargo) this.sendCargo(r);
        else r.sprint = T.sprintTime;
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

  /** Kamera merdivenin önünde, biraz yukarıda. Bütün şeritler dipten tepeye ekrana sığana kadar geri çekilir. */
  private fitCamera() {
    const cam = this.camera;
    cam.aspect = window.innerWidth / Math.max(1, window.innerHeight);
    cam.updateProjectionMatrix();
    const half = (Math.max(this.lanes, 5) * LANE_W) / 2 + 1.2;
    const center = new THREE.Vector3().addScaledVector(U, LEN * 0.47).setY(LEN * 0.47 * U.y + 1.5);
    const corners = [-half, half].flatMap((x) => [new THREE.Vector3(x, -1.5, 1), new THREE.Vector3(x, 0, 0).addScaledVector(U, LEN * T.maxP + 5).add(new THREE.Vector3(0, 4.5, 0))]);
    const dir = new THREE.Vector3(0, 0.5, 1).normalize();
    const v = new THREE.Vector3();
    for (let dist = 26; dist < 160; dist += 1) {
      cam.position.copy(center).addScaledVector(dir, dist);
      cam.lookAt(center);
      cam.updateMatrixWorld();
      if (corners.every((c) => {
        v.copy(c).project(cam);
        return Math.abs(v.x) < 0.95 && v.y > -0.97 && v.y < 0.9;
      })) break;
    }
    this.camBase.copy(cam.position);
  }

  private makeSuitcase(): THREE.Object3D {
    const g = new THREE.Group();
    const box = new THREE.Mesh(SUIT_GEO, this.rng.pick(this.suitMats));
    const handle = new THREE.Mesh(HANDLE_GEO, TRIM);
    handle.position.y = 0.8;
    g.add(box, handle);
    for (const x of [-0.65, 0.65]) {
      const strap = new THREE.Mesh(STRAP_GEO, TRIM);
      strap.position.x = x;
      g.add(strap);
    }
    g.traverse((o) => (o.castShadow = true));
    return g;
  }

  /** Yılbaşı alışverişindeki AVM: aşağıda hediye yığını, yukarıda çıkış katı, iki yanda vitrinler */
  private buildScene() {
    const s = this.scene;
    s.background = new THREE.Color('#4a1624');
    s.fog = new THREE.Fog('#4a1624', 70, 210);
    s.add(new THREE.HemisphereLight('#fff0dc', '#7a4a58', 2.1));
    const lamp = withShadow(new THREE.DirectionalLight('#fff3df', 2.1), 42);
    lamp.position.set(-22, 52, 34);
    lamp.target.position.set(0, 7, -12);
    s.add(lamp, lamp.target);

    const halfW = (this.lanes * LANE_W) / 2;
    const topY = LEN * U.y;
    const topZ = LEN * U.z;

    // ---- Basamaklar
    const stepKit = new Kit();
    const rise = PITCH * U.y;
    const run = -PITCH * U.z;
    const n = Math.ceil(LEN / PITCH) + 2;
    for (let lane = 0; lane < this.lanes; lane++) {
      const x = this.laneX(lane);
      for (let i = 0; i < n; i++) {
        const y = i * rise;
        const z = -i * run;
        stepKit.mat('box', i % 2 ? '#6d7391' : '#777e9e', x, y - rise / 2 + 0.3, z, LANE_W - 0.55, rise, run);
        for (let k = 0; k < 5; k++) stepKit.mat('box', '#4d5270', x + (k - 2) * 0.68, y + 0.31, z, 0.12, 0.04, run * 0.92);
        stepKit.mat('box', '#ffc93c', x, y + 0.3, z + run / 2 - 0.04, LANE_W - 0.55, 0.1, 0.14);
      }
    }
    this.steps.add(stepKit.build());
    s.add(this.steps);

    // ---- Küpeşteler: cam yan, siyah kauçuk bant
    const kit = new Kit();
    const mid = new THREE.Vector3().addScaledVector(U, LEN / 2);
    for (let k = 0; k <= this.lanes; k++) {
      const x = this.laneX(k - 0.5);
      kit.mat('box', '#c9cede', x, mid.y + 0.15, mid.z, 0.42, 0.9, LEN + 1.5, { rx: ANGLE });
      kit.mat('box', '#2d2536', x, mid.y + 1.95, mid.z, 0.42, 0.24, LEN + 1.8, { rx: ANGLE });
      kit.mat('ball', '#2d2536', x, 1.75, 0.95, 0.75).mat('ball', '#2d2536', x, topY + 2.1, topZ - 0.8, 0.75);
    }
    const glass = new THREE.InstancedMesh(new THREE.BoxGeometry(0.08, 1.5, LEN), new THREE.MeshBasicMaterial({ color: '#bfe6ff', transparent: true, opacity: 0.28, depthWrite: false }), this.lanes + 1);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), ANGLE);
    for (let k = 0; k <= this.lanes; k++) glass.setMatrixAt(k, new THREE.Matrix4().compose(new THREE.Vector3(this.laneX(k - 0.5), mid.y + 1.1, mid.z), q, new THREE.Vector3(1, 1, 1)));
    s.add(glass);
    // Merdivenin gövdesi (altı)
    kit.mat('box', '#8f95ad', 0, mid.y - 1.6, mid.z, halfW * 2 + 0.8, 1.9, LEN + 1, { rx: ANGLE });

    // ---- Alt kat: zemin ve hediye yığını (düşen buraya düşer)
    kit.mat('box', HALL.floor, 0, -5.4, 4, 200, 1, 60);
    const rng = this.rng;
    const gifts = ['#d81e3a', '#ffc93c', '#1f7a5c', '#3a6bff', '#ff8a1f', '#fff3d9', '#a92a62'];
    for (let i = 0; i < 24 + this.lanes * 7; i++) {
      const gx = rng.range(-halfW - 2, halfW + 2);
      const gz = rng.range(1.5, 7);
      const size = rng.range(1.3, 2.6);
      const gy = -4.9 + size / 2 + rng.range(0, 2.2) * (1 - Math.abs(gz - 4) / 4);
      const ry = rng.range(0, 3);
      const c = rng.pick(gifts);
      kit.mat('box', c, gx, gy, gz, size, size, size, { ry });
      kit.mat('box', c === '#fff3d9' ? '#d81e3a' : '#fff3d9', gx, gy, gz, size * 1.03, size * 1.03, size * 0.18, { ry }).mat('box', c === '#fff3d9' ? '#d81e3a' : '#fff3d9', gx, gy, gz, size * 0.18, size * 1.03, size * 1.03, { ry });
    }

    // ---- Üst kat: çıkış
    kit.mat('box', HALL.cream, 0, topY - 0.6, topZ - 9, 200, 1.2, 17);
    kit.mat('box', '#c98a3a', 0, topY - 0.75, topZ - 0.42, 200, 1.5, 0.2);
    kit.mat('box', HALL.wall, 0, topY + 10, topZ - 17.5, 200, 40, 1);
    const shops: [string, string][] = [['Oyuncak', '#3049a8'], ['Kasa', '#1f7a5c'], ['Çıkış', '#1f7a5c'], ['Pastane', '#a92a62'], ['Terlik', '#b06f12']];
    shops.forEach(([name, color], i) => {
      const x = (i - 2) * 17;
      const z = topZ - 16.9;
      kit.mat('box', HALL.cream, x, topY + 4.2, z, 14.6, 8.6, 0.6).glow('box', i === 2 ? '#d8ffe6' : '#ffdf9e', x, topY + 3, z + 0.35, 12.6, 5.6, 0.2);
      for (let k = 0; k < 9; k++) kit.mat('box', k % 2 ? '#fff3d9' : color, x - 6.4 + k * 1.6, topY + 6.3, z + 1.3, 1.6, 0.18, 2.4, { rx: 0.4 });
      s.add(sign(name, color, '#fff3d9', 12.4, 2.4, x, topY + 9.1, z + 0.5));
      if (i !== 2) for (let k = 0; k < 4; k++) kit.mat(k % 2 ? 'ball' : 'box', gifts[(i + k) % gifts.length]!, x - 4.2 + k * 2.8, topY + 1.4, z + 0.9, 1.9);
    });

    // ---- Yanlar: çok katlı vitrinler, flamalar, ağaçlar
    const signs: [string, string, string][] = [['İndirim %90', '#ffc93c', '#231530'], ['Son gün!', '#fff3d9', '#d81e3a']];
    for (const side of [-1, 1]) {
      kit.mat('box', HALL.wall2, side * (halfW + 27), 12, -20, 18, 60, 70);
      for (let f = 0; f < 3; f++) {
        const y = -4.9 + f * 10.6;
        kit.mat('box', HALL.cream, side * (halfW + 17.6), y + 10, -14, 1.6, 0.7, 60);
        for (let k = 0; k < 4; k++) kit.glow('box', ['#ffe0a0', '#ffd08a', '#ffeac0'][(f + k) % 3]!, side * (halfW + 17.9), y + 4.4, -34 + k * 13, 0.3, 6.4, 9).mat('box', gifts[(f * 2 + k) % 5]!, side * (halfW + 17), y + 8.4, -34 + k * 13, 2.2, 0.25, 10.4, { rz: side * 0.35 });
      }
      const [text, bg, fg] = signs[side < 0 ? 0 : 1]!;
      const banner = sign(text, bg, fg, 11, 4.4, side * (halfW + 7.2), topY + 3.5, topZ * 0.62, -side * 0.35);
      s.add(banner);
      // Ağaç
      const tx = side * (halfW + 8);
      kit.mat('cyl', '#5a3820', tx, -4, 3, 1.2, 2, 1.2);
      for (let k = 0; k < 4; k++) kit.mat('cone', k % 2 ? '#1f7a50' : '#1a6b46', tx, -1.6 + k * 2.1, 3, 7.4 - k * 1.5, 3.6, 7.4 - k * 1.5);
      for (let k = 0; k < 16; k++) {
        const r = 3.3 - k * 0.17;
        kit.glow('ball', ['#ffc93c', '#ff5a6e', '#7fe0ff'][k % 3]!, tx + Math.sin(k * 1.9) * r, -2.6 + k * 0.5, 3 + Math.cos(k * 1.9) * r, 0.5);
      }
      kit.glow('ball', '#ffd84a', tx, 6.8, 3, 1.1);
      const glow = halo('#ffd84a', 6, 0.7);
      glow.position.set(tx, 6.8, 3);
      s.add(glow);
    }
    // Tavandan sarkan süsler
    for (let k = 0; k < 13; k++) {
      const x = (k - 6) * ((halfW * 2 + 26) / 12);
      const y = topY + 13.5 + (k % 3) * 1.6;
      kit.mat('ball', gifts[k % 5]!, x, y, topZ + 1, 2.1).mat('cyl', '#ffe9c4', x, y + 11, topZ + 1, 0.08, 20, 0.08);
    }
    s.add(kit.build());
    this.suitMats = ['#ff8c1a', '#8a4dff', '#2fb5d8', '#e0486a'].map((col) => new THREE.MeshLambertMaterial({ color: col }));
  }

  private buildHud() {
    const root = document.createElement('div');
    root.className = 'race-hud merdiven-hud';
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

  /** Kişilerin haberi: üst köşede küçük, tırmananları örtmez */
  private news(text: string) {
    if (this.calloutT > 0 && this.hud.callout.classList.contains('big')) return;
    this.callout(text, 'kucuk');
  }

  private callout(text: string, look: 'big' | 'dur' | 'kucuk' = 'big') {
    this.hud.callout.className = `callout${look === 'kucuk' ? '' : ` big ${look}`}`;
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
    this.hud.speed.innerHTML = `<div>Hız ×${(speed / T.speedStart).toFixed(1)}</div><div>Ayakta: ${alive}/${this.runners.size}</div>`;
  }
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
