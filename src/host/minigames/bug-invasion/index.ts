import { avatarSvg } from '../../../shared/avatar';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { emptyInput, type PlayerInfo, type PlayerInput } from '../../../shared/protocol';
import { Character, sharedResources, spreadLabels } from '../../../shared/characters';
import { halo, Kit, sign } from '../../../shared/kit';
import { makeRng, type Rng } from '../../../shared/rng';
import { disposeTree, withShadow } from '../../../shared/world';
import { clearZoom } from '../../clear-zoom';
import { Bursts, HintThrottle, Shake, emojiSprite } from '../../fx';
import type { SceneView } from '../../stage';
import type { GameContext, MiniGame, MiniGameResult } from '../types';

export const META = {
  id: 'bug-invasion',
  title: 'Böcek İstilası',
  rule: 'Böceklere değmeden en uzun dayanan kazanır.',
  icon: '🪲',
  tags: ['Sabit kamera', 'Hayatta kal'],
};

export const BUG_TUNING = {
  /** Aralık 24, kullanıcı: "sonlara doğru kaçmak imkânsız, daha uzun sürsün" → 50'den 75'e, sonu yumuşadı */
  duration: 75,
  /** Masaya çıkan güçler (ITEMS): bir öncekinden bu kadar sonra, bu kadar kalır (sn) */
  itemEvery: [5, 8] as const,
  itemStay: 7,
  sprayRadius: 6.5,
  /** Kalkan bir ısırığı karşılar ya da bu kadar sürer (sn) */
  shieldTime: 12,
  /** Buz: böcekler bu kadar süre bu hızla yürür */
  iceTime: 4,
  iceSpeed: 0.35,
  /** Sürü: bir yandan sıra halinde böcek akını. Aralarından hep geçilir: iki böcek arası en az swarmGap */
  swarmEvery: [11, 15] as const,
  swarmMax: 9,
  swarmGap: 4.4,
  lives: 3,
  moveSpeed: 8.5,
  playerRadius: 0.85,
  /** Alan yarıçapı: başlangıç, en küçük, saniyede küçülme */
  arenaStart: 17,
  arenaMin: 9,
  arenaShrink: 0.13,
  /** Böcek doğma hızı (adet/sn): başlangıç + zamanla artış, en fazla spawnMax */
  spawnStart: 0.9,
  spawnGain: 0.04,
  spawnMax: 2.8,
  bugSpeed: [4, 7] as const,
  bugSpeedGain: 0.04,
  /** Hiçbir böcek oyuncudan (moveSpeed) hızlı değil: koşan kurtulur */
  bugSpeedMax: 7.8,
  bugRadius: 0.75,
  /** Bu saniyeden sonra bazı böcekler oyuncuya yönelir */
  homingFrom: 20,
  homingChance: 0.3,
  /** Bu kadar kovalayıp vazgeçer (sn): önceden hiç bırakmıyor, masada birikiyorlardı */
  homingTime: 4,
  invulnTime: 1.5,
  /** İtme: beklemesiz (yalnızca parmak titremesine karşı çok kısa aralık) */
  pushCooldown: 0.25,
  /** Böceğe çarpınca kendi etrafında dönme (sersemleme) süresi */
  spinTime: 0.9,
  pushRange: 4.2,
  /** Kullanıcı isteği (Aralık 17): itme daha güçlü */
  pushForce: 32,
  friction: 5,
  /** İtilen bu süre içinde elenirse "birini-dusurme" */
  pushBlame: 1.6,
  lastStandingGrace: 2,
};
const T = BUG_TUNING;

/** Üstüne basanın aldığı güçler. hint: telefonda çıkan kısa çağrı */
const ITEMS = {
  spray: { icon: '🧯', hint: 'ilaca koş!' },
  shield: { icon: '🛡️', hint: 'kalkana koş!' },
  ice: { icon: '🧊', hint: 'buza koş!' },
} as const;
type ItemKind = keyof typeof ITEMS;

/** Sürüdeki böcek sayısı: alan daraldıkça azalır ki aralarından geçilebilsin */
export function swarmCount(radius: number): number {
  return Math.max(2, Math.min(T.swarmMax, Math.floor((radius * 2) / T.swarmGap)));
}

interface Player {
  info: PlayerInfo;
  char: Character;
  x: number;
  z: number;
  vx: number;
  vz: number;
  face: number;
  lives: number;
  invuln: number;
  cooldown: number;
  spin: number;
  /** Kalkanın kalan süresi (sn) */
  shield: number;
  bubble: THREE.Mesh;
  pop: THREE.Sprite;
  popT: number;
  out: boolean;
  outTime: number;
  pushedBy: { id: string; at: number } | null;
  input: PlayerInput;
  prevPush: boolean;
  mag: number;
}

interface Bug { mesh: THREE.Group; x: number; z: number; vx: number; vz: number; /** Kovalamanın kalan süresi (sn) */ homing: number; speed: number }
interface Bot { wx: number; wz: number; t: number }

/** TV'den okunsun: karakterler çarpışma yarıçapından biraz büyük çizilir */
const CHAR_SCALE = 1.3;

