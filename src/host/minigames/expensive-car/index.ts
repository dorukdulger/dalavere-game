import { avatarSvg } from '../../../shared/avatar';
import * as THREE from 'three';
import { PLAYER_COLORS } from '../../../shared/constants';
import { emptyInput, type ControlLayout, type PlayerInfo, type PlayerInput } from '../../../shared/protocol';
import { Character, makeLabel, sharedResources } from '../../../shared/characters';
import { makeRng, type Rng } from '../../../shared/rng';
import { disposeTree, type Snowfall } from '../../../shared/world';
import { themeParticles } from '../../../shared/expensive-car/decor';
import { SKID_GEO, SkidMarks } from '../../../shared/expensive-car/skid';
import { THEMES, THEME_STORE_KEY, isNightTheme, isThemeId, raceTheme, themeScene, type ThemeChoice, type ThemeId } from '../../../shared/expensive-car/themes';
import { Bursts, HintThrottle, Shake } from '../../fx';
import { SunShadow, markShadows } from '../../sun-shadow';
import type { GameContext, MiniGame, MiniGameResult } from '../types';
import { animateCar, animateItemFx, applyItemFx, carSharedResources, makeCarModel, type CarModel } from '../../../shared/expensive-car/car-model';
import { PROP_GEO, animateCourse, createCourse, makeBallMaterial, makeIceMaterial, makeZabitaMesh, type Course } from '../../../shared/expensive-car/course';
import { DRIFT_COLORS, NO_DRIFT, NO_ITEM_FX, addBoost, airHeight, roadHalfAt, driftLevel, isImmune, isWrongWay, spinAngle, stepMotion, steerOf, type Motion } from '../../../shared/expensive-car/physics';
import { ITEM_FORCE_KEY, ITEM_HELP, ITEM_NAMES, ITEM_USES, isItemId, rollItem, type ItemId } from '../../../shared/expensive-car/items';
import { allItemIcons, itemIconHtml } from '../../../shared/expensive-car/icons';
import { CAR_SNAP_HZ, r2, r3, type CarSnap } from '../../../shared/expensive-car/snap';
import { STEP, type Track } from '../../../shared/expensive-car/track';
import { CAR_TUNING as T } from '../../../shared/expensive-car/tuning';

/** Lobide / test panelinde seçilen pist (yoksa rastgele) */
function readThemeChoice(): ThemeChoice {
  try {
    const v = localStorage.getItem(THEME_STORE_KEY);
    return isThemeId(v) ? v : 'rastgele';
  } catch {
    return 'rastgele';
  }
}

/** Test panelinde zorlanan eşya (yalnız ?debug açıkken ve sekme kapanana kadar: kalıcı saklanınca unutuluyor, hep aynı eşya çıkıyordu) */
function readForcedItem(): ItemId | null {
  try {
    if (!new URLSearchParams(location.search).has('debug')) return null;
    const v = sessionStorage.getItem(ITEM_FORCE_KEY);
    return isItemId(v) ? v : null;
  } catch {
    return null;
  }
}

/** Bir arabaya isabet türü: ball kartopu, ice buz, ram tos, bump nazar/metrobüs çarpması, blast zabıta, shock elektrik */
type HitKind = 'ball' | 'ice' | 'ram' | 'bump' | 'blast' | 'shock' | 'pothole';

interface Car extends Motion {
  info: PlayerInfo;
  model: CarModel;
  driver: Character;
  label: THREE.Sprite;
  /** son direksiyon −1..1 (telefondaki tahmin ve gövde yatışı için) */
  steer: number;
  /** TOS eşyası aktifken: rakibe çarpınca onu yoldan çıkarır */
  ramT: number;
  ghostT: number;
  item: ItemId | null;
  /** Eşyanın kalan kullanımı (3'lü Purna) */
  uses: number;
  /** Son iki eşyası (hemen tekrar gelmesin) */
  lastItems: ItemId[];
  /** Eşya ruleti dönüyor (kalan sn): bu sırada GÜÇ çalışmaz */
  rollT: number;
  /** önceki karede driftte miydi (drift sesi bir kez) */
  wasDrift: boolean;
  finished: boolean;
  finishTime: number;
  input: PlayerInput;
  prevPower: boolean;
  /** Geri sayımda GÜÇ'e basıldığında kalan süre (roket start) */
  startPress: number | null;
  /** Kalkış sonucu (telefonda yazı): 1 roket, −1 boğuldu */
  startFx: number;
  /** Rüzgârlıkta geçen süre */
  draftT: number;
  /** Ters yönde geçen süre */
  wwT: number;
}

interface Box { mesh: THREE.Mesh; x: number; z: number; respawn: number }
interface Ice { mesh: THREE.Mesh; x: number; z: number; owner: string; arm: number; life: number }
/** Güdümlü kartopu (hedefe kavis çizer) ya da düz kartopu (dümdüz gider, duvardan seker) */
interface Ball {
  mesh: THREE.Mesh;
  from: Car;
  kind: 'homing' | 'straight';
  target: Car | null;
  t: number;
  sx: number;
  sz: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  hint: number;
  bounces: number;
  age: number;
}
interface Zabita { mesh: THREE.Group; from: Car; target: Car | null; x: number; y: number; z: number }
interface BotState { lane: number; laneT: number; usePending: boolean; wobble: number; rocket: boolean }

/** Mini-turbo seviye renkleri: mavi, turuncu, mor */

/** Telefonda kendi arabanın arkasından 3B görüntü; altta SOL · GÜÇ · SAĞ */
const PLAY_LAYOUT: ControlLayout = {
  key: 'car',
  arena: 'expensive-car',
  buttons: [
    { id: 'left', label: '◀ SOL', side: 'left', color: '#2f6bff' },
    { id: 'power', label: '⚡ GÜÇ', side: 'center', color: '#ff3fa4' },
    { id: 'right', label: '▶ SAĞ', side: 'right', color: '#2f6bff' },
  ],
};

export const META = {
  id: 'expensive-car',
  title: 'Pahalı Araba',
  rule: `${T.laps} turu ilk bitiren kazanır.`,
  icon: '🏎️',
  tags: ['Yarış', 'Takip kamerası'],
};

export class ExpensiveCar implements MiniGame {
  id = META.id;
  title = META.title;
  rule = META.rule;
  controlsLegend = ['*Geri sayımda 1 yazınca* [GÜÇ]: roket gibi kalkarsın', '[SOL] [SAĞ] direksiyon, gaz otomatik', '[GÜÇ] kutudan çıkan eşyayı kullanır', `Bozukluk topla: her biri *+%${Math.round(T.coinBonus * 100)} hız*`];
  layout = PLAY_LAYOUT;

