import * as THREE from 'three';
import { PLAYER_COLORS } from '../../../shared/constants';
import { emptyInput, type PlayerInfo, type PlayerInput } from '../../../shared/protocol';
import { Character, makeLabel, sharedResources } from '../../characters';
import { makeRng, type Rng } from '../../../shared/rng';
import { buildings, disposeTree, ground, nightScene, Snowfall, trees, type BuildingSpec } from '../../world';
import { Bursts, HintThrottle, Shake } from '../../fx';
import type { GameContext, MiniGame, MiniGameResult } from '../types';
import { carSharedResources, makeCarModel, type CarModel } from '../../../shared/expensive-car/car-model';
import { buildLoopTrack, distanceToTrack, ribbon, type Track } from '../../../shared/expensive-car/track';
import { CAR_TUNING as T } from './tuning';

type Item = 'purna' | 'snowball' | 'ice' | 'tos';
const ITEM_LABEL: Record<Item, string> = { purna: '🚀 PURNA', snowball: '❄️ KARTOPU', ice: '🧊 BUZ', tos: '💥 TOS' };
const ITEM_ICON: Record<Item, string> = { purna: '🚀', snowball: '❄️', ice: '🧊', tos: '💥' };

interface Car {
  info: PlayerInfo;
  model: CarModel;
  driver: Character;
  label: THREE.Sprite;
  x: number;
  z: number;
  heading: number;
  vx: number;
  vz: number;
  speed: number;
  hint: number;
  /** tur içindeki mesafe; toplam ilerleme = lap * pist.length + s */
  s: number;
  /** çizgiyi kaç kez geçti − 1 (başlangıçta çizginin arkasında: −1) */
  lap: number;
  lateral: number;
  offroad: boolean;
  boostT: number;
  slowT: number;
  spinT: number;
  spinDir: number;
  iceT: number;
  /** TOS eşyası aktifken: rakibe çarpınca onu yoldan çıkarır */
  ramT: number;
  ghostT: number;
  item: Item | null;
  finished: boolean;
  finishTime: number;
  input: PlayerInput;
  prevPower: boolean;
}

interface Box { mesh: THREE.Mesh; x: number; z: number; respawn: number }
interface Ice { mesh: THREE.Mesh; x: number; z: number; owner: string; arm: number; life: number }
interface Ball { mesh: THREE.Mesh; from: Car; target: Car | null; t: number; sx: number; sz: number; dx: number; dz: number }
interface BotState { lane: number; laneT: number; usePending: boolean; wobble: number }