/** Parçaları köşe renkli TEK geometride birleştirir: her böcek 2 çizim (gövde + bacaklar) */
function colored(parts: [THREE.BufferGeometry, string, number, number, number, number, number, number, number?, number?][]): THREE.BufferGeometry {
  return mergeGeometries(parts.map(([geo, color, x, y, z, sx, sy, sz, rx = 0, rz = 0]) => {
    const g = geo.clone().applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, rz)), new THREE.Vector3(sx, sy, sz)));
    const c = new THREE.Color(color);
    const col = new Float32Array(g.attributes.position!.count * 3);
    for (let i = 0; i < col.length; i += 3) col.set([c.r, c.g, c.b], i);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  }));
}
const BALL = new THREE.SphereGeometry(0.5, 14, 10);
const STICK = new THREE.CylinderGeometry(0.5, 0.5, 1, 6);
const G = {
  legs: colored([-0.45, 0.05, 0.55].flatMap((z) => [-1, 1].map((s) => [STICK, '#2a1c24', s * 0.72, -0.05, z, 0.11, 1, 0.11, 0, s * 1.15] as [THREE.BufferGeometry, string, number, number, number, number, number, number, number, number]))),
  /** Uğur böceği, yeşil kabuklu, mor, turuncu çizgili */
  bugs: [['#e3263f', '#231530'], ['#4fae3a', '#1f5a24'], ['#8a4dd6', '#ffd84a'], ['#ff8a1f', '#5a2408']].map(([shell, spot]) => colored([
    [BALL, shell!, 0, 0.12, -0.1, 1.5, 1.05, 1.9],
    [BALL, '#231530', 0, 0.12, -0.1, 0.12, 1.09, 1.94],
    [BALL, spot!, 0.42, 0.42, 0.15, 0.36, 0.3, 0.4], [BALL, spot!, -0.42, 0.42, 0.15, 0.36, 0.3, 0.4], [BALL, spot!, 0.45, 0.38, -0.5, 0.36, 0.3, 0.4], [BALL, spot!, -0.45, 0.38, -0.5, 0.36, 0.3, 0.4],
    [BALL, '#33242e', 0, 0.12, 0.95, 0.95, 0.75, 0.75],
    [BALL, '#ffffff', 0.24, 0.38, 1.16, 0.36, 0.4, 0.3], [BALL, '#ffffff', -0.24, 0.38, 1.16, 0.36, 0.4, 0.3], [BALL, '#d81e3a', 0.22, 0.4, 1.29, 0.17, 0.2, 0.13], [BALL, '#d81e3a', -0.22, 0.4, 1.29, 0.17, 0.2, 0.13],
    [STICK, '#231530', 0.24, 0.75, 1.15, 0.07, 0.7, 0.07, 0.5, -0.4], [STICK, '#231530', -0.24, 0.75, 1.15, 0.07, 0.7, 0.07, 0.5, 0.4],
  ])),
};

export class BugInvasion implements MiniGame {
  id = META.id;
  title = META.title;
  rule = META.rule;
  controlsLegend = ['Çubukla *kaç*, böceğe değme', '[İT] yanındakini böceklere iter', 'Masadaki *ilaç*, *kalkan* ve *buzu* kap', '*3 canın* var'];
  layout = {
    stick: true,
    buttons: [{ id: 'push', label: 'İT', side: 'right' as const, color: '#ff6fb5' }],
  };

  private ctx!: GameContext;
  private rng!: Rng;
  private scene = new THREE.Scene();
  /** Uzaktan ve dar açıyla, tam ortadan: masa simetrik durur, yamulmaz */
  private camera = new THREE.PerspectiveCamera(30, 16 / 9, 1, 500);
  private view!: SceneView;
  private fitKey = '';
  private fitZoom = 1;
  private players = new Map<string, Player>();
  private bugs: Bug[] = [];
  private bugMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  private ring!: THREE.Mesh;
  private danger!: THREE.Mesh;
  private bots = new Map<string, Bot>();
  private time = 0;
  private spawnAcc = 0;
  private radius = T.arenaStart;
  private phase: 'ready' | 'countdown' | 'play' | 'done' = 'ready';
  private countdown = 3;
  private lastCount = -1;
  private graceT = -1;
  private hud!: { root: HTMLElement; timer: HTMLElement; list: HTMLElement; count: HTMLElement; callout: HTMLElement };
  private hudT = 0;
  private calloutT = 0;

  isAvailable(ctx: Pick<GameContext, 'players'>) {
    return ctx.players.length >= 1;
  }

  async init(ctx: GameContext) {
    this.ctx = ctx;
    this.rng = makeRng(ctx.seed);
    this.buildScene();
    const n = ctx.players.length;
    ctx.players.forEach((info, i) => {
      const a = (i / n) * Math.PI * 2;
      const char = new Character(info);
      char.root.scale.setScalar(CHAR_SCALE);
      this.scene.add(char.root);
      this.players.set(info.id, {
        info, char, x: Math.sin(a) * 6, z: Math.cos(a) * 6, vx: 0, vz: 0, face: a + Math.PI,
        lives: T.lives, invuln: 0, cooldown: 0, spin: 0, shield: 0, bubble: this.makeBubble(), pop: this.makePop(), popT: 0, out: false, outTime: 0, pushedBy: null,
        input: emptyInput(), prevPush: false, mag: 0,
      });
    });
    this.camera.position.set(0, 57.4, 39.4);
    this.camera.lookAt(0, 0, 0.2);
    this.camBase.copy(this.camera.position);
    this.buildHud();
    this.place(0);
    this.updateHud(0, true);
    this.view = { scene: this.scene, camera: this.camera, zoom: this.fit(), actors: () => [...this.players.values()].filter((p) => !p.out) };
    ctx.stage.show(this.view);
    for (const p of ctx.players) ctx.setHint(p.id, '❤️❤️❤️ Böceklerden kaç!');
  }

  start() {
    this.phase = 'countdown';
  }