  private ctx!: GameContext;
  private rng!: Rng;
  private scene!: THREE.Scene;
  private camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.5, 600);
  private course!: Course;
  private track!: Track;
  /** T.laps tur: bu ilerlemeye ulaşan bitirir */
  private raceLength = 0;
  /** Bu karede en öndekinin ilerlemesi (lastik bant) */
  private leadProgress = 0;
  private cars = new Map<string, Car>();
  private boxes: Box[] = [];
  private ice: Ice[] = [];
  private balls: Ball[] = [];
  private zabitas: Zabita[] = [];
  /** Yoldaki bozuklukların yeniden çıkma süresi (course.coins sırasıyla) */
  private coinRespawn: number[] = [];
  /** Son elektrik kesintisinin zamanı ve TV'deki kararma */
  private lastBlackout = -Infinity;
  private blackoutT = 0;
  private fuzeUsed = false;
  /** Tuzağa düşen araba → yeniden yakalanana dek kalan süre */
  private trapCd = new Map<string, number>();
  /** Güdümlü kartopu (roket) yiyen → kaç kez; 2. roketi yiyene klip (yarışta 1 kez) */
  private rocketHits = new Map<string, number>();
  /** Yarış başına bir kez çalan sürüş meme'leri (mor-turbo, roket-start, ters-yon) */
  private memesUsed = new Set<string>();
  private ramUsed = false;
  private bots = new Map<string, BotState>();
  private snow: Snowfall | null = null;
  private themeId: ThemeId = 'kar';
  private shortcutFound = false;
  private phase: 'preview' | 'countdown' | 'race' | 'done' = 'preview';
  private countdown = T.countdown;
  private lastCount = -1;
  private time = 0;
  private firstFinish: number | null = null;
  private previewS = 0;
  private stopPreview: (() => void) | null = null;
  private stopStream: (() => void) | null = null;
  private streamT = 0;
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private hud!: { root: HTMLElement; timer: HTMLElement; lap: HTMLElement; pos: HTMLElement; count: HTMLElement; callout: HTMLElement };
  /** Liderin son tura girdiği duyuruldu mu */
  private finalLapCalled = false;
  private sun!: SunShadow;
  private minimap: { canvas: HTMLCanvasElement; base: HTMLCanvasElement; map: (x: number, z: number) => [number, number]; dpr: number } | null = null;
  private hudTimer = 0;
  private calloutT = 0;
  private bursts = new Bursts(0.5, 14);
  private skids = new SkidMarks();
  private shake = new Shake();
  private hints = new HintThrottle(0.8);
  private lastItem = new Map<string, string>();
  private leaderId: string | null = null;
  private leaderCooldown = 0;
  private ballMat = makeBallMaterial();
  private iceMat = makeIceMaterial();

  isAvailable(ctx: Pick<GameContext, 'players'>): boolean {
    return ctx.players.length >= 1;
  }

  async init(ctx: GameContext): Promise<void> {
    this.ctx = ctx;
    this.rng = makeRng(ctx.seed);
    // Pist teması: lobideki / test panelindeki ayar, "rastgele" ise tohumdan (Faz C)
    // Seçilmiş pist yalnız Tek Oyun ve Özel Seçim'de geçer; yoksa her yarış başka temada
    const choice = ctx.free ? 'rastgele' : readThemeChoice();
    this.themeId = choice === 'rastgele' ? raceTheme(ctx.firstSeed ?? ctx.seed, ctx.round ?? 1) : choice;
    const theme = THEMES[this.themeId];
    this.scene = themeScene(theme);
    // Parkur aynı tohum + temayla telefonda da birebir kurulur (createCourse)
    this.course = createCourse(ctx.seed, this.themeId);
    this.track = this.course.track;
    this.scene.add(this.course.group);
    this.boxes = this.course.boxes.map((b) => ({ ...b, respawn: 0 }));
    this.coinRespawn = this.course.coins.map(() => 0);
    this.raceLength = T.laps * this.track.length;
    this.buildCars();
    this.buildHud();
    this.drawMinimap();
    // Gölgeler yalnız TV'de: telefon kendi arabasını gölgesiz çizer
    markShadows(this.scene);
    this.sun = new SunShadow(this.scene, 75);
    this.snow = themeParticles(theme, 1500, 70, 40);
    if (this.snow) this.scene.add(this.snow.points);
    this.scene.add(this.bursts.points);
    this.scene.add(this.skids.mesh);
    ctx.stage.show({ scene: this.scene, camera: this.camera, actors: () => this.cars.values() });
    // Tanıtım sırasında pistin üstünden yavaş uçuş.
    this.stopPreview = ctx.stage.addTicker((dt) => {
      if (this.phase !== 'preview') return;
      this.previewS = (this.previewS + dt * 45) % this.track.length;
      const i = this.track.index(this.previewS);
      const j = this.track.index(this.previewS + 60);
      this.camera.position.set(this.track.px[i]! - 25, 32, this.track.pz[i]! - 10);
      this.camera.lookAt(this.track.px[j]!, 0, this.track.pz[j]!);
      this.sun.follow(this.camLook.set(this.track.px[j]!, 0, this.track.pz[j]!));
      this.snow?.update(dt, this.camera.position);
      animateCourse(this.course, dt);
    });
    // Telefonlara canlı durum: tanıtımdan bitişe kadar (her telefon kendi arabasını arkadan çizer)
    this.stopStream = ctx.stage.addTicker((dt) => {
      this.streamT -= dt;
      if (this.streamT > 0) return;
      this.streamT = 1 / CAR_SNAP_HZ;
      this.sendSnap();
    });
    for (const p of ctx.players) ctx.setHint(p.id, 'Kutulara çarp, eşya kap!');
  }

  start(): void {
    this.phase = 'countdown';
    this.stopPreview?.();
    this.stopPreview = null;
    this.updateCamera(1, true);
    const theme = THEMES[this.themeId];
    this.callout(theme.name);
  }

  onInput(playerId: string, input: PlayerInput): void {
    const car = this.cars.get(playerId);
    if (!car) return;
    car.input = input;
    const power = input.buttons.power === true;
    if (power && !car.prevPower) {
      if (this.phase === 'race' && car.rollT <= 0) this.useItem(car);
      else if (this.phase === 'countdown' && car.startPress === null) car.startPress = this.countdown;
    }
    car.prevPower = power;
  }

  update(dt: number): void {
    this.snow?.update(dt, this.camera.position);
    animateCourse(this.course, dt);
    if (this.phase === 'countdown') {
      this.countdown -= dt;
      const n = Math.ceil(this.countdown);
      if (n !== this.lastCount) {
        this.lastCount = n;
        if (n > 0) {
          this.ctx.sfx.beep();
          // Roket start: tam bu anda söylenir, ezberlemek gerekmez
          this.hud.count.innerHTML = `<span>${n}<small>${n === 1 ? 'Şimdi <b class="tus">GÜÇ</b>' : '1\'de <b class="tus">GÜÇ</b>'}</small></span>`;
        } else {
          this.ctx.sfx.go();
          this.hud.count.innerHTML = '<span>BAŞLA!</span>';
          this.phase = 'race';
          this.rocketStarts();
          setTimeout(() => this.hud && (this.hud.count.innerHTML = ''), 700);
        }
      }
      this.updateCamera(dt);
      this.updateHud(dt, true);
      this.drawMinimap();
      return;
    }
    if (this.phase !== 'race') return;
    this.time += dt;
    this.leadProgress = Math.max(...[...this.cars.values()].map((c) => this.progress(c)));
    animateItemFx();
    for (const car of this.cars.values()) this.stepCar(car, dt);
    this.updateDraft(dt);
    this.collide();
    this.updateBoxes(dt);
    this.updateCoins(dt);
    this.updateBalls(dt);
    this.updateZabitas(dt);
    this.updateIce(dt);
    this.updateTraps(dt);
    this.blackoutT = Math.max(0, this.blackoutT - dt);
    this.hud.root.classList.toggle('blackout', this.blackoutT > 0);
    this.updateCamera(dt);
    this.shake.apply(this.camera, dt);
    this.bursts.update(dt);
    this.leaderWatch(dt);
    this.liveHints();
    this.updateHud(dt);
    this.drawMinimap();
    let avg = 0;
    for (const c of this.cars.values()) avg += c.speed;
    this.ctx.sfx.engine(true, Math.min(1, avg / Math.max(1, this.cars.size) / T.maxSpeed));

    const racing = [...this.cars.values()].filter((c) => !c.finished && this.isActive(c));
    if (
      racing.length === 0 ||
      this.time >= T.timeLimit ||
      (this.firstFinish !== null && this.time - this.firstFinish >= T.endAfterFirstFinish)
    ) {
      this.phase = 'done';
      this.ctx.sfx.engine(false);
    }
  }

  isFinished(): boolean {
    return this.phase === 'done';
  }

  getResult(): MiniGameResult {
    const all = [...this.cars.values()];
    const fin = all.filter((c) => c.finished).sort((a, b) => a.finishTime - b.finishTime);
    const rest = all.filter((c) => !c.finished).sort((a, b) => this.progress(b) - this.progress(a));
    const ranking: string[][] = [];
    const pushGrouped = (list: Car[], key: (c: Car) => number, eps: number) => {
      let prev: number | null = null;
      for (const c of list) {
        const k = key(c);
        if (prev !== null && Math.abs(k - prev) <= eps) ranking[ranking.length - 1]!.push(c.info.id);
        else ranking.push([c.info.id]);
        prev = k;
      }
    };
    pushGrouped(fin, (c) => c.finishTime, 0.001);
    pushGrouped(rest, (c) => this.progress(c), 0.01);
    const performance: Record<string, number> = {};
    for (const c of all) performance[c.info.id] = c.finished ? 100 : Math.max(0, Math.min(99, Math.round((this.progress(c) / this.raceLength) * 100)));
    const result: MiniGameResult = { ranking, performance };
    if (fin.length >= 2) result.marginSeconds = Math.round((fin[1]!.finishTime - fin[0]!.finishTime) * 100) / 100;
    return result;
  }

  dispose(): void {
    this.stopPreview?.();
    this.ctx?.sfx.engine(false);
    for (const c of this.cars.values()) {
      c.driver.dispose();
      c.label.material.map?.dispose();
      c.label.material.dispose();
    }
    this.cars.clear();
    this.stopStream?.();
    if (this.scene) {
      const keep = sharedResources();
      for (const r of carSharedResources()) keep.add(r);
      Object.values(PROP_GEO).forEach((g) => keep.add(g));
      keep.add(SKID_GEO);
      this.course?.dispose();
      disposeTree(this.scene, keep);
      this.scene.clear();
    }
    this.snow?.dispose();
    this.bursts.dispose();
    this.ballMat.dispose();
    this.iceMat.dispose();
    this.hud?.root.remove();
    this.ctx?.stage.show(null);
  }

  // ------------------------------------------------------------ geliştirici otopilotu
  devAutopilot(playerId: string, dt: number): PlayerInput {
    const car = this.cars.get(playerId);
    if (!car) return emptyInput();
    let b = this.bots.get(playerId);
    if (!b) {
      b = { lane: this.rng.range(-6, 6), laneT: this.rng.range(2, 5), usePending: false, wobble: this.rng.range(0.03, 0.12), rocket: this.rng.next() < 0.5 };
      this.bots.set(playerId, b);
    }
    // Botların yarısı roket start dener
    if (this.phase === 'countdown') {
      if (b.rocket && this.countdown < 0.35) {
        b.rocket = false;
        return { stick: { x: 0, y: 0 }, buttons: { power: true } };
      }
      return emptyInput();
    }
    if (this.phase !== 'race') return emptyInput();
    b.laneT -= dt;
    if (b.laneT <= 0) {
      b.lane = this.rng.range(-7, 7);
      b.laneT = this.rng.range(2, 5);
    }
    this.dodgeTraps(car, b);
    const look = (car.hint + 8 + Math.round(car.speed * 0.45)) % this.track.n;
    const nx = -this.track.tz[look]!;
    const nz = this.track.tx[look]!;
    const tx = this.track.px[look]! + nx * b.lane;
    const tz = this.track.pz[look]! + nz * b.lane;
    const want = Math.atan2(tx - car.x, tz - car.z);
    let diff = want - car.heading;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    const buttons: Record<string, boolean> = {
      left: diff > b.wobble,
      right: diff < -b.wobble,
      power: false,
    };
    if (car.item && car.rollT <= 0 && !b.usePending && Math.random() < dt * 0.6) b.usePending = true;
    if (b.usePending) {
      buttons.power = true;
      b.usePending = false;
    }
    return { stick: { x: 0, y: 0 }, buttons };
  }

  /** Bot: önündeki 45 m'de şeridine düşen tuzak varsa yanından geçecek şeride kayar */
  private dodgeTraps(car: Car, b: BotState) {
    const L = this.track.length;
    const s = car.hint * STEP;
    for (const tr of this.course.traps) {
      const ahead = (tr.s - s + L) % L;
      if (ahead < 4 || ahead > 45) continue;
      if (Math.abs(b.lane - tr.lat) >= tr.r + 2.6) continue;
      const half = (this.track.hw?.[this.track.index(tr.s)] ?? T.roadHalfWidth) - 2.2;
      const want = tr.lat + (b.lane >= tr.lat ? 1 : -1) * (tr.r + 3.5);
      // öbür yanda yer yoksa diğer yandan geç
      b.lane = Math.abs(want) <= half ? want : tr.lat - Math.sign(want - tr.lat) * (tr.r + 3.5);
      b.laneT = Math.max(b.laneT, 1.2);
    }
  }

  // ------------------------------------------------------------ kurulum
  private buildCars() {
    const t = this.track;
    const order = this.rng.shuffle([...this.ctx.players]);
    const lanes = [-7.5, -2.5, 2.5, 7.5];
    order.forEach((info, k) => {
      const row = Math.floor(k / 4);
      const lat = lanes[k % 4]!;
      // Çizginin hemen arkasına dizilir: önceki turun sonu (lap −1)
      const s = t.length - 6 - row * 7;
      const i = t.index(s);
      const model = makeCarModel(info.colorIndex);
      model.beams.visible = isNightTheme(THEMES[this.themeId]);
      const driver = new Character(info, false);
      model.seat.add(driver.root);
      const label = makeLabel(info.name, PLAYER_COLORS[info.colorIndex]?.hex ?? '#fff');
      label.position.set(0, 4, 0);
      // Ekranda sabit boy (kullanıcı isteği, Aralık 20): kameraya yaklaşan arabanın adı büyüyüp ekranı kaplamasın.
      // sizeAttenuation kapalıyken ölçek görüş açısına göredir: yükseklik ekranın ~%4'ü.
      label.material.sizeAttenuation = false;
      const lh = 0.04 * 2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
      label.scale.set(lh * 4, lh, 1);
      model.group.add(label);
      this.scene.add(model.group);
      const car: Car = {
        info, model, driver, label,
        x: t.px[i]! - t.tz[i]! * lat,
        z: t.pz[i]! + t.tx[i]! * lat,
        heading: Math.atan2(t.tx[i]!, t.tz[i]!),
        vx: 0, vz: 0, speed: 0, hint: i, s, lap: -1, lateral: lat, offroad: false,
        boostT: 0, slowT: 0, spinT: 0, spinDir: 1, iceT: 0, ...NO_DRIFT, ...NO_ITEM_FX, steer: 0, ramT: 0, ghostT: 0,
        startPress: null, startFx: 0, draftT: 0, wwT: 0,
        item: null, uses: 0, lastItems: [], rollT: 0, wasDrift: false, finished: false, finishTime: 0, input: emptyInput(), prevPower: false,
      };
      this.cars.set(info.id, car);
      this.placeModel(car, 0);
    });
  }

  private buildHud() {
    const root = document.createElement('div');
    root.className = 'race-hud car-hud';
    root.innerHTML = '<div class="timer"></div><div class="lap"></div><div class="pos"></div><div class="count"></div><div class="callout"></div>';
    this.ctx.hud.append(root);
    this.hud = {
      root,
      timer: root.querySelector('.timer')!,
      pos: root.querySelector('.pos')!,
      count: root.querySelector('.count')!,
      callout: root.querySelector('.callout')!,
      lap: root.querySelector('.lap')!,
    };
    this.hud.callout.style.display = 'none';
    this.buildMinimap(root);
  }

  /** Sol altta tüm pist ve herkesin yeri: kamera yalnız öndeki grubu izlediği için geride kalan da görünsün */
  private buildMinimap(root: HTMLElement) {
    const t = this.track;
    const SIZE = 220;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < t.n; i++) {
      minX = Math.min(minX, t.px[i]!); maxX = Math.max(maxX, t.px[i]!);
      minZ = Math.min(minZ, t.pz[i]!); maxZ = Math.max(maxZ, t.pz[i]!);
    }
    const pad = 14;
    const scale = (SIZE - pad * 2) / Math.max(maxX - minX, maxZ - minZ);
    const w = Math.ceil((maxX - minX) * scale + pad * 2);
    const h = Math.ceil((maxZ - minZ) * scale + pad * 2);
    const map = (x: number, z: number): [number, number] => [(pad + (x - minX) * scale) * dpr, (pad + (z - minZ) * scale) * dpr];
    const make = () => {
      const c = document.createElement('canvas');
      c.width = w * dpr;
      c.height = h * dpr;
      return c;
    };
    const base = make();
    const g = base.getContext('2d')!;
    g.lineJoin = 'round';
    g.beginPath();
    for (let i = 0; i <= t.n; i++) {
      const [x, y] = map(t.px[i % t.n]!, t.pz[i % t.n]!);
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.strokeStyle = '#ffffff30';
    g.lineWidth = Math.max(8, T.roadHalfWidth * 2 * scale + 4) * dpr;
    g.stroke();
    g.strokeStyle = '#3a4170';
    g.lineWidth = Math.max(5, T.roadHalfWidth * 2 * scale) * dpr;
    g.stroke();
    // başlangıç/bitiş çizgisi
    const [sx, sy] = map(t.px[0]!, t.pz[0]!);
    const nx = -t.tz[0]! * T.roadHalfWidth * scale * dpr;
    const ny = t.tx[0]! * T.roadHalfWidth * scale * dpr;
    g.strokeStyle = '#ffd84a';
    g.lineWidth = 3 * dpr;
    g.beginPath();
    g.moveTo(sx - nx, sy - ny);
    g.lineTo(sx + nx, sy + ny);
    g.stroke();
    const canvas = make();
    canvas.className = 'minimap';
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    root.append(canvas);
    this.minimap = { canvas, base, map, dpr };
  }

  private drawMinimap() {
    const m = this.minimap;
    if (!m) return;
    const g = m.canvas.getContext('2d')!;
    g.clearRect(0, 0, m.canvas.width, m.canvas.height);
    g.drawImage(m.base, 0, 0);
    // sondan başa çiz: lider en üstte kalsın
    const order = this.liveOrder();
    for (const c of [...order].reverse()) {
      const [x, y] = m.map(c.x, c.z);
      g.beginPath();
      g.arc(x, y, (c === order[0] ? 7 : 5.5) * m.dpr, 0, Math.PI * 2);
      g.fillStyle = PLAYER_COLORS[c.info.colorIndex]?.hex ?? '#fff';
      g.globalAlpha = this.isActive(c) ? 1 : 0.4;
      g.fill();
      g.lineWidth = 2 * m.dpr;
      g.strokeStyle = '#0b1030';
      g.stroke();
      g.globalAlpha = 1;
    }
  }

  // ------------------------------------------------------------ fizik
  private isActive(c: Car) {
    return c.info.fake || this.ctx.isConnected(c.info.id);
  }

  private stepCar(c: Car, dt: number) {
    const active = this.isActive(c);
    c.ramT = Math.max(0, c.ramT - dt);
    c.rollT = Math.max(0, c.rollT - dt);
    // Hayalet, başka bir arabanın içindeyken bitmez: çıkınca çarpışma açılır.
    if (c.ghostT > 0) {
      const overlapping = [...this.cars.values()].some((o) => o !== c && !o.finished && Math.hypot(o.x - c.x, o.z - c.z) < T.carRadius * 2);
      c.ghostT = overlapping ? Math.max(c.ghostT - dt, 0.1) : Math.max(0, c.ghostT - dt);
    }
    const stopped = c.finished || !active; // kopan oyuncunun arabası durur
    c.steer = stopped ? 0 : steerOf(c.input);
    // Lastik bant: liderden uzaklaştıkça en yüksek hız biraz artar (ışınlama yerine)
    const behind = Math.max(0, Math.min(1, (this.leadProgress - this.progress(c)) / T.rubberBandGap));
    // Hareket telefondaki tahminle AYNI kod (shared/expensive-car/physics.ts)
    const ev = stepMotion(c, c.steer, dt, { track: this.track, pads: this.course.pads, ramps: this.course.ramps, behind, stopped });
    if (ev.pad) {
      this.ctx.sfx.boost();
      this.bursts.emit(new THREE.Vector3(c.x, 0.6, c.z), '#23d5ff', 18, 7);
    }
    // Rampa: zıplayış ve iniş hızlanması
    if (ev.jump) {
      this.ctx.sfx.whoosh();
      this.bursts.emit(new THREE.Vector3(c.x, 1.5, c.z), '#ffffff', 14, 6);
    }
    if (ev.land) {
      this.ctx.sfx.boost();
      this.bursts.emit(this.rearOf(c), '#ffd84a', 18, 7);
    }
    // Drift: arka tekerleklerden seviye renginde kıvılcım ve yerde kayma izi; bırakınca mini-turbo
    const level = c.drift ? driftLevel(c.driftT) : 0;
    if (level && Math.random() < dt * 25) this.bursts.emit(this.rearOf(c), DRIFT_COLORS[level - 1]!, 3, 3);
    if (c.drift && c.airT <= 0) {
      if (!c.wasDrift) this.ctx.sfx.drift();
      this.skids.mark(c.info.id, c.x, c.z, c.heading);
    } else this.skids.lift(c.info.id);
    c.wasDrift = c.drift !== 0;
    // Hızlanma izi: egzozdan turuncu kıvılcım
    if ((c.boostT > 0 || c.autoT > 0) && Math.random() < dt * 18) this.bursts.emit(this.rearOf(c), c.autoT > 0 ? '#ff5a4a' : '#ffb020', 2, 2.5);
    if (ev.turbo) {
      this.ctx.sfx.turbo(ev.turbo);
      this.bursts.emit(this.rearOf(c), DRIFT_COLORS[ev.turbo - 1]!, 16, 6);
      if (ev.turbo === 3) this.memeOnce('mor-turbo', c.info.id);
    }
    // Ters yön: bir süre sürerse TV satırında ↩ (telefon kendi tahmininden hemen gösterir)
    c.wwT = !stopped && isWrongWay(c, this.track) ? c.wwT + dt : 0;
    if (c.wwT >= T.wrongWayAfter) this.memeOnce('ters-yon', c.info.id);

    // gizli kestirme
    if (!c.finished && Math.hypot(c.x - this.course.gate.x, c.z - this.course.gate.z) < T.shortcutGateRadius) {
      this.teleport(c, this.progress(c) + T.shortcutSkip, 0, Math.max(c.speed, T.maxSpeed * 0.8));
      this.ctx.sfx.secret();
      if (!this.shortcutFound) {
        this.shortcutFound = true;
        this.ctx.emit('shortcut_found', c.info.id);
        this.callout(`GİZLİ KESTİRME! ${c.info.name} buldu`);
      }
    }

    if (!c.finished && this.progress(c) >= this.raceLength) {
      c.finished = true;
      c.finishTime = this.time;
      c.item = null;
      c.rollT = 0;
      const place = [...this.cars.values()].filter((o) => o.finished).length;
      if (this.firstFinish === null) {
        this.firstFinish = this.time;
        this.callout(`${c.info.name} KAZANDI!`);
      }
      this.ctx.sfx.finish();
      this.fireworks(c, place === 1);
      this.ctx.markDone(c.info.id, `Bitirdin! ${place}. oldun`);
    }
    this.placeModel(c, dt);
  }

  private rearOf(c: Car) {
    return new THREE.Vector3(c.x - Math.sin(c.heading) * 2.4, 0.4, c.z - Math.cos(c.heading) * 2.4);
  }

  private memeOnce(event: string, pid: string) {
    if (this.memesUsed.has(event)) return;
    this.memesUsed.add(event);
    this.ctx.emit(event, pid);
  }

  /** Geri sayımda GÜÇ: "1"in son anında basan roketle kalkar, çok erken basan boğulur */
  private rocketStarts() {
    for (const c of this.cars.values()) {
      if (c.startPress === null) continue;
      if (c.startPress <= T.rocketWindow) {
        addBoost(c, T.rocketBoost);
        c.startFx = 1;
        this.bursts.emit(this.rearOf(c), '#ffb020', 20, 7);
        this.ctx.sfx.rocket();
        this.memeOnce('roket-start', c.info.id);
      } else if (c.startPress > T.stallBefore) {
        c.slowT = T.stallTime;
        c.startFx = -1;
      }
    }
  }

  /** Rüzgârlık: birinin hemen arkasında bir süre kalan hızlanır */
  private updateDraft(dt: number) {
    for (const c of this.cars.values()) {
      if (c.finished || !this.isActive(c) || c.speed < T.driftMinSpeed) {
        c.draftT = 0;
        continue;
      }
      const fx = Math.sin(c.heading);
      const fz = Math.cos(c.heading);
      const drafting = [...this.cars.values()].some((o) => {
        if (o === c || o.finished) return false;
        const dx = o.x - c.x;
        const dz = o.z - c.z;
        const d = Math.hypot(dx, dz);
        return d > 2.5 && d < T.draftDistance && Math.acos(Math.max(-1, Math.min(1, (dx * fx + dz * fz) / d))) < T.draftAngle;
      });
      c.draftT = drafting ? c.draftT + dt : 0;
      if (c.draftT >= T.draftTime) {
        addBoost(c, T.draftBoost);
        c.draftT = 0;
        this.ctx.sfx.boost();
        // Köşe klibi: çok yakından takip (yarışta 1 kez)
        this.memeOnce('yakin-takip', c.info.id);
      }
    }
  }

  /** Bitişte havai fişek ve konfeti (birinciye daha çok) */
  private fireworks(c: Car, first: boolean) {
    const colors = ['#ff3fa4', '#ffe066', '#23d5ff', '#7dff6a', '#c04dff', '#ff8a3a'];
    const n = first ? 6 : 3;
    for (let k = 0; k < n; k++) {
      const at = new THREE.Vector3(c.x + (Math.random() - 0.5) * 10, 7 + Math.random() * 7, c.z + (Math.random() - 0.5) * 10);
      setTimeout(() => this.bursts.emit(at, colors[k % colors.length]!, first ? 40 : 26, 11), k * 180);
    }
    this.bursts.emit(new THREE.Vector3(c.x, 2, c.z), '#ffffff', 30, 9);
    if (first) this.shake.shake(0.3);
  }

  private placeModel(c: Car, dt: number) {
    const g = c.model.group;
    g.position.set(c.x, airHeight(c), c.z);
    // Driftte gövde viraja doğru açılı durur
    g.rotation.y = c.heading - c.drift * 0.3 + spinAngle(c);
    animateCar(c.model, c, c.steer, dt);
    // kameranın dibindeki arabanın adı görüşü kapatmasın
    c.label.visible = this.camera.position.distanceTo(g.position) > 9;
    g.visible = c.ghostT <= 0 || Math.floor(c.ghostT * 10) % 2 === 0;
    c.driver.animate(dt, c.spinT > 0 ? 1 : 0.2);
    applyItemFx(c.model, c, T.shrinkScale, dt);
  }

  /**
   * Arabaya isabet (kartopu, buz, tos, zabıta, elektrik, nazarlı çarpma). Nazar ya da metrobüs varken işlemez.
   * İsabet alan 3 bozukluk düşürür. İşlediyse true.
   */
  private hit(v: Car, kind: HitKind): boolean {
    if (v.finished || v.ghostT > 0 || isImmune(v)) return false;
    const dir = this.rng.next() < 0.5 ? -1 : 1;
    v.spinDir = dir;
    switch (kind) {
      case 'ball':
        v.slowT = T.snowballSlowTime;
        v.spinT = 0.5;
        v.boostT = 0;
        break;
      case 'ice':
        v.iceT = T.iceSpinTime + 0.4;
        v.spinT = T.iceSpinTime;
        break;
      case 'ram':
        v.spinT = T.ramSpinTime;
        break;
      case 'bump':
        v.spinT = T.starSpinTime;
        break;
      case 'blast':
        v.spinT = T.zabitaSpinTime;
        v.slowT = T.zabitaSlowTime;
        v.boostT = 0;
        v.vx *= 0.2;
        v.vz *= 0.2;
        break;
      case 'pothole':
        v.spinT = T.potholeSpinTime;
        v.slowT = Math.max(v.slowT, T.potholeSlowTime);
        v.boostT = 0;
        v.vx *= T.potholeSpeedKeep;
        v.vz *= T.potholeSpeedKeep;
        break;
      case 'shock':
        v.shrinkT = T.shrinkTime;
        v.spinT = 0.4;
        v.boostT = 0;
        break;
    }
    v.coins = Math.max(0, v.coins - T.coinDrop);
    return true;
  }

  private collide() {
    const list = [...this.cars.values()].filter((c) => c.ghostT <= 0 && !c.finished);
    const r2 = T.carRadius * 2;
    for (let a = 0; a < list.length; a++) {
      for (let b = a + 1; b < list.length; b++) {
        const A = list[a]!;
        const B = list[b]!;
        const dx = B.x - A.x;
        const dz = B.z - A.z;
        const d = Math.hypot(dx, dz);
        if (d >= r2 || d < 1e-4) continue;
        const nx = dx / d;
        const nz = dz / d;
        const push = (r2 - d) / 2;
        A.x -= nx * push;
        A.z -= nz * push;
        B.x += nx * push;
        B.z += nz * push;
        const rel = (B.vx - A.vx) * nx + (B.vz - A.vz) * nz;
        // Nazar / metrobüs: dokunulmaz olan çarptığını iter ve savurur
        const immA = isImmune(A);
        const immB = isImmune(B);
        // TOS: aktifken rakibe çarpınca onu şiddetle yoldan çıkarır (karşılıklıysa normal çarpışma)
        const ramA = A.ramT > 0 && B.ramT <= 0;
        const ramB = B.ramT > 0 && A.ramT <= 0;
        if (immA !== immB) {
          const victim = immA ? B : A;
          const sign = immA ? 1 : -1;
          if (this.hit(victim, 'bump')) {
            victim.vx += nx * sign * T.starImpulse;
            victim.vz += nz * sign * T.starImpulse;
            this.ctx.sfx.bump();
            this.bursts.emit(new THREE.Vector3(victim.x, 1.4, victim.z), '#7fd0ff', 16, 7);
          }
        } else if (ramA || ramB) {
          const victim = ramA ? B : A;
          const sign = ramA ? 1 : -1;
          victim.vx += nx * sign * T.ramImpulse;
          victim.vz += nz * sign * T.ramImpulse;
          this.hit(victim, 'ram');
          this.ctx.sfx.bump();
          this.shake.shake(0.5);
          if (!this.ramUsed) {
            this.ramUsed = true;
            this.ctx.emit('yoldan-cikardi', victim.info.id, `${(ramA ? A : B).info.name} tosladı, ${victim.info.name} yoldan çıktı`);
          }
        } else if (rel < 0) {
          const imp = Math.min(12, -rel * 0.6 + T.bumpPush * 0.1);
          A.vx -= nx * imp;
          A.vz -= nz * imp;
          B.vx += nx * imp;
          B.vz += nz * imp;
          if (-rel > 6) this.ctx.sfx.bump();
        }
      }
    }
  }

  /** Toplam ilerlemesi p olan noktaya (tur + tur içi mesafe) ışınla */
  private teleport(c: Car, p: number, lateral: number, speed: number) {
    const t = this.track;
    p = Math.min(p, this.raceLength - 5);
    const lap = Math.floor(p / t.length);
    const s = p - lap * t.length;
    const i = t.index(s);
    c.x = t.px[i]! - t.tz[i]! * lateral;
    c.z = t.pz[i]! + t.tx[i]! * lateral;
    c.heading = Math.atan2(t.tx[i]!, t.tz[i]!);
    c.vx = t.tx[i]! * speed;
    c.vz = t.tz[i]! * speed;
    c.hint = i;
    // yuvarlamadan: index sona sararsa bile bir sonraki karede tur doğru sayılsın
    c.s = s;
    c.lap = lap;
    c.spinT = 0;
    c.airT = 0;
    c.ghostT = T.ghostTime;
  }

  /** Yarıştaki toplam ilerleme (sıralama, lastik bant, bitiş) */
  private progress(c: Car) {
    return c.lap * this.track.length + c.s;
  }

  // ------------------------------------------------------------ eşyalar
  private updateBoxes(dt: number) {
    const ranked = this.liveOrder();
    for (const b of this.boxes) {
      if (b.respawn > 0) {
        b.respawn -= dt;
        b.mesh.visible = b.respawn <= 0;
        continue;
      }
      for (const c of this.cars.values()) {
        if (c.item || c.finished || Math.hypot(c.x - b.x, c.z - b.z) > T.boxRadius) continue;
        b.respawn = T.boxRespawn;
        b.mesh.visible = false;
        const pos = ranked.indexOf(c);
        const frac = ranked.length > 1 ? pos / (ranked.length - 1) : 0;
        // Aynı anda tek zabıta, elektrik kesintileri arasında bekleme
        const exclude: ItemId[] = [];
        const held = (id: ItemId) => [...this.cars.values()].some((o) => o.item === id);
        if (this.zabitas.length || held('zabita')) exclude.push('zabita');
        if (this.time - this.lastBlackout < T.blackoutCooldown || held('elektrik')) exclude.push('elektrik');
        if (ranked.length < 2) exclude.push('zabita', 'elektrik', 'gudumlu');
        exclude.push(...c.lastItems); // son iki eşya hemen tekrar gelmesin: herkes farklı güçleri görsün
        c.item = readForcedItem() ?? rollItem(frac, this.rng.next(), new Set(exclude));
        c.lastItems = [c.item, ...c.lastItems].slice(0, 2);
        c.uses = ITEM_USES[c.item];
        c.rollT = T.rouletteTime;
        this.ctx.sfx.pickup();
        this.bursts.emit(new THREE.Vector3(b.x, 1.4, b.z), '#ffd84a', 22, 8);
        if ((c.item === 'purna' || c.item === 'purna3') && frac >= 0.5 && ranked.length >= 3) {
          this.ctx.emit('purna', c.info.id);
          this.callout(`PURNA: ${c.info.name}!`, false);
        }
        break;
      }
    }
  }

  /** Yoldaki bozukluklar: her biri +%1 son hız (en çok 10), alınınca bir süre sonra yeniden çıkar */
  private updateCoins(dt: number) {
    const coins = this.course.coins;
    for (let k = 0; k < coins.length; k++) {
      const co = coins[k]!;
      if (this.coinRespawn[k]! > 0) {
        this.coinRespawn[k]! -= dt;
        co.mesh.visible = this.coinRespawn[k]! <= 0;
        continue;
      }
      for (const c of this.cars.values()) {
        if (c.finished || c.ghostT > 0 || Math.hypot(c.x - co.x, c.z - co.z) > T.coinRadius) continue;
        this.coinRespawn[k] = T.coinRespawn;
        co.mesh.visible = false;
        if (c.coins < T.coinMax) c.coins++;
        this.ctx.sfx.coin();
        break;
      }
    }
  }

  /** Hemen öndeki araba (güdümlü kartopunun hedefi) */
  private nextAhead(c: Car): Car | null {
    return [...this.cars.values()]
      .filter((o) => o !== c && !o.finished && this.progress(o) > this.progress(c))
      .sort((a, b) => this.progress(a) - this.progress(b))[0] ?? null;
  }

  private useItem(c: Car) {
    const item = c.item;
    if (!item || c.finished) return;
    c.uses--;
    if (c.uses <= 0) c.item = null;
    switch (item) {
      case 'purna':
      case 'purna3':
        addBoost(c, T.boostTime);
        c.slowT = 0;
        c.spinT = 0;
        this.ctx.sfx.boost();
        break;
      case 'gudumlu':
      case 'kartopu': {
        const mesh = new THREE.Mesh(PROP_GEO.ball, this.ballMat);
        mesh.position.set(c.x, 2, c.z);
        this.scene.add(mesh);
        const fx = Math.sin(c.heading);
        const fz = Math.cos(c.heading);
        const x = c.x + fx * 3.2;
        const z = c.z + fz * 3.2;
        this.balls.push({
          mesh, from: c, kind: item === 'gudumlu' ? 'homing' : 'straight', target: item === 'gudumlu' ? this.nextAhead(c) : null,
          t: 0, sx: c.x, sz: c.z, x, z, vx: fx * T.shotSpeed, vz: fz * T.shotSpeed, hint: c.hint, bounces: 0, age: 0,
        });
        this.ctx.sfx.throwIt();
        break;
      }
      case 'tos':
        c.ramT = T.ramTime;
        c.boostT = Math.max(c.boostT, T.ramBoostTime);
        this.ctx.sfx.boost();
        break;
      case 'buz': {
        const mesh = new THREE.Mesh(PROP_GEO.ice, this.iceMat);
        const x = c.x - Math.sin(c.heading) * 4.5;
        const z = c.z - Math.cos(c.heading) * 4.5;
        mesh.position.set(x, 0.08, z);
        mesh.scale.set(T.iceRadius, 1, T.iceRadius);
        this.scene.add(mesh);
        this.ice.push({ mesh, x, z, owner: c.info.id, arm: 0.8, life: T.iceLifetime });
        this.ctx.sfx.slip();
        break;
      }
      case 'nazar':
        c.starT = T.starTime;
        c.spinT = 0;
        c.slowT = 0;
        c.shrinkT = 0;
        this.ctx.sfx.power();
        this.callout(`${c.info.name} nazar boncuğunu taktı!`, false);
        this.memeOnce('nazar', c.info.id);
        break;
      case 'metrobus':
        c.autoT = T.metroTime;
        c.spinT = 0;
        c.slowT = 0;
        c.shrinkT = 0;
        c.drift = 0;
        this.ctx.sfx.boost();
        this.callout(`${c.info.name} metrobüse bindi!`, false);
        this.memeOnce('metrobus', c.info.id);
        break;
      case 'elektrik': {
        this.lastBlackout = this.time;
        this.blackoutT = 1.2;
        let n = 0;
        for (const o of this.cars.values()) {
          if (o === c || this.progress(o) <= this.progress(c)) continue;
          if (this.hit(o, 'shock')) n++;
        }
        this.ctx.sfx.zap();
        this.shake.shake(0.4);
        this.callout(`${c.info.name} elektrikleri kesti!`);
        if (n) this.ctx.emit('kacin', c.info.id, `${c.info.name} elektrikleri kesti!`);
        break;
      }
      case 'zabita': {
        const lead = this.liveOrder().find((o) => !o.finished && o !== c) ?? null;
        const mesh = makeZabitaMesh();
        mesh.position.set(c.x, 6, c.z);
        this.scene.add(mesh);
        this.zabitas.push({ mesh, from: c, target: lead, x: c.x, y: 6, z: c.z });
        this.ctx.sfx.siren();
        this.callout(`ZABITA geliyor! ${lead ? `Hedef: ${lead.info.name}` : ''}`);
        this.memeOnce('zabita', c.info.id);
        break;
      }
      case 'bozukluk':
        c.coins = Math.min(T.coinMax, c.coins + T.coinItem);
        this.ctx.sfx.coin();
        break;
    }
  }

  private ballHit(b: Ball, v: Car) {
    if (!this.hit(v, 'ball')) return false;
    this.ctx.sfx.hit();
    this.bursts.emit(new THREE.Vector3(v.x, 1.5, v.z), '#ffffff', 36, 10);
    this.shake.shake(0.45);
    // Güdümlü kartopu = füze (yarışta 1 kez)
    if (b.kind === 'homing' && !this.fuzeUsed) {
      this.fuzeUsed = true;
      this.ctx.emit('fuze', b.from.info.id, `${b.from.info.name} güdümlü kartopuyla vurdu: ${v.info.name}`);
    }
    if (b.kind === 'homing') {
      const n = (this.rocketHits.get(v.info.id) ?? 0) + 1;
      this.rocketHits.set(v.info.id, n);
      if (n === 2 && !this.memesUsed.has('roket-yedi')) {
        this.memesUsed.add('roket-yedi');
        this.ctx.emit('roket-yedi', v.info.id, `${v.info.name} ikinci roketi de yedi`);
      }
    }
    return true;
  }

  private updateBalls(dt: number) {
    for (let k = this.balls.length - 1; k >= 0; k--) {
      const b = this.balls[k]!;
      let done = false;
      if (b.kind === 'homing') {
        b.t += dt / T.snowballFlight;
        const p = Math.min(1, b.t);
        let x: number;
        let z: number;
        if (b.target) {
          x = b.sx + (b.target.x - b.sx) * p;
          z = b.sz + (b.target.z - b.sz) * p;
        } else {
          x = b.sx + (b.vx / T.shotSpeed) * 40 * p;
          z = b.sz + (b.vz / T.shotSpeed) * 40 * p;
        }
        b.mesh.position.set(x, 1.5 + Math.sin(Math.PI * p) * 5, z);
        if (b.t >= 1) {
          if (b.target) this.ballHit(b, b.target);
          done = true;
        }
      } else {
        // Düz kartopu: yerde dümdüz yuvarlanır, duvara çarpınca seker, ilk değdiği arabayı savurur
        b.age += dt;
        b.x += b.vx * dt;
        b.z += b.vz * dt;
        const loc = this.track.locate(b.x, b.z, b.hint);
        b.hint = loc.i;
        const wall = roadHalfAt(this.track, loc.i) + T.snowWidth - 1;
        if (Math.abs(loc.lateral) > wall) {
          if (b.bounces >= T.shotBounces) done = true;
          else {
            b.bounces++;
            // duvar normaline göre yansıt ve içeri al
            const nx = -this.track.tz[loc.i]!;
            const nz = this.track.tx[loc.i]!;
            const dot = b.vx * nx + b.vz * nz;
            b.vx -= 2 * dot * nx;
            b.vz -= 2 * dot * nz;
            const back = (Math.abs(loc.lateral) - wall + 0.2) * Math.sign(loc.lateral);
            b.x -= nx * back;
            b.z -= nz * back;
            this.ctx.sfx.bump();
          }
        }
        b.mesh.position.set(b.x, 0.7, b.z);
        if (!done) {
          for (const o of this.cars.values()) {
            // rampadan zıplayan kartopunun üstünden geçer
            if (o.finished || o.airT > 0 || (o === b.from && b.age < 0.5)) continue;
            if (Math.hypot(o.x - b.x, o.z - b.z) < T.shotRadius) {
              this.ballHit(b, o);
              done = true;
              break;
            }
          }
        }
        if (b.age >= T.shotLife) done = true;
      }
      b.mesh.rotation.x += dt * 10;
      if (done) {
        this.scene.remove(b.mesh);
        this.balls.splice(k, 1);
      }
    }
  }

  /** Zabıta: liderin üstüne uçar, inince çevresindekileri patlatır */
  private updateZabitas(dt: number) {
    for (let k = this.zabitas.length - 1; k >= 0; k--) {
      const zb = this.zabitas[k]!;
      if (!zb.target || zb.target.finished) zb.target = this.liveOrder().find((o) => !o.finished) ?? null;
      const t = zb.target;
      let done = !t;
      if (t) {
        const dx = t.x - zb.x;
        const dz = t.z - zb.z;
        const d = Math.hypot(dx, dz);
        const step = T.zabitaSpeed * dt;
        if (d <= step + 1) {
          for (const o of this.cars.values()) {
            if (Math.hypot(o.x - t.x, o.z - t.z) < T.zabitaBlastRadius) this.hit(o, 'blast');
          }
          this.ctx.sfx.hit();
          this.shake.shake(0.8);
          this.bursts.emit(new THREE.Vector3(t.x, 1.5, t.z), '#2f8bff', 40, 12);
          this.bursts.emit(new THREE.Vector3(t.x, 1.5, t.z), '#ff2a40', 40, 12);
          this.callout(`Zabıta yakaladı: ${t.info.name}!`);
          done = true;
        } else {
          zb.x += (dx / d) * step;
          zb.z += (dz / d) * step;
          zb.y = 3 + Math.min(6, d * 0.08);
          zb.mesh.position.set(zb.x, zb.y, zb.z);
          zb.mesh.rotation.y = Math.atan2(dx, dz);
          const blink = Math.floor(performance.now() / 150) % 2 === 0;
          zb.mesh.children[1]!.visible = blink;
          zb.mesh.children[2]!.visible = !blink;
        }
      }
      if (done) {
        this.scene.remove(zb.mesh);
        disposeTree(zb.mesh, new Set(Object.values(PROP_GEO)));
        this.zabitas.splice(k, 1);
      }
    }
  }

  /** Yol tuzakları: yağ/buzlanma kaydırır, çukur yavaşlatıp sarsar. Havadaki araba üstünden geçer. */
  private updateTraps(dt: number) {
    for (const [id, t] of this.trapCd) {
      if (t - dt <= 0) this.trapCd.delete(id);
      else this.trapCd.set(id, t - dt);
    }
    const traps = this.course.traps;
    if (!traps.length) return;
    for (const c of this.cars.values()) {
      if (c.finished || c.ghostT > 0 || c.airT > 0 || this.trapCd.has(c.info.id)) continue;
      for (const tr of traps) {
        if (Math.hypot(c.x - tr.x, c.z - tr.z) > tr.r + 0.9) continue;
        if (!this.hit(c, tr.kind === 'yag' ? 'ice' : 'pothole')) break;
        this.trapCd.set(c.info.id, T.trapCooldown);
        if (tr.kind === 'yag') this.ctx.sfx.slip();
        else {
          this.ctx.sfx.hit();
          this.bursts.emit(new THREE.Vector3(c.x, 0.6, c.z), '#8a8078', 18, 6);
        }
        break;
      }
    }
  }

  private updateIce(dt: number) {
    for (let k = this.ice.length - 1; k >= 0; k--) {
      const p = this.ice[k]!;
      p.arm -= dt;
      p.life -= dt;
      let gone = false;
      for (const c of this.cars.values()) {
        if (c.finished || c.ghostT > 0 || c.airT > 0 || (p.arm > 0 && c.info.id === p.owner)) continue;
        if (Math.hypot(c.x - p.x, c.z - p.z) < T.iceRadius + 0.8) {
          // nazarlı / metrobüsteki buzu ezip geçer
          if (this.hit(c, 'ice')) this.ctx.sfx.slip();
          gone = true;
          break;
        }
      }
      if (gone || p.life <= 0) {
        this.scene.remove(p.mesh);
        this.ice.splice(k, 1);
      }
    }
  }

  // ------------------------------------------------------------ kamera & HUD
  private liveOrder(): Car[] {
    return [...this.cars.values()].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return this.progress(b) - this.progress(a);
    });
  }

  /**
   * Kamera öndeki grubu izler: lider ve onun en fazla camPack gerisindekiler. Geride kalan ışınlanmaz;
   * kendini telefonunda ve TV'deki mini haritada görür. Grubun en arkadakinin arkasından, öndekine bakar.
   */
  private updateCamera(dt: number, snap = false) {
    let focus = [...this.cars.values()].filter((c) => !c.finished && this.isActive(c));
    if (!focus.length) focus = [...this.cars.values()];
    if (!focus.length) return;
    const lead = Math.max(...focus.map((c) => this.progress(c)));
    focus = focus.filter((c) => this.progress(c) >= lead - T.camPack);
    let tail = focus[0]!;
    let head = focus[0]!;
    let cx = 0, cz = 0;
    for (const c of focus) {
      if (this.progress(c) < this.progress(tail)) tail = c;
      if (this.progress(c) > this.progress(head)) head = c;
      cx += c.x;
      cz += c.z;
    }
    cx /= focus.length;
    cz /= focus.length;
    const extent = Math.max(0, this.progress(head) - this.progress(tail));
    const i = this.track.index(tail.s);
    const tx = this.track.tx[i]!;
    const tz = this.track.tz[i]!;
    const back = 13 + extent * 0.3;
    const up = 9 + extent * 0.45;
    const desired = new THREE.Vector3(tail.x - tx * back, up, tail.z - tz * back);
    // bakış: grubun ortası ile baştaki arasında
    const look = new THREE.Vector3((cx + (tail.x + head.x) / 2) / 2, 0, (cz + (tail.z + head.z) / 2) / 2);
    const k = snap ? 1 : 1 - Math.exp(-3 * dt);
    this.camPos.lerp(desired, k);
    this.camLook.lerp(look, k);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    this.sun.follow(this.camLook);
  }

  /** Liderlik değişince duyur */
  private leaderWatch(dt: number) {
    this.leaderCooldown -= dt;
    const lead = this.liveOrder()[0];
    if (!lead || lead.finished) return;
    // Lider son tura girdi
    if (!this.finalLapCalled && lead.lap + 1 >= T.laps) {
      this.finalLapCalled = true;
      this.callout('SON TUR!');
      this.hud.callout.classList.add('big');
      // Mario Kart gibi: son turda müzik hızlanır
      this.ctx.musicRate?.(1.12);
      this.ctx.sfx.whoosh();
      this.hud.lap.classList.add('last-lap');
    }
    if (lead.info.id !== this.leaderId) {
      const first = this.leaderId === null;
      this.leaderId = lead.info.id;
      if (!first && this.time > 4 && this.leaderCooldown <= 0) {
        this.leaderCooldown = 4;
        this.callout(`${lead.info.name} öne geçti!`, false);
      }
    }
  }

  /** Telefonda canlı: sıran ve elindeki eşya */
  private liveHints() {
    const order = this.liveOrder();
    order.forEach((c, k) => {
      if (c.finished) return;
      const shown = c.rollT > 0 ? 'roll' : `${c.item ?? ''}${c.uses}`;
      const itemChanged = this.lastItem.get(c.info.id) !== shown;
      this.lastItem.set(c.info.id, shown);
      const lap = Math.min(T.laps, Math.max(1, c.lap + 1));
      const what = c.rollT > 0 ? ' · 🎰 Eşya geliyor…'
        : c.item ? ` · Elinde ${ITEM_NAMES[c.item]}${c.uses > 1 ? ` ×${c.uses}` : ''}: ${ITEM_HELP[c.item]} → GÜÇ'e bas!`
        : ' · Kutulara çarp!';
      const text = `🏁 Tur ${lap}/${T.laps} · ${k + 1}. sıradasın${what}${c.boostT > 0 ? ' · 🚀' : ''}`;
      this.hints.maybe(c.info.id, text, (t) => this.ctx.setHint(c.info.id, t), itemChanged);
    });
  }

  private callout(text: string, important = true) {
    if (!important && this.calloutT > -1.5) return; // ekranı duyuruya boğma
    this.hud.callout.classList.remove('big');
    this.hud.callout.innerHTML = '';
    const span = document.createElement('span');
    span.textContent = text;
    this.hud.callout.append(span);
    this.hud.callout.style.display = 'block';
    this.calloutT = 2.5;
  }

  private updateHud(dt: number, force = false) {
    this.calloutT -= dt;
    if (this.calloutT <= 0) this.hud.callout.style.display = 'none';
    this.hudTimer -= dt;
    if (this.hudTimer > 0 && !force) return;
    this.hudTimer = 0.2;
    const left = this.timeLeft();
    this.hud.timer.textContent = `${Math.ceil(left)}`;
    this.hud.timer.classList.toggle('warn', left <= 10);
    const lead = this.liveOrder()[0];
    this.hud.lap.textContent = `TUR ${lead ? Math.min(T.laps, Math.max(1, lead.lap + 1)) : 1}/${T.laps}`;
    const rows = this.liveOrder().map((c, k) => {
      const cls = c.finished ? 'done' : this.isActive(c) ? '' : 'gone';
      const icon = c.rollT > 0 ? this.rouletteIcon() : c.item ? itemIconHtml(c.item) : '';
      const tail = c.finished ? '🏁' : `${c.wwT >= T.wrongWayAfter ? '↩️' : ''}${c.coins ? `<b class="cn">${c.coins}</b>` : ''}${icon}`;
      return `<div class="${cls}"><span>${k + 1}.</span>${avatarSvg(c.info)}<span>${escapeHtml(c.info.name)}</span><span class="it">${tail}</span></div>`;
    });
    this.hud.pos.innerHTML = rows.join('');
  }

  /** Rulet dönerken TV satırında hızla değişen eşya simgesi */
  private rouletteIcon() {
    const all = allItemIcons();
    const url = all[Math.floor(performance.now() / 90) % all.length]!;
    return `<img class="iti roll" src="${url}" alt="">`;
  }

  private timeLeft() {
    let left = T.timeLimit - this.time;
    if (this.firstFinish !== null) left = Math.min(left, T.endAfterFirstFinish - (this.time - this.firstFinish));
    return Math.max(0, left);
  }

  /** Telefonlara canlı durum. Telefon parkuru tohumdan kendi kurar; arabaları bununla çizip aynı fizikle tahmin eder. */
  private sendSnap() {
    const order = this.liveOrder();
    const snap: CarSnap = {
      g: 'expensive-car',
      seed: this.ctx.seed,
      th: this.themeId,
      laps: T.laps,
      ph: this.phase === 'countdown' ? 'count' : this.phase,
      cd: Math.max(0, r2(this.countdown)),
      tl: Math.ceil(this.timeLeft()),
      ts: Math.round(performance.now()),
      gt: r3(this.time),
      p: order.map((c, k) => ({
        id: c.info.id,
        n: c.info.name,
        ci: c.info.colorIndex,
        ht: c.info.hat,
        x: r2(c.x),
        z: r2(c.z),
        h: r3(c.heading),
        vx: r2(c.vx),
        vz: r2(c.vz),
        st: r2(c.steer),
        dr: c.drift,
        dt: r2(c.driftT),
        hd: r2(c.holdT),
        hdr: c.holdDir,
        ct: r2(c.counterT),
        sf: this.time < 1.6 ? c.startFx : 0,
        df: c.draftT > 0.3 ? 1 : 0,
        ww: c.wwT >= T.wrongWayAfter ? 1 : 0,
        i: c.hint,
        s: r2(c.s),
        l: c.lap,
        b: r2(c.boostT),
        sl: r2(c.slowT),
        sp: r2(c.spinT),
        sd: c.spinDir,
        ic: r2(c.iceT),
        g: c.ghostT > 0 ? 1 : 0,
        r: c.ramT > 0 ? 1 : 0,
        f: c.finished ? 1 : 0,
        a: this.isActive(c) ? 1 : 0,
        it: c.item ?? '',
        iu: c.uses,
        ro: r2(c.rollT),
        nz: r2(c.starT),
        mb: r2(c.autoT),
        sk: r2(c.shrinkT),
        cn: c.coins,
        ar: r2(c.airT),
        pl: k + 1,
      })),
      bx: this.boxes.map((b) => (b.respawn > 0 ? '0' : '1')).join(''),
      bl: this.balls.flatMap((b) => [r2(b.mesh.position.x), r2(b.mesh.position.y), r2(b.mesh.position.z)]),
      ice: this.ice.flatMap((p) => [r2(p.x), r2(p.z)]),
      zb: this.zabitas.flatMap((zb) => [r2(zb.x), r2(zb.y), r2(zb.z)]),
      cv: this.coinRespawn.map((t) => (t > 0 ? '0' : '1')).join(''),
      ek: r2(this.blackoutT),
    };
    this.ctx.stream(snap);
  }
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
}
