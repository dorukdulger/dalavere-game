import * as THREE from 'three';
import { PLAYER_COLORS } from '../../../shared/constants';
import { emptyInput, type PlayerInfo, type PlayerInput } from '../../../shared/protocol';
import { Character, sharedResources } from '../../../shared/characters';
import { makeRng, type Rng } from '../../../shared/rng';
import { buildings, disposeTree, ground, nightScene, Snowfall, trees } from '../../../shared/world';
import { Bursts, HintThrottle, Shake, emojiSprite } from '../../fx';
import type { GameContext, MiniGame, MiniGameResult } from '../types';

export const META = {
  id: 'bug-invasion',
  title: 'Böcek İstilası',
  rule: 'Böceklere değmeden en uzun dayanan kazanır.',
  icon: '🪲',
  tags: ['Sabit kamera', 'Hayatta kal'],
};

export const BUG_TUNING = {
  duration: 50,
  /** Böcek ilacı: arada bir çıkar, alan etrafındaki böcekleri temizler */
  sprayEvery: [6, 9] as const,
  sprayRadius: 6.5,
  /** Sürü: bir yandan sıra halinde böcek akını */
  swarmEvery: [11, 15] as const,
  swarmSize: 9,
  lives: 3,
  moveSpeed: 8.5,
  playerRadius: 0.85,
  /** Alan yarıçapı: başlangıç, en küçük, saniyede küçülme */
  arenaStart: 17,
  arenaMin: 6.5,
  arenaShrink: 0.19,
  /** Böcek doğma hızı (adet/sn): başlangıç + zamanla artış */
  spawnStart: 0.9,
  spawnGain: 0.05,
  bugSpeed: [4, 7] as const,
  bugSpeedGain: 0.06,
  bugRadius: 0.75,
  /** Bu saniyeden sonra bazı böcekler oyuncuya yönelir */
  homingFrom: 20,
  homingChance: 0.35,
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
  pop: THREE.Sprite;
  popT: number;
  out: boolean;
  outTime: number;
  pushedBy: { id: string; at: number } | null;
  input: PlayerInput;
  prevPush: boolean;
  mag: number;
}

interface Bug { mesh: THREE.Group; x: number; z: number; vx: number; vz: number; homing: boolean; speed: number }
interface Bot { wx: number; wz: number; t: number }

const G = {
  body: new THREE.SphereGeometry(0.75, 12, 8),
  head: new THREE.SphereGeometry(0.42, 10, 8),
  eye: new THREE.SphereGeometry(0.13, 8, 6),
  leg: new THREE.BoxGeometry(1.9, 0.08, 0.1),
  ant: new THREE.CylinderGeometry(0.03, 0.03, 0.7, 4),
};

export class BugInvasion implements MiniGame {
  id = META.id;
  title = META.title;
  rule = META.rule;
  controlsLegend = ['🕹️ Yön çubuğu: kaç', '💥 İT: yanındakini böceklere it', '3 can · böcek çarparsa dönersin'];
  layout = {
    stick: true,
    buttons: [{ id: 'push', label: '💥 İT', side: 'right' as const, color: '#ff8c1a' }],
  };