  onInput(playerId: string, input: PlayerInput) {
    const p = this.players.get(playerId);
    if (!p) return;
    p.input = input;
    const push = input.buttons.push === true;
    if (push && !p.prevPush && this.phase === 'play') this.push(p);
    p.prevPush = push;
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
          this.hud.count.innerHTML = '<span>KAÇ!</span>';
          this.phase = 'play';
          setTimeout(() => this.hud && (this.hud.count.innerHTML = ''), 700);
        }
      }
      this.place(dt);
      this.updateHud(dt, true);
      return;
    }
    if (this.phase !== 'play') {
      this.place(dt);
      return;
    }
    this.time += dt;
    this.radius = Math.max(T.arenaMin, T.arenaStart - this.time * T.arenaShrink);
    this.ring.scale.setScalar(this.radius);
    this.updateDanger();

    for (const p of this.players.values()) this.movePlayer(p, dt);
    this.separate();
    // Buzda böcekler yavaşlar, yenileri de yavaş gelir: çözülünce yığılmasınlar
    this.ice = Math.max(0, this.ice - dt);
    this.bugMat.emissive.set(this.ice > 0 ? '#3f9fd8' : '#000000');
    const bugDt = this.ice > 0 ? dt * T.iceSpeed : dt;
    this.spawnBugs(bugDt);
    this.moveBugs(bugDt);
    this.updateItem(dt);
    this.updateSwarm(bugDt);
    this.bursts.update(dt);
    this.camera.position.copy(this.camBase);
    this.shake.apply(this.camera, dt);
    this.liveHints();

    const alive = [...this.players.values()].filter((p) => !p.out);
    if (this.time >= T.duration || alive.length === 0) this.phase = 'done';
    else if (this.players.size >= 2 && alive.length <= 1) {
      if (this.graceT < 0) this.graceT = T.lastStandingGrace;
      this.graceT -= dt;
      if (this.graceT <= 0) this.phase = 'done';
    }
    this.place(dt);
    this.updateHud(dt);
  }

  isFinished() {
    return this.phase === 'done';
  }

  getResult(): MiniGameResult {
    const all = [...this.players.values()];
    const alive = all.filter((p) => !p.out).sort((a, b) => b.lives - a.lives);
    const out = all.filter((p) => p.out).sort((a, b) => b.outTime - a.outTime);
    const ranking: string[][] = [];
    const group = (list: Player[], key: (p: Player) => number, eps: number) => {
      let prev: number | null = null;
      for (const p of list) {
        const k = key(p);
        if (prev !== null && Math.abs(prev - k) <= eps) ranking[ranking.length - 1]!.push(p.info.id);
        else ranking.push([p.info.id]);
        prev = k;
      }
    };
    group(alive, (p) => p.lives, 0);
    group(out, (p) => p.outTime, 0.01);
    const performance: Record<string, number> = {};
    for (const p of all) performance[p.info.id] = p.out ? Math.round((p.outTime / T.duration) * 100) : 100;
    return { ranking, performance };
  }

  dispose() {
    for (const p of this.players.values()) {
      p.char.dispose();
      p.pop.material.dispose();
    }
    this.popTex?.dispose();
    const keep = sharedResources();
    [G.legs, ...G.bugs].forEach((g) => keep.add(g));
    disposeTree(this.scene, keep);
    this.bugMat.dispose();
    this.bursts.dispose();
    if (this.item) this.item.sprite.material.dispose();
    this.bubbleMat.dispose();
    this.scene.clear();
    this.hud?.root.remove();
    this.ctx?.stage.show(null);
  }

  devAutopilot(playerId: string, dt: number): PlayerInput {
    const p = this.players.get(playerId);
    if (!p || p.out || this.phase !== 'play') return emptyInput();
    let b = this.bots.get(playerId);
    if (!b) {
      b = { wx: 0, wz: 0, t: 0 };
      this.bots.set(playerId, b);
    }
    b.t -= dt;
    if (b.t <= 0) {
      const a = this.rng.range(0, Math.PI * 2);
      const r = this.rng.range(0, this.radius * 0.6);
      b.wx = Math.sin(a) * r;
      b.wz = Math.cos(a) * r;
      b.t = this.rng.range(1, 3);
    }
    let mx = (b.wx - p.x) * 0.15;
    let mz = (b.wz - p.z) * 0.15;
    if (this.item) {
      mx += (this.item.x - p.x) * 0.25;
      mz += (this.item.z - p.z) * 0.25;
    }
    for (const bug of this.bugs) {
      const dx = p.x - bug.x;
      const dz = p.z - bug.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < 36) {
        mx += (dx / d2) * 5;
        mz += (dz / d2) * 5;
      }
    }
    const len = Math.hypot(mx, mz);
    if (len > 1) {
      mx /= len;
      mz /= len;
    }
    let push = false;
    if (p.cooldown <= 0 && this.rng.next() < dt * 2) {
      push = [...this.players.values()].some((o) => o !== p && !o.out && Math.hypot(o.x - p.x, o.z - p.z) < T.pushRange * 0.8);
    }
    // stick.y yukarı + → ekranda yukarı = -z
    return { stick: { x: mx, y: -mz }, buttons: { push } };
  }

  // ------------------------------------------------------------
  private active(p: Player) {
    return p.info.fake || this.ctx.isConnected(p.info.id);
  }

  private movePlayer(p: Player, dt: number) {
    if (p.out) return;
    p.invuln = Math.max(0, p.invuln - dt);
    p.cooldown = Math.max(0, p.cooldown - dt);
    p.spin = Math.max(0, p.spin - dt);
    p.shield = Math.max(0, p.shield - dt);
    let mx = 0;
    let mz = 0;
    if (this.active(p) && p.spin <= 0) {
      mx = p.input.stick.x;
      mz = -p.input.stick.y;
    }
    const mag = Math.min(1, Math.hypot(mx, mz));
    if (mag > 0.05) {
      const target = Math.atan2(mx, mz);
      let diff = target - p.face;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      p.face += diff * Math.min(1, dt * 14);
    }
    p.vx *= Math.exp(-T.friction * dt);
    p.vz *= Math.exp(-T.friction * dt);
    p.x += (mx * T.moveSpeed + p.vx) * dt;
    p.z += (mz * T.moveSpeed + p.vz) * dt;
    const d = Math.hypot(p.x, p.z);
    const lim = this.radius - T.playerRadius;
    if (d > lim) {
      p.x *= lim / d;
      p.z *= lim / d;
    }
    p.mag = mag;
  }

  private push(p: Player) {
    if (p.out || p.cooldown > 0) return;
    p.cooldown = T.pushCooldown;
    this.ctx.sfx.whoosh();
    const fx = Math.sin(p.face);
    const fz = Math.cos(p.face);
    for (const o of this.players.values()) {
      if (o === p || o.out) continue;
      const dx = o.x - p.x;
      const dz = o.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > T.pushRange || d < 0.01) continue;
      if ((dx * fx + dz * fz) / d < 0.2) continue;
      o.vx += (dx / d) * T.pushForce;
      o.vz += (dz / d) * T.pushForce;
      o.pushedBy = { id: p.info.id, at: this.time };
      this.ctx.sfx.bump();
    }
  }

  private separate() {
    const list = [...this.players.values()].filter((p) => !p.out);
    const r2 = T.playerRadius * 2;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i]!;
        const b = list[j]!;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d >= r2 || d < 1e-4) continue;
        const push = (r2 - d) / 2;
        a.x -= (dx / d) * push;
        a.z -= (dz / d) * push;
        b.x += (dx / d) * push;
        b.z += (dz / d) * push;
      }
    }
  }

  private spawnBugs(dt: number) {
    this.spawnAcc += Math.min(T.spawnMax, T.spawnStart + T.spawnGain * this.time) * dt;
    while (this.spawnAcc >= 1) {
      this.spawnAcc -= 1;
      const a = this.rng.range(0, Math.PI * 2);
      const R = this.radius + 3;
      const x = Math.sin(a) * R;
      const z = Math.cos(a) * R;
      // alanın içinden geçen rastgele bir hedefe
      const ta = this.rng.range(0, Math.PI * 2);
      const tr = this.rng.range(0, this.radius * 0.7);
      const tx = Math.sin(ta) * tr;
      const tz = Math.cos(ta) * tr;
      const d = Math.hypot(tx - x, tz - z);
      const speed = Math.min(T.bugSpeedMax, this.rng.range(T.bugSpeed[0], T.bugSpeed[1]) + this.time * T.bugSpeedGain);
      const mesh = this.makeBug();
      this.scene.add(mesh);
      this.bugs.push({
        mesh, x, z, vx: ((tx - x) / d) * speed, vz: ((tz - z) / d) * speed, speed,
        homing: this.time > T.homingFrom && this.rng.next() < T.homingChance ? T.homingTime : 0,
      });
    }
  }

  private moveBugs(dt: number) {
    const alive = [...this.players.values()].filter((p) => !p.out);
    for (let k = this.bugs.length - 1; k >= 0; k--) {
      const b = this.bugs[k]!;
      if (b.homing > 0 && alive.length) {
        b.homing -= dt;
        let best = alive[0]!;
        let bd = Infinity;
        for (const p of alive) {
          const d = Math.hypot(p.x - b.x, p.z - b.z);
          if (d < bd) {
            bd = d;
            best = p;
          }
        }
        const dx = best.x - b.x;
        const dz = best.z - b.z;
        const d = Math.hypot(dx, dz) || 1;
        b.vx += ((dx / d) * b.speed - b.vx) * Math.min(1, dt * 0.8);
        b.vz += ((dz / d) * b.speed - b.vz) * Math.min(1, dt * 0.8);
      }
      b.x += b.vx * dt;
      b.z += b.vz * dt;
      b.mesh.position.set(b.x, 0.62, b.z);
      b.mesh.rotation.y = Math.atan2(b.vx, b.vz);
      b.mesh.children[0]!.rotation.z = Math.sin(this.time * 30 + k) * 0.25; // bacak kıpırtısı
      for (const p of alive) {
        if (p.invuln > 0) continue;
        if (Math.hypot(p.x - b.x, p.z - b.z) < T.playerRadius + T.bugRadius) this.bite(p, b);
      }
      if (Math.hypot(b.x, b.z) > this.radius + 6) {
        this.scene.remove(b.mesh);
        this.bugs.splice(k, 1);
      }
    }
  }

  private bite(p: Player, b: Bug) {
    if (p.shield > 0) {
      p.shield = 0;
      p.invuln = 1;
      this.bursts.emit(new THREE.Vector3(p.x, 1.4, p.z), '#5cd6f7', 40, 11);
      this.ctx.sfx.zap();
      return;
    }
    p.lives--;
    p.invuln = T.invulnTime;
    this.bursts.emit(new THREE.Vector3(p.x, 1.2, p.z), '#ff3355', 30, 9);
    this.shake.shake(0.5);
    p.spin = T.spinTime;
    p.popT = 1.2;
    p.pop.visible = true;
    const dx = p.x - b.x;
    const dz = p.z - b.z;
    const d = Math.hypot(dx, dz) || 1;
    p.vx += (dx / d) * 10;
    p.vz += (dz / d) * 10;
    this.ctx.sfx.hit();
    if (p.lives > 0) {
      return;
    }
    p.out = true;
    p.outTime = this.time;
    this.ctx.emit('bocek-isirdi', p.info.id);
    if (p.pushedBy && this.time - p.pushedBy.at <= T.pushBlame) {
      const by = this.players.get(p.pushedBy.id);
      this.ctx.emit('birini-dusurme', p.pushedBy.id, `${by?.info.name ?? '?'} itti, ${p.info.name} böceklere yem oldu`);
      this.callout(`${by?.info.name ?? '?'} → ${p.info.name}`);
    } else this.callout(`${p.info.name} yenildi!`);
    const place = [...this.players.values()].filter((o) => !o.out).length + 1;
    this.ctx.markDone(p.info.id, `Böcekler kazandı! ${place}. oldun`);
  }

  private place(dt: number) {
    for (const p of this.players.values()) {
      const root = p.char.root;
      if (p.popT > 0) {
        p.popT -= dt;
        p.pop.position.set(p.x, 4.4 + (1.2 - p.popT) * 1.5, p.z);
        p.pop.material.opacity = Math.min(1, p.popT * 2);
        if (p.popT <= 0) p.pop.visible = false;
      }
      // Süresi dolarken yanıp söner
      p.bubble.visible = !p.out && p.shield > 0 && (p.shield > 2 || Math.floor(p.shield * 6) % 2 === 0);
      p.bubble.position.set(p.x, 1.5, p.z);
      if (p.out) {
        const t = this.time - p.outTime;
        root.position.set(p.x, 0, p.z);
        root.scale.set(1 + t * 0.4, Math.max(0.15, 1 - t * 1.5), 1 + t * 0.4).multiplyScalar(CHAR_SCALE);
        root.visible = t < 2.5;
        continue;
      }
      root.position.set(p.x, 0, p.z);
      // Böcek çarpınca kendi etrafında döner: "vuruldum" belli olsun
      root.rotation.y = p.spin > 0 ? p.face + (1 - p.spin / T.spinTime) * Math.PI * 6 : p.face;
      root.visible = p.spin > 0 || p.invuln <= 0 || Math.floor(p.invuln * 10) % 2 === 0;
      p.char.animate(dt, p.mag);
    }
    spreadLabels([...this.players.values()].filter((p) => !p.out).map((p) => p.char), this.camera, dt, 3);
  }

  private bubbleMat = new THREE.MeshLambertMaterial({ color: '#5cd6f7', transparent: true, opacity: 0.38, depthWrite: false });
  private makeBubble(): THREE.Mesh {
    const m = new THREE.Mesh(BALL, this.bubbleMat);
    m.scale.setScalar(4.4);
    m.visible = false;
    this.scene.add(m);
    return m;
  }

  private popTex: THREE.CanvasTexture | null = null;
  private makePop(): THREE.Sprite {
    if (!this.popTex) {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 128;
      const g = c.getContext('2d')!;
      g.font = '900 72px Nunito, system-ui, "Segoe UI Emoji", sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineWidth = 10;
      g.strokeStyle = '#000';
      g.strokeText('-1 ❤️', 128, 66);
      g.fillStyle = '#ff3355';
      g.fillText('-1 ❤️', 128, 66);
      this.popTex = new THREE.CanvasTexture(c);
      this.popTex.colorSpace = THREE.SRGBColorSpace;
    }
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.popTex, transparent: true, depthTest: false }));
    sp.scale.set(4, 2, 1);
    sp.visible = false;
    sp.renderOrder = 20;
    this.scene.add(sp);
    return sp;
  }

  private bursts = new Bursts(0.55, 16);
  private shake = new Shake();
  private camBase = new THREE.Vector3();
  private hints = new HintThrottle(0.8);
  private item: { kind: ItemKind; sprite: THREE.Sprite; x: number; z: number; t: number } | null = null;
  private nextItem: number = T.itemEvery[0];
  /** Sıradaki güçler: üçü de bir kez çıkmadan aynısı gelmez */
  private itemBag: ItemKind[] = [];
  private nextSwarm: number = T.swarmEvery[0];
  /** Buzun kalan süresi (sn) */
  private ice = 0;

  /** Masada aynı anda tek güç durur; üstüne ilk basan alır */
  private updateItem(dt: number) {
    if (this.item) {
      const it = this.item;
      it.t -= dt;
      it.sprite.position.set(it.x, 1.4 + Math.sin(this.time * 5) * 0.3, it.z);
      const taker = [...this.players.values()].find((p) => !p.out && Math.hypot(p.x - it.x, p.z - it.z) < 1.8);
      if (taker) this.take(taker, it.kind);
      if (taker || it.t <= 0) {
        this.scene.remove(it.sprite);
        it.sprite.material.dispose();
        this.item = null;
      }
      return;
    }
    this.nextItem -= dt;
    if (this.nextItem > 0) return;
    this.nextItem = this.rng.range(T.itemEvery[0], T.itemEvery[1]);
    if (!this.itemBag.length) this.itemBag = this.rng.shuffle(Object.keys(ITEMS) as ItemKind[]);
    const kind = this.itemBag.pop()!;
    const a = this.rng.range(0, Math.PI * 2);
    const r = this.rng.range(0, this.radius * 0.7);
    const sprite = emojiSprite(ITEMS[kind].icon, 2.6);
    this.scene.add(sprite);
    this.item = { kind, sprite, x: Math.sin(a) * r, z: Math.cos(a) * r, t: T.itemStay };
  }

  private take(p: Player, kind: ItemKind) {
    const name = p.info.name;
    if (kind === 'shield') {
      p.shield = T.shieldTime;
      this.callout(`${name} kalkan aldı`);
      this.ctx.sfx.power();
      return;
    }
    if (kind === 'ice') {
      this.ice = T.iceTime;
      this.bursts.emit(new THREE.Vector3(p.x, 1, p.z), '#bff0ff', 50, 14);
      this.callout(`${name} böcekleri dondurdu`);
      this.ctx.sfx.power();
      return;
    }
    // Böcek ilacı: etrafındaki böcekleri temizler
    let killed = 0;
    for (let k = this.bugs.length - 1; k >= 0; k--) {
      const b = this.bugs[k]!;
      if (Math.hypot(b.x - p.x, b.z - p.z) >= T.sprayRadius) continue;
      this.bursts.emit(new THREE.Vector3(b.x, 0.6, b.z), '#7df9ff', 10, 6);
      this.scene.remove(b.mesh);
      this.bugs.splice(k, 1);
      killed++;
    }
    this.bursts.emit(new THREE.Vector3(p.x, 1, p.z), '#ffffff', 50, 12);
    this.callout(killed ? `${name}: ${killed} böcek!` : `${name} boşa sıktı`);
    this.ctx.sfx.whoosh();
  }

  /** Sürü 🕷️: bir yandan sıra halinde böcek akını */
  private updateSwarm(dt: number) {
    this.nextSwarm -= dt;
    if (this.nextSwarm > 0 || this.time > T.duration - 5) return;
    this.nextSwarm = this.rng.range(T.swarmEvery[0], T.swarmEvery[1]);
    const dir = this.rng.range(0, Math.PI * 2);
    const dx = Math.sin(dir);
    const dz = Math.cos(dir);
    const R = this.radius + 4;
    const speed = Math.min(T.bugSpeedMax, 6.5 + this.time * 0.03);
    const n = swarmCount(this.radius);
    for (let k = 0; k < n; k++) {
      const off = (k - (n - 1) / 2) * ((this.radius * 2) / n);
      const x = -dx * R + dz * off;
      const z = -dz * R - dx * off;
      const mesh = this.makeBug();
      this.scene.add(mesh);
      this.bugs.push({ mesh, x, z, vx: dx * speed, vz: dz * speed, speed, homing: 0 });
    }
    this.callout('SÜRÜ GELİYOR!', true);
    this.ctx.emit('kacin', undefined, 'Böcek sürüsü geliyor, kaçın!');
    this.ctx.sfx.fanfare();
  }

  private liveHints() {
    const alive = [...this.players.values()].filter((p) => !p.out).length;
    for (const p of this.players.values()) {
      if (p.out) continue;
      const hearts = `${'❤️'.repeat(p.lives)}${'🖤'.repeat(T.lives - p.lives)}`;
      this.hints.maybe(p.info.id, `${hearts} · Ayakta ${alive}/${this.players.size}${this.item ? ` · ${ITEMS[this.item.kind].icon} ${ITEMS[this.item.kind].hint}` : ''}`, (t) => this.ctx.setHint(p.info.id, t));
    }
  }

  private dangerR = T.arenaStart;
  private updateDanger() {
    if (Math.abs(this.dangerR - this.radius) < 0.25) return;
    this.dangerR = this.radius;
    this.danger.geometry.dispose();
    this.danger.geometry = new THREE.RingGeometry(this.radius, T.arenaStart, 64);
  }

  private makeBug(): THREE.Group {
    const g = new THREE.Group();
    const body = new THREE.Mesh(this.rng.pick(G.bugs), this.bugMat);
    body.castShadow = true;
    g.add(new THREE.Mesh(G.legs, this.bugMat), body);
    g.scale.setScalar(1.15);
    return g;
  }

  /** Yılbaşı sofrası: oyuncular masa örtüsünün üstünde, etrafta dev tabaklar. Böcekler sofraya üşüşür. */
  private buildScene() {
    const s = this.scene;
    s.background = new THREE.Color('#2b121c');
    s.add(this.bursts.points);
    s.add(new THREE.HemisphereLight('#fff0dc', '#8a5a50', 1.9));
    const lamp = withShadow(new THREE.DirectionalLight('#fff1d6', 2.3), 32);
    lamp.position.set(-18, 44, 16);
    s.add(lamp);

    const cloth = new THREE.Mesh(new THREE.CylinderGeometry(30, 30, 1, 72), [new THREE.MeshLambertMaterial({ color: '#b5142d' }), new THREE.MeshLambertMaterial({ map: clothTexture() }), new THREE.MeshLambertMaterial({ color: '#5a3020' })]);
    cloth.position.y = -0.5;
    cloth.receiveShadow = true;
    s.add(cloth);
    // Küçülen sınır ve dışında kalan bölge
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.018, 8, 96), new THREE.MeshBasicMaterial({ color: '#ffc93c' }));
    this.ring.rotation.x = Math.PI / 2;
    this.ring.position.y = 0.2;
    this.ring.scale.setScalar(this.radius);
    s.add(this.ring);
    this.danger = new THREE.Mesh(new THREE.RingGeometry(T.arenaStart, T.arenaStart + 0.01, 64), new THREE.MeshBasicMaterial({ color: '#6b0a1c', transparent: true, opacity: 0.6, side: THREE.DoubleSide }));
    this.danger.rotation.x = -Math.PI / 2;
    this.danger.position.y = 0.05;
    s.add(this.danger);

    const kit = new Kit();
    const spot = (deg: number, r: number) => {
      const a = (deg * Math.PI) / 180;
      kit.at(Math.sin(a) * r, 0, -Math.cos(a) * r, -a);
      return new THREE.Vector3(Math.sin(a) * r, 0, -Math.cos(a) * r);
    };
    const plate = (r: number, color = '#fffaf0') => kit.mat('cyl', color, 0, 0.18, 0, r * 2, 0.36, r * 2).mat('cyl', '#f0dfc2', 0, 0.38, 0, r * 1.45, 0.08, r * 1.45);
    // Hindi (arkada, ortada)
    spot(0, 23.5);
    plate(5.2);
    kit.mat('ball', '#b8662a', 0, 2.3, 0, 7, 4.6, 5.4).mat('ball', '#c97833', 0, 3.2, 0.4, 5, 3.4, 4.2);
    for (const x of [-1, 1]) kit.mat('ball', '#b8662a', x * 3.2, 1.8, 1.2, 2.6, 2.4, 3.4).mat('cyl', '#fff3d9', x * 4.6, 2.2, 2.4, 0.5, 2.4, 0.5, { rz: -x * 1.1 }).mat('ball', '#fff3d9', x * 5.6, 2.7, 2.4, 0.95);
    for (let k = 0; k < 9; k++) kit.mat('ball', k % 2 ? '#7fae3a' : '#d8432f', Math.cos(k * 0.35 + 0.17) * 4.7, 0.75, Math.sin(k * 0.35 + 0.17) * 4.7, 1);
    // Mandalina kâsesi
    spot(38, 24);
    kit.mat('cyl', '#3a6bff', 0, 0.9, 0, 6.4, 1.8, 6.4).mat('cyl', '#fffaf0', 0, 1.75, 0, 6.8, 0.3, 6.8);
    ([[0, 2.6, 0], [1.7, 2.4, 0.5], [-1.7, 2.4, 0.3], [0.5, 2.4, 1.8], [-0.7, 2.4, -1.6], [0.9, 2.4, -1.4], [0.1, 3.9, 0.2]] as const).forEach(([x, y, z]) => kit.mat('ball', '#ff8a1f', x, y, z, 2.1, 1.85, 2.1).mat('ball', '#3f7a2a', x, y + 0.92, z, 0.4, 0.2, 0.4));
    // Pasta 2027
    const cake = spot(-38, 24);
    plate(4.3);
    kit.mat('cyl', '#7a3f22', 0, 1.7, 0, 6.6, 2.6, 6.6).mat('cyl', '#fff3f3', 0, 3.05, 0, 6.9, 0.5, 6.9).mat('cyl', '#7a3f22', 0, 4, 0, 4.4, 1.6, 4.4).mat('cyl', '#fff3f3', 0, 4.95, 0, 4.7, 0.4, 4.7);
    for (let k = 0; k < 10; k++) kit.mat('ball', '#d81e3a', Math.sin(k * 0.628) * 2.85, 3.5, Math.cos(k * 0.628) * 2.85, 0.75);
    for (const x of [-1.2, 0, 1.2]) kit.mat('cyl', '#ffc93c', x, 5.9, 0, 0.3, 1.7, 0.3).glow('cone', '#ffdf6a', x, 7.05, 0, 0.42, 0.8, 0.42);
    const flame = halo('#ffb347', 7);
    flame.position.set(cake.x, 7, cake.z);
    s.add(flame, sign('2027', '#7a3f22', '#ffc93c', 4.2, 1.5, cake.x + Math.sin((38 * Math.PI) / 180) * 3.45, 1.7, cake.z + Math.cos((38 * Math.PI) / 180) * 3.45, (38 * Math.PI) / 180));
    // İnce belli çaylar
    for (const deg of [68, 292, 128, 232]) {
      spot(deg, 23);
      kit.mat('cyl', '#fffaf0', 0, 0.15, 0, 5, 0.3, 5).mat('cyl', '#d81e3a', 0, 0.32, 0, 4.2, 0.06, 4.2).mat('cyl', '#9c2a12', 0, 1.2, 0, 2, 1.9, 2).mat('cyl', '#b5391a', 0, 2.4, 0, 1.65, 0.8, 1.65).mat('cyl', '#c4491f', 0, 3.2, 0, 2.1, 1, 2.1).mat('cyl', '#f4e2d6', 0, 3.85, 0, 2.3, 0.3, 2.3);
      kit.mat('box', '#d9dde8', 1.9, 0.45, 0.4, 0.4, 0.14, 3.2, { ry: 0.5 }).mat('box', '#ffffff', -1.7, 0.7, 0.6, 0.8);
    }
    // Baklava tepsisi
    spot(98, 24);
    kit.mat('box', '#c7ccd8', 0, 0.3, 0, 8, 0.6, 5.6);
    for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) kit.mat('box', '#d99a3a', -2.7 + i * 1.8, 0.95, -1.7 + k * 1.7, 1.45, 0.9, 1.3).mat('ball', '#7fae3a', -2.7 + i * 1.8, 1.45, -1.7 + k * 1.7, 0.6, 0.3, 0.6);
    // Kuruyemiş
    spot(262, 24);
    kit.mat('cyl', '#1f7a5c', 0, 0.8, 0, 6.2, 1.6, 6.2).mat('cyl', '#fffaf0', 0, 1.55, 0, 6.5, 0.25, 6.5);
    for (let k = 0; k < 26; k++) kit.mat('ball', ['#c98a4a', '#a8662f', '#e0c08a', '#8f9a4a'][k % 4]!, Math.sin(k * 2.4) * Math.sqrt(k) * 0.52, 1.9 + (26 - k) * 0.03, Math.cos(k * 2.4) * Math.sqrt(k) * 0.52, 0.95, 0.75, 1.1);
    // Tombala kartları ve pullar (öndeler: alçak)
    for (const [deg, r, tilt] of [[160, 23, 0.3], [198, 23.4, -0.25]] as const) {
      spot(deg, r);
      kit.mat('box', deg === 160 ? '#ffc93c' : '#7fe0ff', 0, 0.1, 0, 7.4, 0.2, 3.8, { ry: tilt });
      for (let i = 0; i < 9; i++) for (let k = 0; k < 3; k++) if ((i * 2 + k * 5) % 9 < 5) kit.mat('box', '#fffaf0', (i - 4) * 0.74 * Math.cos(tilt) + (k - 1) * 1.05 * Math.sin(tilt), 0.23, (k - 1) * 1.05 * Math.cos(tilt) - (i - 4) * 0.74 * Math.sin(tilt), 0.62, 0.05, 0.9, { ry: tilt });
    }
    for (let k = 0; k < 5; k++) {
      spot(172 + k * 4, 21 + (k % 2) * 1.6);
      kit.mat('cyl', ['#d81e3a', '#1f7a5c', '#ff8a1f'][k % 3]!, 0, 0.2, 0, 1.3, 0.35, 1.3);
    }
    s.add(kit.build());
  }

  private buildHud() {
    const root = document.createElement('div');
    root.className = 'race-hud bug-hud';
    root.innerHTML = '<div class="timer"></div><div class="pos"></div><div class="count"></div><div class="callout"></div>';
    this.ctx.hud.append(root);
    this.hud = {
      root,
      timer: root.querySelector('.timer')!,
      list: root.querySelector('.pos')!,
      count: root.querySelector('.count')!,
      callout: root.querySelector('.callout')!,
    };
    this.hud.callout.style.display = 'none';
  }

  /**
   * Masa ekranın ortasında durur. Oyun alanının kenarı soldaki can listesine değecekse görüntü ortadan küçülür:
   * kimse listenin altında kalmaz. (Eskiden görüntü sağa kaydırılıyordu, masa yamuk duruyordu.)
   */
  private fit(): number {
    const list = this.hud.list.getBoundingClientRect();
    const W = window.innerWidth;
    const H = window.innerHeight;
    const key = `${Math.round(list.right)},${Math.round(list.bottom)},${W},${H}`;
    if (key === this.fitKey) return this.fitZoom;
    this.fitKey = key;
    const cam = this.camera.clone();
    cam.aspect = W / H;
    cam.updateProjectionMatrix();
    cam.position.copy(this.camBase);
    cam.updateMatrixWorld();
    // Alanın çevresi, karakter payıyla: ayak hizası ve baş hizası
    const edge: THREE.Vector3[] = [];
    for (let k = 0; k < 48; k++) {
      const a = (k / 48) * Math.PI * 2;
      for (const y of [0, 2.6]) edge.push(new THREE.Vector3(Math.sin(a) * (T.arenaStart + 1), y, Math.cos(a) * (T.arenaStart + 1)).project(cam));
    }
    this.fitZoom = clearZoom(edge, { x: (list.right / W) * 2 - 1, y: 1 - (list.bottom / H) * 2 });
    return this.fitZoom;
  }

  /** big: herkesi ilgilendiren uyarı ortada; kişilerin haberi üst şeritte, sahneyi örtmez */
  private callout(text: string, big = false) {
    this.hud.callout.classList.toggle('big', big);
    this.hud.callout.textContent = text;
    this.hud.callout.style.display = 'block';
    this.calloutT = 2.2;
  }

  private updateHud(dt: number, force = false) {
    this.calloutT -= dt;
    if (this.calloutT <= 0) this.hud.callout.style.display = 'none';
    this.hudT -= dt;
    if (this.hudT > 0 && !force) return;
    this.hudT = 0.2;
    const left = Math.max(0, T.duration - this.time);
    this.hud.timer.textContent = String(Math.ceil(left));
    this.hud.timer.classList.toggle('warn', left <= 10);
    const rows = [...this.players.values()]
      .sort((a, b) => Number(a.out) - Number(b.out) || b.lives - a.lives || b.outTime - a.outTime)
      .map((p) => {
        const hearts = p.out ? '💀' : `${p.shield > 0 ? '🛡️' : ''}${'❤️'.repeat(p.lives)}`;
        const name = p.info.name.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
        return `<div class="${p.out ? 'gone' : ''}">${avatarSvg(p.info)}<span>${name}</span><span class="it">${hearts}</span></div>`;
      });
    this.hud.list.innerHTML = rows.join('');
    if (this.view) this.view.zoom = this.fit();
  }
}