const BOX_GEO = new THREE.BoxGeometry(1.6, 1.6, 1.6);
const BALL_GEO = new THREE.IcosahedronGeometry(0.6, 1);
const ICE_GEO = new THREE.CylinderGeometry(1, 1, 0.08, 20);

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
  controlsLegend = ['◀ ▶ Direksiyon', '⚡ GÜÇ: Eşya kullan', 'Gaz otomatik'];
  layout = {
    buttons: [
      { id: 'left', label: '◀', side: 'left' as const, color: '#2f6bff' },
      { id: 'right', label: '▶', side: 'left' as const, color: '#2f6bff' },
      { id: 'power', label: '⚡ GÜÇ', side: 'right' as const, color: '#ff3fa4' },
    ],
  };

  private ctx!: GameContext;
  private rng!: Rng;
  private scene!: THREE.Scene;
  private camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.5, 600);
  private track!: Track;
  /** T.laps tur: bu ilerlemeye ulaşan bitirir */
  private raceLength = 0;
  /** Bu karede en öndekinin ilerlemesi (lastik bant) */
  private leadProgress = 0;
  private cars = new Map<string, Car>();
  private boxes: Box[] = [];
  private ice: Ice[] = [];
  private balls: Ball[] = [];
  private fuzeUsed = false;
  private ramUsed = false;
  private bots = new Map<string, BotState>();
  private snow = new Snowfall(1500, 70, 40);
  private disposables: { dispose(): void }[] = [];
  private gate = { x: 0, z: 0, mesh: null as THREE.Mesh | null };
  private shortcutFound = false;
  private phase: 'preview' | 'countdown' | 'race' | 'done' = 'preview';
  private countdown = T.countdown;
  private lastCount = -1;
  private time = 0;
  private firstFinish: number | null = null;
  private previewS = 0;
  private stopPreview: (() => void) | null = null;
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private hud!: { root: HTMLElement; timer: HTMLElement; pos: HTMLElement; count: HTMLElement; callout: HTMLElement };
  private minimap: { canvas: HTMLCanvasElement; base: HTMLCanvasElement; map: (x: number, z: number) => [number, number]; dpr: number } | null = null;
  private hudTimer = 0;
  private calloutT = 0;
  private boxMat!: THREE.MeshStandardMaterial;
  private bursts = new Bursts(0.5, 14);
  private shake = new Shake();
  private hints = new HintThrottle(0.8);
  private lastItem = new Map<string, Item | null>();
  private pads: { x: number; z: number }[] = [];
  private padTex: THREE.CanvasTexture | null = null;
  private leaderId: string | null = null;
  private leaderCooldown = 0;
  private ballMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.3, emissive: '#3060ff', emissiveIntensity: 0.4 });
  private iceMat = new THREE.MeshBasicMaterial({ color: '#9fe8ff', transparent: true, opacity: 0.75 });

  isAvailable(ctx: Pick<GameContext, 'players'>): boolean {
    return ctx.players.length >= 1;
  }

  async init(ctx: GameContext): Promise<void> {
    this.ctx = ctx;
    this.rng = makeRng(ctx.seed);
    this.scene = nightScene();
    this.track = buildLoopTrack(this.rng, T.lapLength, { minRadius: T.minCurveRadius, minGap: T.minTrackGap });
    this.raceLength = T.laps * this.track.length;
    this.buildWorld();
    this.buildCars();
    this.buildHud();
    this.drawMinimap();
    this.scene.add(this.snow.points);
    this.scene.add(this.bursts.points);
    ctx.stage.show({ scene: this.scene, camera: this.camera });
    // Tanıtım sırasında pistin üstünden yavaş uçuş.
    this.stopPreview = ctx.stage.addTicker((dt) => {
      if (this.phase !== 'preview') return;
      this.previewS = (this.previewS + dt * 45) % this.track.length;
      const i = this.track.index(this.previewS);
      const j = this.track.index(this.previewS + 60);
      this.camera.position.set(this.track.px[i]! - 25, 32, this.track.pz[i]! - 10);
      this.camera.lookAt(this.track.px[j]!, 0, this.track.pz[j]!);
      this.snow.update(dt, this.camera.position);
      this.spinBoxes(dt);
    });
    for (const p of ctx.players) ctx.setHint(p.id, 'Kutulara çarp, eşya kap!');
  }

  start(): void {
    this.phase = 'countdown';
    this.stopPreview?.();
    this.stopPreview = null;
    this.updateCamera(1, true);
  }

  onInput(playerId: string, input: PlayerInput): void {
    const car = this.cars.get(playerId);
    if (!car) return;
    car.input = input;
    const power = input.buttons.power === true;
    if (power && !car.prevPower && this.phase === 'race') this.useItem(car);
    car.prevPower = power;
  }

  update(dt: number): void {
    this.snow.update(dt, this.camera.position);
    this.spinBoxes(dt);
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
          this.hud.count.innerHTML = '<span>BAŞLA!</span>';
          this.phase = 'race';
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
    for (const car of this.cars.values()) this.stepCar(car, dt);
    this.collide();
    this.updateBoxes(dt);
    this.updateBalls(dt);
    this.updateIce(dt);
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
    if (this.scene) {
      const keep = sharedResources();
      for (const r of carSharedResources()) keep.add(r);
      [BOX_GEO, BALL_GEO, ICE_GEO].forEach((g) => keep.add(g));
      this.disposables.forEach((d) => d.dispose());
      disposeTree(this.scene, keep);
      this.scene.clear();
    }
    this.snow.dispose();
    this.bursts.dispose();
    this.padTex?.dispose();
    this.ballMat.dispose();
    this.iceMat.dispose();
    this.hud?.root.remove();
    this.ctx?.stage.show(null);
  }

  // ------------------------------------------------------------ geliştirici otopilotu
  devAutopilot(playerId: string, dt: number): PlayerInput {
    const car = this.cars.get(playerId);
    if (!car || this.phase !== 'race') return emptyInput();
    let b = this.bots.get(playerId);
    if (!b) {
      b = { lane: this.rng.range(-6, 6), laneT: this.rng.range(2, 5), usePending: false, wobble: this.rng.range(0.03, 0.12) };
      this.bots.set(playerId, b);
    }
    b.laneT -= dt;
    if (b.laneT <= 0) {
      b.lane = this.rng.range(-7, 7);
      b.laneT = this.rng.range(2, 5);
    }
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
    if (car.item && !b.usePending && Math.random() < dt * 0.6) b.usePending = true;
    if (b.usePending) {
      buttons.power = true;
      b.usePending = false;
    }
    return { stick: { x: 0, y: 0 }, buttons };
  }

  // ------------------------------------------------------------ kurulum
  private buildWorld() {
    const t = this.track;
    const hw = T.roadHalfWidth;
    const wall = hw + T.snowWidth;
    const rng = this.rng;

    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < t.n; i++) {
      minX = Math.min(minX, t.px[i]!); maxX = Math.max(maxX, t.px[i]!);
      minZ = Math.min(minZ, t.pz[i]!); maxZ = Math.max(maxZ, t.pz[i]!);
    }
    const size = Math.max(maxX - minX, maxZ - minZ) + 300;
    const g = ground(size);
    g.position.set((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
    this.scene.add(g);

    const add = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
      const m = new THREE.Mesh(geo, mat);
      this.scene.add(m);
      return m;
    };
    add(ribbon(t, -hw, hw, 0.02), new THREE.MeshLambertMaterial({ color: '#272c48' }));
    add(ribbon(t, -0.25, 0.25, 0.04, (i) => Math.floor(i / 4) % 2 === 0), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
    add(ribbon(t, -hw - 0.6, -hw, 0.05), new THREE.MeshBasicMaterial({ color: '#23d5ff' }));
    add(ribbon(t, hw, hw + 0.6, 0.05), new THREE.MeshBasicMaterial({ color: '#ff3fa4' }));
    add(ribbon(t, -wall - 2, -wall, 0.3), new THREE.MeshLambertMaterial({ color: '#ffffff' }));
    add(ribbon(t, wall, wall + 2, 0.3), new THREE.MeshLambertMaterial({ color: '#ffffff' }));

    // Kapalı devre: başlangıç çizgisi aynı zamanda bitiş
    this.line(0, '#ffd84a', 'BAŞLA · BİTİŞ');

    // Neon direkler
    const postGeo = new THREE.CylinderGeometry(0.15, 0.2, 6, 6);
    postGeo.translate(0, 3, 0);
    const bulbGeo = new THREE.SphereGeometry(0.5, 10, 8);
    bulbGeo.translate(0, 6.2, 0);
    const posts: THREE.Vector3[] = [];
    for (let i = 10; i < t.n; i += 16) {
      const side = (i / 16) % 2 < 1 ? 1 : -1;
      posts.push(new THREE.Vector3(t.px[i]! - t.tz[i]! * side * (hw + 2.5), 0, t.pz[i]! + t.tx[i]! * side * (hw + 2.5)));
    }
    const postMesh = new THREE.InstancedMesh(postGeo, new THREE.MeshLambertMaterial({ color: '#30365e' }), posts.length);
    const bulbMesh = new THREE.InstancedMesh(bulbGeo, new THREE.MeshBasicMaterial({ color: '#ffffff' }), posts.length);
    const m4 = new THREE.Matrix4();
    const neon = ['#ff3fa4', '#23d5ff', '#ffd84a'];
    posts.forEach((p, k) => {
      m4.makeTranslation(p.x, 0, p.z);
      postMesh.setMatrixAt(k, m4);
      bulbMesh.setMatrixAt(k, m4);
      bulbMesh.setColorAt(k, new THREE.Color(neon[k % 3]!));
    });
    this.scene.add(postMesh, bulbMesh);

    // Binalar ve ağaçlar
    const bspecs: BuildingSpec[] = [];
    const tspecs: { x: number; z: number; s: number }[] = [];
    for (let i = 0; i < t.n; i += 9) {
      for (const side of [-1, 1]) {
        const nx = -t.tz[i]! * side;
        const nz = t.tx[i]! * side;
        // Kapalı devrede iç taraftaki dekor pistin karşı kısmına düşebilir: piste çok yakın olan atlanır
        if (rng.next() < 0.7) {
          const d = wall + rng.range(14, 40);
          const spec = {
            x: t.px[i]! + nx * d, z: t.pz[i]! + nz * d,
            w: rng.range(8, 16), d: rng.range(8, 16), h: rng.range(10, 45),
            rot: Math.atan2(t.tx[i]!, t.tz[i]!),
          };
          if (distanceToTrack(t, spec.x, spec.z) > wall + 4 + Math.max(spec.w, spec.d) * 0.72) bspecs.push(spec);
        }
        if (rng.next() < 0.8) {
          const d = wall + rng.range(3, 10);
          const spec = { x: t.px[i]! + nx * d, z: t.pz[i]! + nz * d, s: rng.range(0.8, 1.6) };
          if (distanceToTrack(t, spec.x, spec.z) > wall + 2) tspecs.push(spec);
        }
      }
    }
    const b = buildings(bspecs, rng);
    const tr = trees(tspecs);
    this.scene.add(b, tr);
    this.disposables.push(b, tr);

    // Hız şeritleri: yolda parlayan oklar
    this.padTex = chevronTexture();
    const padMat = new THREE.MeshBasicMaterial({ map: this.padTex, transparent: true, depthWrite: false });
    const padGeo = new THREE.PlaneGeometry(5, 6);
    for (let s = 120; s < t.length - 60; s += T.padSpacing) {
      const i = t.index(s + this.rng.range(-40, 40));
      const lat = this.rng.range(-6, 6);
      const x = t.px[i]! - t.tz[i]! * lat;
      const z = t.pz[i]! + t.tx[i]! * lat;
      const m = new THREE.Mesh(padGeo, padMat);
      m.rotation.set(-Math.PI / 2, 0, Math.atan2(t.tx[i]!, t.tz[i]!) + Math.PI);
      m.position.set(x, 0.07, z);
      this.scene.add(m);
      this.pads.push({ x, z });
    }
    // Kutular
    const qTex = questionTexture();
    this.boxMat = new THREE.MeshStandardMaterial({ map: qTex, emissive: '#ffb000', emissiveIntensity: 0.6, emissiveMap: qTex, transparent: true, opacity: 0.95 });
    for (let s = 80; s < t.length - 40; s += T.boxSpacing) {
      const i = t.index(s);
      for (const lat of [-7, -2.5, 2.5, 7]) {
        const mesh = new THREE.Mesh(BOX_GEO, this.boxMat);
        const x = t.px[i]! - t.tz[i]! * lat;
        const z = t.pz[i]! + t.tx[i]! * lat;
        mesh.position.set(x, 1.4, z);
        this.scene.add(mesh);
        this.boxes.push({ mesh, x, z, respawn: 0 });
      }
    }

    // Gizli kestirme: viraj içinde, karın içinde parıldayan şeker kamışı kapı.
    const gs = this.rng.range(0.3, 0.6) * t.length;
    const gi = t.index(gs);
    const side = this.rng.next() < 0.5 ? -1 : 1;
    const off = hw + T.snowWidth * 0.6;
    this.gate.x = t.px[gi]! - t.tz[gi]! * side * off;
    this.gate.z = t.pz[gi]! + t.tx[gi]! * side * off;
    const gate = new THREE.Mesh(
      new THREE.TorusGeometry(T.shortcutGateRadius, 0.35, 8, 24, Math.PI),
      new THREE.MeshBasicMaterial({ color: '#ff5fd0', transparent: true, opacity: 0.55 }),
    );
    gate.position.set(this.gate.x, 0, this.gate.z);
    gate.rotation.y = Math.atan2(t.tx[gi]!, t.tz[gi]!) + Math.PI / 2;
    this.scene.add(gate);
    this.gate.mesh = gate;
  }

  private line(s: number, color: string, text: string) {
    const t = this.track;
    const i = t.index(s);
    const hw = T.roadHalfWidth;
    const checker = document.createElement('canvas');
    checker.width = 64;
    checker.height = 8;
    const g = checker.getContext('2d')!;
    for (let x = 0; x < 16; x++) for (let y = 0; y < 2; y++) {
      g.fillStyle = (x + y) % 2 ? '#111' : color;
      g.fillRect(x * 4, y * 4, 4, 4);
    }
    const tex = new THREE.CanvasTexture(checker);
    tex.magFilter = THREE.NearestFilter;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2, 2.5), new THREE.MeshBasicMaterial({ map: tex }));
    plane.rotation.x = -Math.PI / 2;
    const yaw = Math.atan2(t.tx[i]!, t.tz[i]!);
    const holder = new THREE.Group();
    holder.position.set(t.px[i]!, 0.06, t.pz[i]!);
    holder.rotation.y = yaw;
    holder.add(plane);
    // kemer
    const pillarGeo = new THREE.BoxGeometry(1, 9, 1);
    const pmat = new THREE.MeshLambertMaterial({ color: '#30365e' });
    for (const sx of [-1, 1]) {
      const p = new THREE.Mesh(pillarGeo, pmat);
      p.position.set(sx * (hw + 1.5), 4.5, 0);
      holder.add(p);
    }
    const sign = document.createElement('canvas');
    sign.width = 512;
    sign.height = 96;
    const sg = sign.getContext('2d')!;
    sg.fillStyle = '#0b1030';
    sg.fillRect(0, 0, 512, 96);
    sg.font = '900 72px system-ui, sans-serif';
    const tw = sg.measureText(text).width;
    if (tw > 480) sg.font = `900 ${Math.floor((72 * 480) / tw)}px system-ui, sans-serif`;
    sg.textAlign = 'center';
    sg.textBaseline = 'middle';
    sg.fillStyle = color;
    sg.shadowColor = color;
    sg.shadowBlur = 18;
    sg.fillText(text, 256, 52);
    const stex = new THREE.CanvasTexture(sign);
    stex.colorSpace = THREE.SRGBColorSpace;
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2 + 4, 3), new THREE.MeshBasicMaterial({ map: stex, side: THREE.DoubleSide }));
    banner.position.set(0, 9, 0);
    banner.rotation.y = Math.PI;
    holder.add(banner);
    this.scene.add(holder);
  }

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
      const driver = new Character(info, false);
      model.seat.add(driver.root);
      const label = makeLabel(info.name, PLAYER_COLORS[info.colorIndex]?.hex ?? '#fff');
      label.position.set(0, 4, 0);
      label.scale.set(4.5, 1.12, 1);
      model.group.add(label);
      this.scene.add(model.group);
      const car: Car = {
        info, model, driver, label,
        x: t.px[i]! - t.tz[i]! * lat,
        z: t.pz[i]! + t.tx[i]! * lat,
        heading: Math.atan2(t.tx[i]!, t.tz[i]!),
        vx: 0, vz: 0, speed: 0, hint: i, s, lap: -1, lateral: lat, offroad: false,
        boostT: 0, slowT: 0, spinT: 0, spinDir: 1, iceT: 0, ramT: 0, ghostT: 0,
        item: null, finished: false, finishTime: 0, input: emptyInput(), prevPower: false,
      };
      this.cars.set(info.id, car);
      this.placeModel(car, 0);
    });
  }

  private buildHud() {
    const root = document.createElement('div');
    root.className = 'race-hud';
    root.innerHTML = '<div class="timer"></div><div class="pos"></div><div class="count"></div><div class="callout"></div>';
    this.ctx.hud.append(root);
    this.hud = {
      root,
      timer: root.querySelector('.timer')!,
      pos: root.querySelector('.pos')!,
      count: root.querySelector('.count')!,
      callout: root.querySelector('.callout')!,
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
    c.boostT = Math.max(0, c.boostT - dt);
    c.slowT = Math.max(0, c.slowT - dt);
    c.spinT = Math.max(0, c.spinT - dt);
    c.iceT = Math.max(0, c.iceT - dt);
    c.ramT = Math.max(0, c.ramT - dt);
    // Hayalet, başka bir arabanın içindeyken bitmez: çıkınca çarpışma açılır.
    if (c.ghostT > 0) {
      const overlapping = [...this.cars.values()].some((o) => o !== c && !o.finished && Math.hypot(o.x - c.x, o.z - c.z) < T.carRadius * 2);
      c.ghostT = overlapping ? Math.max(c.ghostT - dt, 0.1) : Math.max(0, c.ghostT - dt);
    }

    let fx = Math.sin(c.heading);
    let fz = Math.cos(c.heading);
    let forward = c.vx * fx + c.vz * fz;

    // Lastik bant: liderden uzaklaştıkça en yüksek hız biraz artar (ışınlama yerine)
    const behind = Math.max(0, Math.min(1, (this.leadProgress - this.progress(c)) / T.rubberBandGap));
    let target: number = c.boostT > 0 ? T.boostSpeed : T.maxSpeed * (1 + T.rubberBand * behind);
    if (c.offroad && c.boostT <= 0) target = Math.min(target, T.snowMaxSpeed);
    // Hız şeridi
    if (!c.finished) {
      for (const pad of this.pads) {
        if (Math.hypot(c.x - pad.x, c.z - pad.z) < T.padRadius && c.boostT < T.padBoostTime * 0.5) {
          c.boostT = T.padBoostTime;
          this.ctx.sfx.boost();
          this.bursts.emit(new THREE.Vector3(c.x, 0.6, c.z), '#23d5ff', 18, 7);
        }
      }
    }
    if (c.slowT > 0) target *= T.snowballSpeedFactor;
    if (c.finished || !active) target = 0; // kopan oyuncunun arabası durur
    const accel = c.boostT > 0 ? T.boostAccel : T.accel;
    if (forward < target) forward = Math.min(target, forward + accel * dt);
    else forward = Math.max(target, forward - (c.offroad ? T.drag * 2 : T.drag) * dt);

    let steer = 0;
    if (active && !c.finished) {
      steer = (c.input.buttons.right ? 1 : 0) - (c.input.buttons.left ? 1 : 0) + c.input.stick.x;
      steer = Math.max(-1, Math.min(1, steer));
    }
    if (c.spinT > 0) {
      c.heading += c.spinDir * 11 * dt;
    } else {
      const sf = Math.max(T.lowSpeedTurn, Math.min(1, Math.abs(forward) / T.maxSpeed));
      c.heading -= steer * T.turnRate * sf * dt; // sağ = saat yönü (kamera arkadan bakar)
    }
    fx = Math.sin(c.heading);
    fz = Math.cos(c.heading);
    // yanal hız (sağ vektör: -cos h, sin h)
    const rx = -fz;
    const rz = fx;
    let lat = c.vx * rx + c.vz * rz;
    const grip = c.iceT > 0 ? T.iceGrip : Math.abs(steer) > 0.3 && forward > T.driftSpeed ? T.driftGrip : T.grip;
    lat *= Math.exp(-grip * dt);
    c.vx = fx * forward + rx * lat;
    c.vz = fz * forward + rz * lat;
    c.x += c.vx * dt;
    c.z += c.vz * dt;
    c.speed = Math.hypot(c.vx, c.vz);

    // pist konumu, kar ve duvar
    const loc = this.track.locate(c.x, c.z, c.hint);
    c.hint = loc.i;
    const limit = T.roadHalfWidth + T.snowWidth;
    if (Math.abs(loc.lateral) > limit) {
      const nx = -this.track.tz[loc.i]!;
      const nz = this.track.tx[loc.i]!;
      const over = loc.lateral - Math.sign(loc.lateral) * limit;
      c.x -= nx * over;
      c.z -= nz * over;
      const vn = c.vx * nx + c.vz * nz;
      if (Math.sign(vn) === Math.sign(loc.lateral)) {
        c.vx -= nx * vn * 1.4;
        c.vz -= nz * vn * 1.4;
      }
      c.vx *= Math.exp(-T.wallFriction * dt);
      c.vz *= Math.exp(-T.wallFriction * dt);
      loc.lateral = Math.sign(loc.lateral) * limit;
    }
    // Çizgiyi ileri geçince s sondan başa sarar → tur arttı (geri geçerse azalır)
    const ds = loc.s - c.s;
    if (ds < -this.track.length / 2) c.lap++;
    else if (ds > this.track.length / 2) c.lap--;
    c.s = loc.s;
    c.lateral = loc.lateral;
    c.offroad = Math.abs(loc.lateral) > T.roadHalfWidth;

    // gizli kestirme
    if (!c.finished && Math.hypot(c.x - this.gate.x, c.z - this.gate.z) < T.shortcutGateRadius) {
      this.teleport(c, this.progress(c) + T.shortcutSkip, 0, Math.max(c.speed, T.maxSpeed * 0.8));
      this.ctx.sfx.secret();
      if (!this.shortcutFound) {
        this.shortcutFound = true;
        this.ctx.emit('shortcut_found', c.info.id);
        this.callout(`🤫 GİZLİ KESTİRME! ${c.info.name} buldu`);
      }
    }

    if (!c.finished && this.progress(c) >= this.raceLength) {
      c.finished = true;
      c.finishTime = this.time;
      c.item = null;
      const place = [...this.cars.values()].filter((o) => o.finished).length;
      if (this.firstFinish === null) {
        this.firstFinish = this.time;
        this.callout(`🏁 ${c.info.name} KAZANDI!`);
      }
      this.ctx.sfx.finish();
      this.ctx.markDone(c.info.id, `Bitirdin! ${place}. oldun 🏁`);
    }
    this.placeModel(c, dt);
  }

  private placeModel(c: Car, dt: number) {
    const g = c.model.group;
    g.position.set(c.x, 0, c.z);
    g.rotation.y = c.heading;
    const roll = c.spinT > 0 ? 0 : Math.max(-0.12, Math.min(0.12, (c.input.buttons.left ? 0.08 : 0) - (c.input.buttons.right ? 0.08 : 0)));
    g.rotation.z += (roll - g.rotation.z) * Math.min(1, dt * 8);
    for (const w of c.model.wheels) w.rotation.x += c.speed * dt * 2;
    c.model.flame.visible = c.boostT > 0;
    if (c.boostT > 0) c.model.flame.scale.setScalar(0.8 + Math.random() * 0.5);
    g.visible = c.ghostT <= 0 || Math.floor(c.ghostT * 10) % 2 === 0;
    c.driver.animate(dt, c.spinT > 0 ? 1 : 0.2);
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
        // TOS: aktifken rakibe çarpınca onu şiddetle yoldan çıkarır (karşılıklıysa normal çarpışma)
        const ramA = A.ramT > 0 && B.ramT <= 0;
        const ramB = B.ramT > 0 && A.ramT <= 0;
        if (ramA || ramB) {
          const victim = ramA ? B : A;
          const sign = ramA ? 1 : -1;
          victim.vx += nx * sign * T.ramImpulse;
          victim.vz += nz * sign * T.ramImpulse;
          victim.spinT = T.ramSpinTime;
          victim.spinDir = this.rng.next() < 0.5 ? -1 : 1;
          this.ctx.sfx.bump();
          this.shake.shake(0.5);
          if (!this.ramUsed) {
            this.ramUsed = true;
            this.ctx.emit('yoldan-cikardi', victim.info.id);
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
    c.ghostT = T.ghostTime;
  }

  /** Yarıştaki toplam ilerleme (sıralama, lastik bant, bitiş) */
  private progress(c: Car) {
    return c.lap * this.track.length + c.s;
  }

  // ------------------------------------------------------------ eşyalar
  private spinBoxes(dt: number) {
    for (const b of this.boxes) {
      b.mesh.rotation.y += dt * 1.5;
      b.mesh.rotation.x += dt * 0.7;
    }
    if (this.gate.mesh) (this.gate.mesh.material as THREE.MeshBasicMaterial).opacity = 0.35 + Math.sin(performance.now() / 300) * 0.2;
  }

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
        const purna = T.purnaChanceLeader + (T.purnaChanceLast - T.purnaChanceLeader) * frac;
        const rest = 1 - purna;
        const r = this.rng.next();
        c.item = r < purna ? 'purna'
          : r < purna + rest * T.tosChance ? 'tos'
          : r < purna + rest * T.tosChance + rest * (1 - T.tosChance) / 2 ? 'snowball'
          : 'ice';
        this.ctx.sfx.pickup();
        this.bursts.emit(new THREE.Vector3(b.x, 1.4, b.z), '#ffd84a', 22, 8);
        if (c.item === 'purna' && frac >= 0.5 && ranked.length >= 3) {
          this.ctx.emit('purna', c.info.id);
          this.callout(`🚀 PURNA: ${c.info.name}!`, false);
        }
        break;
      }
    }
  }

  private useItem(c: Car) {
    const item = c.item;
    if (!item || c.finished) return;
    c.item = null;
    if (item === 'purna') {
      c.boostT = T.boostTime;
      c.slowT = 0;
      c.spinT = 0;
      this.ctx.sfx.boost();
    } else if (item === 'snowball') {
      const ahead = [...this.cars.values()]
        .filter((o) => o !== c && !o.finished && this.progress(o) > this.progress(c))
        .sort((a, b) => this.progress(a) - this.progress(b))[0] ?? null;
      const mesh = new THREE.Mesh(BALL_GEO, this.ballMat);
      mesh.position.set(c.x, 2, c.z);
      this.scene.add(mesh);
      this.balls.push({ mesh, from: c, target: ahead, t: 0, sx: c.x, sz: c.z, dx: Math.sin(c.heading), dz: Math.cos(c.heading) });
      this.ctx.sfx.throwIt();
    } else if (item === 'tos') {
      c.ramT = T.ramTime;
      c.boostT = Math.max(c.boostT, T.ramBoostTime);
      this.ctx.sfx.boost();
    } else {
      const mesh = new THREE.Mesh(ICE_GEO, this.iceMat);
      const x = c.x - Math.sin(c.heading) * 4.5;
      const z = c.z - Math.cos(c.heading) * 4.5;
      mesh.position.set(x, 0.08, z);
      mesh.scale.set(T.iceRadius, 1, T.iceRadius);
      this.scene.add(mesh);
      this.ice.push({ mesh, x, z, owner: c.info.id, arm: 0.8, life: T.iceLifetime });
      this.ctx.sfx.slip();
    }
  }

  private updateBalls(dt: number) {
    for (let k = this.balls.length - 1; k >= 0; k--) {
      const b = this.balls[k]!;
      b.t += dt / T.snowballFlight;
      const p = Math.min(1, b.t);
      let x: number;
      let z: number;
      if (b.target) {
        x = b.sx + (b.target.x - b.sx) * p;
        z = b.sz + (b.target.z - b.sz) * p;
      } else {
        x = b.sx + b.dx * 40 * p;
        z = b.sz + b.dz * 40 * p;
      }
      b.mesh.position.set(x, 1.5 + Math.sin(Math.PI * p) * 5, z);
      b.mesh.rotation.x += dt * 10;
      if (b.t >= 1) {
        if (b.target && b.target.ghostT <= 0 && !b.target.finished) {
          b.target.slowT = T.snowballSlowTime;
          b.target.spinT = 0.5;
          b.target.spinDir = this.rng.next() < 0.5 ? -1 : 1;
          b.target.boostT = 0;
          this.ctx.sfx.hit();
          this.bursts.emit(new THREE.Vector3(b.target.x, 1.5, b.target.z), '#ffffff', 36, 10);
          this.shake.shake(0.45);
          // Güdümlü kartopu = füze (yarışta 1 kez)
          if (!this.fuzeUsed) {
            this.fuzeUsed = true;
            this.ctx.emit('fuze', b.from.info.id);
          }
        }
        this.scene.remove(b.mesh);
        this.balls.splice(k, 1);
      }
    }
  }

  private updateIce(dt: number) {
    for (let k = this.ice.length - 1; k >= 0; k--) {
      const p = this.ice[k]!;
      p.arm -= dt;
      p.life -= dt;
      let hit = false;
      for (const c of this.cars.values()) {
        if (c.finished || c.ghostT > 0 || (p.arm > 0 && c.info.id === p.owner)) continue;
        if (Math.hypot(c.x - p.x, c.z - p.z) < T.iceRadius + 0.8) {
          c.iceT = T.iceSpinTime + 0.4;
          c.spinT = T.iceSpinTime;
          c.spinDir = this.rng.next() < 0.5 ? -1 : 1;
          this.ctx.sfx.slip();
          hit = true;
          break;
        }
      }
      if (hit || p.life <= 0) {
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
  }

  /** Liderlik değişince duyur */
  private leaderWatch(dt: number) {
    this.leaderCooldown -= dt;
    const lead = this.liveOrder()[0];
    if (!lead || lead.finished) return;
    if (lead.info.id !== this.leaderId) {
      const first = this.leaderId === null;
      this.leaderId = lead.info.id;
      if (!first && this.time > 4 && this.leaderCooldown <= 0) {
        this.leaderCooldown = 4;
        this.callout(`👑 ${lead.info.name} öne geçti!`, false);
      }
    }
  }

  /** Telefonda canlı: sıran ve elindeki eşya */
  private liveHints() {
    const order = this.liveOrder();
    order.forEach((c, k) => {
      if (c.finished) return;
      const itemChanged = this.lastItem.get(c.info.id) !== c.item;
      this.lastItem.set(c.info.id, c.item);
      const lap = Math.min(T.laps, Math.max(1, c.lap + 1));
      const text = `🏁 Tur ${lap}/${T.laps} · ${k + 1}. sıradasın${c.item ? ` · Elinde ${ITEM_LABEL[c.item]} → GÜÇ'e bas!` : ' · Kutulara çarp!'}${c.boostT > 0 ? ' · 🚀' : ''}`;
      this.hints.maybe(c.info.id, text, (t) => this.ctx.setHint(c.info.id, t), itemChanged);
    });
  }

  private callout(text: string, important = true) {
    if (!important && this.calloutT > -1.5) return; // ekranı duyuruya boğma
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
    let left = T.timeLimit - this.time;
    if (this.firstFinish !== null) left = Math.min(left, T.endAfterFirstFinish - (this.time - this.firstFinish));
    left = Math.max(0, left);
    this.hud.timer.textContent = `${Math.ceil(left)}`;
    this.hud.timer.classList.toggle('warn', left <= 10);
    const rows = this.liveOrder().map((c, k) => {
      const color = PLAYER_COLORS[c.info.colorIndex]?.hex ?? '#fff';
      const cls = c.finished ? 'done' : this.isActive(c) ? '' : 'gone';
      const tail = c.finished ? '🏁' : c.item ? ITEM_ICON[c.item] : '';
      return `<div class="${cls}"><span>${k + 1}.</span><span class="sw" style="background:${color}"></span><span>${escapeHtml(c.info.name)}</span><span class="it">${tail}</span></div>`;
    });
    this.hud.pos.innerHTML = rows.join('');
  }
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
}

function questionTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 128, 128);
  grad.addColorStop(0, '#ffd84a');
  grad.addColorStop(1, '#ff3fa4');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#fff';
  g.lineWidth = 8;
  g.strokeRect(4, 4, 120, 120);
  g.fillStyle = '#fff';
  g.font = '900 96px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('?', 64, 70);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function chevronTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 160;
  const g = c.getContext('2d')!;
  g.fillStyle = '#23d5ff';
  g.shadowColor = '#23d5ff';
  g.shadowBlur = 12;
  for (let k = 0; k < 3; k++) {
    const y = 20 + k * 45;
    g.beginPath();
    g.moveTo(14, y + 30);
    g.lineTo(64, y);
    g.lineTo(114, y + 30);
    g.lineTo(114, y + 48);
    g.lineTo(64, y + 18);
    g.lineTo(14, y + 48);
    g.closePath();
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