  private ctx!: GameContext;
  private rng!: Rng;
  private scene = nightScene();
  private camera = new THREE.PerspectiveCamera(50, 16 / 9, 1, 500);
  private players = new Map<string, Player>();
  private bugs: Bug[] = [];
  private bugMats: THREE.Material[] = [];
  private eyeMat = new THREE.MeshBasicMaterial({ color: '#ff2a2a' });
  private legMat = new THREE.MeshBasicMaterial({ color: '#111111' });
  private ring!: THREE.Mesh;
  private danger!: THREE.Mesh;
  private snow = new Snowfall(1000, 40, 30);
  private disposables: { dispose(): void }[] = [];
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
      this.scene.add(char.root);
      this.players.set(info.id, {
        info, char, x: Math.sin(a) * 6, z: Math.cos(a) * 6, vx: 0, vz: 0, face: a + Math.PI,
        lives: T.lives, invuln: 0, cooldown: 0, spin: 0, pop: this.makePop(), popT: 0, out: false, outTime: 0, pushedBy: null,
        input: emptyInput(), prevPush: false, mag: 0,
      });
    });
    this.camera.position.set(0, 33, 24);
    this.camera.lookAt(0, 0, 1.5);
    this.camBase.copy(this.camera.position);
    this.buildHud();
    this.place(0);
    ctx.stage.show({ scene: this.scene, camera: this.camera });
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
    this.snow.update(dt, this.camera.position);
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
    this.spawnBugs(dt);
    this.moveBugs(dt);
    this.updateSpray(dt);
    this.updateSwarm(dt);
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
    Object.values(G).forEach((g) => keep.add(g));
    this.disposables.forEach((d) => d.dispose());
    disposeTree(this.scene, keep);
    this.bugMats.forEach((m) => m.dispose());
    this.eyeMat.dispose();
    this.legMat.dispose();
    this.snow.dispose();
    this.bursts.dispose();
    if (this.spray) this.spray.sprite.material.dispose();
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
    if (this.spray) {
      mx += (this.spray.x - p.x) * 0.25;
      mz += (this.spray.z - p.z) * 0.25;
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
    this.spawnAcc += (T.spawnStart + T.spawnGain * this.time) * dt;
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
      const speed = this.rng.range(T.bugSpeed[0], T.bugSpeed[1]) + this.time * T.bugSpeedGain;
      const mesh = this.makeBug();
      this.scene.add(mesh);
      this.bugs.push({
        mesh, x, z, vx: ((tx - x) / d) * speed, vz: ((tz - z) / d) * speed, speed,
        homing: this.time > T.homingFrom && this.rng.next() < T.homingChance,
      });
    }
  }

  private moveBugs(dt: number) {
    const alive = [...this.players.values()].filter((p) => !p.out);
    for (let k = this.bugs.length - 1; k >= 0; k--) {
      const b = this.bugs[k]!;
      if (b.homing && alive.length) {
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
      b.mesh.position.set(b.x, 0.35, b.z);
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
      this.ctx.emit('birini-dusurme', p.pushedBy.id, `😈 ${by?.info.name ?? '?'} itti, ${p.info.name} böceklere yem oldu`);
      this.callout(`😈 ${by?.info.name ?? '?'} → ${p.info.name}`);
    } else this.callout(`🪲 ${p.info.name} yenildi!`);
    const place = [...this.players.values()].filter((o) => !o.out).length + 1;
    this.ctx.markDone(p.info.id, `Böcekler kazandı 🪲 ${place}. oldun`);
  }

  private place(dt: number) {
    for (const p of this.players.values()) {
      const root = p.char.root;
      if (p.popT > 0) {
        p.popT -= dt;
        p.pop.position.set(p.x, 3.6 + (1.2 - p.popT) * 1.5, p.z);
        p.pop.material.opacity = Math.min(1, p.popT * 2);
        if (p.popT <= 0) p.pop.visible = false;
      }
      if (p.out) {
        const t = this.time - p.outTime;
        root.position.set(p.x, 0, p.z);
        root.scale.set(1 + t * 0.4, Math.max(0.15, 1 - t * 1.5), 1 + t * 0.4);
        root.visible = t < 2.5;
        continue;
      }
      root.position.set(p.x, 0, p.z);
      // Böcek çarpınca kendi etrafında döner: "vuruldum" belli olsun
      root.rotation.y = p.spin > 0 ? p.face + (1 - p.spin / T.spinTime) * Math.PI * 6 : p.face;
      root.visible = p.spin > 0 || p.invuln <= 0 || Math.floor(p.invuln * 10) % 2 === 0;
      p.char.animate(dt, p.mag);
    }
  }

  private popTex: THREE.CanvasTexture | null = null;
  private makePop(): THREE.Sprite {
    if (!this.popTex) {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 128;
      const g = c.getContext('2d')!;
      g.font = '900 72px system-ui, "Segoe UI Emoji", sans-serif';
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
  private spray: { sprite: THREE.Sprite; x: number; z: number; t: number } | null = null;
  private nextSpray: number = T.sprayEvery[0];
  private nextSwarm: number = T.swarmEvery[0];

  /** Böcek ilacı 🧯: üstüne basan, etrafındaki böcekleri temizler */
  private updateSpray(dt: number) {
    if (this.spray) {
      const sp = this.spray;
      sp.t -= dt;
      sp.sprite.position.set(sp.x, 1.4 + Math.sin(this.time * 5) * 0.3, sp.z);
      const taker = [...this.players.values()].find((p) => !p.out && Math.hypot(p.x - sp.x, p.z - sp.z) < 1.8);
      if (taker) {
        let killed = 0;
        for (let k = this.bugs.length - 1; k >= 0; k--) {
          const b = this.bugs[k]!;
          if (Math.hypot(b.x - taker.x, b.z - taker.z) < T.sprayRadius) {
            this.bursts.emit(new THREE.Vector3(b.x, 0.6, b.z), '#7df9ff', 10, 6);
            this.scene.remove(b.mesh);
            this.bugs.splice(k, 1);
            killed++;
          }
        }
        this.bursts.emit(new THREE.Vector3(taker.x, 1, taker.z), '#ffffff', 50, 12);
        this.callout(`🧯 ${taker.info.name} ilaçladı! (${killed} böcek)`);
        this.ctx.sfx.whoosh();
      }
      if (taker || sp.t <= 0) {
        this.scene.remove(sp.sprite);
        sp.sprite.material.dispose();
        this.spray = null;
      }
      return;
    }
    this.nextSpray -= dt;
    if (this.nextSpray > 0) return;
    this.nextSpray = this.rng.range(T.sprayEvery[0], T.sprayEvery[1]);
    const a = this.rng.range(0, Math.PI * 2);
    const r = this.rng.range(0, this.radius * 0.7);
    const sprite = emojiSprite('🧯', 2.6);
    this.scene.add(sprite);
    this.spray = { sprite, x: Math.sin(a) * r, z: Math.cos(a) * r, t: 6 };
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
    const speed = 7 + this.time * 0.05;
    for (let k = 0; k < T.swarmSize; k++) {
      const off = (k - (T.swarmSize - 1) / 2) * (this.radius * 2 / T.swarmSize);
      const x = -dx * R + dz * off;
      const z = -dz * R - dx * off;
      const mesh = this.makeBug();
      this.scene.add(mesh);
      this.bugs.push({ mesh, x, z, vx: dx * speed, vz: dz * speed, speed, homing: false });
    }
    this.callout('🕷️ SÜRÜ GELİYOR!');
    this.ctx.emit('kacin', undefined, '🕷️ Böcek sürüsü geliyor, kaçın!');
    this.ctx.sfx.fanfare();
  }

  private liveHints() {
    const alive = [...this.players.values()].filter((p) => !p.out).length;
    for (const p of this.players.values()) {
      if (p.out) continue;
      const hearts = `${'❤️'.repeat(p.lives)}${'🖤'.repeat(T.lives - p.lives)}`;
      this.hints.maybe(p.info.id, `${hearts} · Ayakta ${alive}/${this.players.size}${this.spray ? ' · 🧯 ilaca koş!' : ''}`, (t) => this.ctx.setHint(p.info.id, t));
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
    const legs = new THREE.Group();
    for (const z of [-0.35, 0, 0.35]) {
      const l = new THREE.Mesh(G.leg, this.legMat);
      l.position.z = z;
      legs.add(l);
    }
    g.add(legs);
    const mat = this.rng.pick(this.bugMats);
    const body = new THREE.Mesh(G.body, mat);
    body.scale.set(0.9, 0.55, 1.25);
    const head = new THREE.Mesh(G.head, mat);
    head.position.set(0, 0.1, 0.95);
    g.add(body, head);
    for (const s of [-1, 1]) {
      const e = new THREE.Mesh(G.eye, this.eyeMat);
      e.position.set(s * 0.2, 0.3, 1.25);
      const a = new THREE.Mesh(G.ant, mat);
      a.position.set(s * 0.18, 0.55, 1.15);
      a.rotation.set(0.7, 0, s * 0.4);
      g.add(e, a);
    }
    g.scale.setScalar(1.1);
    return g;
  }

  private buildScene() {
    const s = this.scene;
    const rng = this.rng;
    s.fog = new THREE.Fog('#0a0f33', 50, 140);
    s.add(this.snow.points);
    s.add(this.bursts.points);
    s.add(ground(300, '#cfdaf5'));
    // Buz pisti
    const rink = new THREE.Mesh(new THREE.CylinderGeometry(T.arenaStart, T.arenaStart, 0.3, 64), new THREE.MeshStandardMaterial({ color: '#9fd8ff', roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.9 }));
    rink.position.y = 0.0;
    s.add(rink);
    // Küçülen neon sınır ve dışında kırmızı tehlike halkası
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.022, 8, 96), new THREE.MeshBasicMaterial({ color: '#ff3fa4' }));
    this.ring.rotation.x = Math.PI / 2;
    this.ring.position.y = 0.3;
    this.ring.scale.setScalar(this.radius);
    s.add(this.ring);
    // Küçülen alanın dışında kalan buz: kırmızı
    this.danger = new THREE.Mesh(new THREE.RingGeometry(T.arenaStart, T.arenaStart + 0.01, 64), new THREE.MeshBasicMaterial({ color: '#ff2040', transparent: true, opacity: 0.45, side: THREE.DoubleSide }));
    this.danger.rotation.x = -Math.PI / 2;
    this.danger.position.y = 0.17;
    s.add(this.danger);
    // Çevre
    const specs = [];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const d = rng.range(45, 60);
      specs.push({ x: Math.sin(a) * d, z: Math.cos(a) * d, w: rng.range(8, 14), d: rng.range(8, 14), h: rng.range(12, 40), rot: a });
    }
    const b = buildings(specs, rng);
    const tspecs = [];
    for (let i = 0; i < 40; i++) {
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(22, 34);
      tspecs.push({ x: Math.sin(a) * d, z: Math.cos(a) * d, s: rng.range(0.8, 1.5) });
    }
    const tr = trees(tspecs);
    s.add(b, tr);
    this.disposables.push(b, tr);
    this.bugMats = ['#3d8a2a', '#6a2a8a', '#8a3a1a', '#1a5a6a'].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.3, metalness: 0.4 }));
  }

  private buildHud() {
    const root = document.createElement('div');
    root.className = 'race-hud';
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

  private callout(text: string) {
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
        const color = PLAYER_COLORS[p.info.colorIndex]?.hex ?? '#fff';
        const hearts = p.out ? '💀' : '❤️'.repeat(p.lives);
        const name = p.info.name.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
        return `<div class="${p.out ? 'gone' : ''}"><span class="sw" style="background:${color}"></span><span>${name}</span><span class="it">${hearts}</span></div>`;
      });
    this.hud.list.innerHTML = rows.join('');
  }
}