/** Pötikare masa örtüsü, ortada dantel */
function clothTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 1536;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff3df';
  g.fillRect(0, 0, 1536, 1536);
  const N = 32;
  const w = 1536 / N;
  for (let i = 0; i < N; i++) {
    g.fillStyle = '#d2364a80';
    if (i % 2) {
      g.fillRect(i * w, 0, w, 1536);
      g.fillRect(0, i * w, 1536, w);
    }
  }
  // Oyun alanı: açık renkli yuvarlak dantel (karakterler ve böcekler üstünde rahat seçilsin)
  const R = (T.arenaStart / 30) * 768;
  g.fillStyle = '#fff8ea';
  g.beginPath();
  g.arc(768, 768, R, 0, 7);
  g.fill();
  for (let k = 0; k < 60; k++) {
    const a = (k / 60) * Math.PI * 2;
    g.beginPath();
    g.arc(768 + Math.cos(a) * R, 768 + Math.sin(a) * R, 24, 0, 7);
    g.fill();
  }
  g.strokeStyle = '#ecd2ae';
  g.lineWidth = 5;
  for (const r of [0.94, 0.72, 0.5, 0.28]) {
    g.beginPath();
    for (let k = 0; k <= 240; k++) {
      const a = (k / 240) * Math.PI * 2;
      const q = R * r + Math.sin(a * 24) * 9;
      g.lineTo(768 + Math.cos(a) * q, 768 + Math.sin(a) * q);
    }
    g.stroke();
  }
  g.fillStyle = '#ecd2ae';
  for (let ring = 0; ring < 3; ring++) {
    for (let k = 0; k < 24; k++) {
      const a = ((k + (ring % 2) / 2) / 24) * Math.PI * 2;
      const q = R * (0.83 - ring * 0.22);
      g.beginPath();
      g.arc(768 + Math.cos(a) * q, 768 + Math.sin(a) * q, 11, 0, 7);
      g.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
