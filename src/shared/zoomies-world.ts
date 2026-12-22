/**
 * Zoomies 3B dünyası: TV (köşeden yukarıdan) ve telefon (motorun arkasından) AYNI sahneyi çizer.
 * Çizgi film + Tron havası: mor zemin, kalın turuncu ızgara, turkuaz duvarlar, gün batımı göğü,
 * oyuncu renginde pastel ışık duvarları. Yalnızca tarayıcıda çalışır (three.js).
 */
import * as THREE from 'three';

export interface WorldRider {
  id: string;
  color: string;
  name: string;
  x: number;
  z: number;
  /** 0 kuzey (−z), 1 doğu, 2 güney, 3 batı; dönüş yumuşatılır */
  d: number;
  alive: boolean;
  ghost: boolean;
  boost: boolean;
  /** iz köşeleri (x0,z0,x1,z1,…); son köşeden başa (x,z) parça kendiliğinden çizilir. Kopyalanmaz. */
  trail: readonly number[];
  /** izin canlılığı 0..1 (ölünce söner); 0 = gizli */
  fade: number;
}

export interface WorldOptions {
  mode: 'tv' | 'phone';
  /** telefonda kendi adın motorun üstünde yazmaz */
  me?: string;
  bikeScale?: number;
  labelScale?: number;
}

interface Theme {
  floor: string;
  grid: string;
  outer: string;
}

/** Her tur başka zemin (ızgara hep turuncu tonlarında) */
export const THEMES: readonly Theme[] = [
  { floor: '#3b2254', grid: '#eb9b2f', outer: '#1c1030' },
  { floor: '#2a3a48', grid: '#eb9b2f', outer: '#131c26' },
  { floor: '#1f4048', grid: '#f4c34f', outer: '#0f2228' },
  { floor: '#4a2142', grid: '#ffae3c', outer: '#220e1f' },
  { floor: '#28295e', grid: '#ff9a45', outer: '#12132e' },
];

const SKY_TOP = '#2a1a52';
const HAZE = '#f3a275';
const WALL = '#4fd8c4';
const WALL_DANGER = '#ff4f7b';
/** ızgara hücresi (birim) */
const CELL = 6;

/** Yüzeye göre gölgeli kutu: üst parlak, yanlar koyu (ışıksız çizgi film görünümü) */
function shadedBox(): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(1, 1, 1);
  const n = g.attributes.normal!;
  const col = new Float32Array(n.count * 3);
  for (let i = 0; i < n.count; i++) {
    const y = n.getY(i);
    // Yanlar aynı tonda: köşelerde üst üste binen yüzler titremesin
    const v = y > 0.5 ? 1 : y < -0.5 ? 0.28 : 0.5;
    col.set([v, v, v], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

function gridTexture(t: Theme): THREE.CanvasTexture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.fillStyle = t.floor;
  g.fillRect(0, 0, S, S);
  // Hücrenin ortasında hafif açık kare: zemin düz görünmesin
  g.fillStyle = '#ffffff08';
  g.fillRect(S * 0.08, S * 0.08, S * 0.84, S * 0.84);
  g.fillStyle = t.grid;
  const w = 5;
  g.fillRect(0, 0, S, w);
  g.fillRect(0, S - w, S, w);
  g.fillRect(0, 0, w, S);
  g.fillRect(S - w, 0, w, S);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** Gün batımı göğü + şehir silüeti (silindirin içine sarılır, kenarları dikişsiz) */
function skyTexture(): THREE.CanvasTexture {
  const W = 1024;
  const Hh = 512;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = Hh;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, Hh);
  grad.addColorStop(0, SKY_TOP);
  grad.addColorStop(0.45, '#6b3a8c');
  grad.addColorStop(0.74, '#e2706a');
  grad.addColorStop(0.9, HAZE);
  grad.addColorStop(1, HAZE);
  g.fillStyle = grad;
  g.fillRect(0, 0, W, Hh);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const layer = (color: string, minH: number, maxH: number, windows: boolean) => {
    let x = 0;
    while (x < W) {
      const bw = 18 + rnd() * 46;
      const bh = minH + rnd() * (maxH - minH);
      for (const off of [-W, 0, W]) {
        g.fillStyle = color;
        g.fillRect(x + off, Hh - bh, bw, bh);
        if (windows) {
          g.fillStyle = '#ffd27a';
          for (let wy = Hh - bh + 6; wy < Hh - 6; wy += 9) {
            for (let wx = x + 4; wx < x + bw - 5; wx += 8) if (((wx * 7 + wy * 13) | 0) % 5 === 0) g.fillRect(wx + off, wy, 3, 4);
          }
        }
      }
      x += bw + rnd() * 6;
    }
  };
  layer('#9a4a7c', 30, 70, false);
  layer('#3a1f4f', 14, 52, true);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.x = 3;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** fixed: ekranda hep aynı boyda (telefonda yakındaki ad devleşmesin, uzaktaki okunsun) */
function labelSprite(name: string, color: string, fixed: boolean): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.font = '900 38px Nunito, system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineWidth = 9;
  g.strokeStyle = '#1d1733';
  g.strokeText(name.slice(0, 12), 128, 34);
  g.fillStyle = color;
  g.fillText(name.slice(0, 12), 128, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, toneMapped: false, fog: false, sizeAttenuation: !fixed }));
  s.renderOrder = 10;
  return s;
}

interface Bike {
  group: THREE.Group;
  tilt: THREE.Group;
  flame: THREE.Mesh;
  ghost: THREE.Mesh;
  label: THREE.Sprite | null;
  yaw: number;
  trail: THREE.Color;
  spark: THREE.Color;
  sparkAcc: number;
}

interface Spark {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  max: number;
  size: number;
  grav: number;
  rot: number;
  spin: number;
  c: THREE.Color;
}

/** Elmas biçimli parçacıklar (dash izi, çarpma patlaması) — tek çizim çağrısı */
class Sparks {
  readonly mesh: THREE.InstancedMesh;
  private ps: Spark[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();

  constructor(private cap = 420) {
    this.mesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ toneMapped: false }), cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, new THREE.Color('#ffffff'));
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  emit(x: number, y: number, z: number, c: THREE.Color, o: { n: number; speed: number; life: number; size: number; grav: number; dir?: [number, number] }) {
    for (let i = 0; i < o.n; i++) {
      if (this.ps.length >= this.cap) this.ps.shift();
      const a = Math.random() * Math.PI * 2;
      const sp = o.speed * (0.35 + Math.random() * 0.65);
      const up = Math.random();
      let vx = Math.cos(a) * sp;
      let vz = Math.sin(a) * sp;
      if (o.dir) {
        vx = vx * 0.35 + o.dir[0] * sp;
        vz = vz * 0.35 + o.dir[1] * sp;
      }
      const life = o.life * (0.6 + Math.random() * 0.4);
      this.ps.push({ x, y, z, vx, vy: up * sp * 0.9 + 1, vz, life, max: life, size: o.size * (0.6 + Math.random() * 0.5), grav: o.grav, rot: Math.random() * 6, spin: (Math.random() - 0.5) * 12, c });
    }
  }

  update(dt: number) {
    let n = 0;
    let w = 0;
    for (const s of this.ps) {
      s.life -= dt;
      if (s.life <= 0) continue;
      this.ps[w++] = s;
      s.vy -= s.grav * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      if (s.y < 0.15) {
        s.y = 0.15;
        s.vy *= -0.4;
        s.vx *= 0.8;
        s.vz *= 0.8;
      }
      s.rot += s.spin * dt;
      const k = s.size * Math.min(1, (s.life / s.max) * 2);
      this.e.set(0, s.rot, Math.PI / 4);
      this.q.setFromEuler(this.e);
      this.m.compose(this.p.set(s.x, s.y, s.z), this.q, this.s.set(k * 0.7, k, k * 0.7));
      this.mesh.setMatrixAt(n, this.m);
      this.mesh.setColorAt(n, s.c);
      n++;
    }
    this.ps.length = w;
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

export class ZoomWorld {
  readonly scene = new THREE.Scene();
  readonly wallH: number;
  readonly trailW: number;
  private bikeScale: number;
  private labelScale: number;
  private floorMat = new THREE.MeshBasicMaterial({ toneMapped: false });
  private outerMat = new THREE.MeshBasicMaterial({ toneMapped: false });
  private wallMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, color: WALL });
  private dangerMat = new THREE.MeshBasicMaterial({ color: '#ff2a55', transparent: true, opacity: 0.22, depthWrite: false, toneMapped: false });
  private trailMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  private boxGeo = shadedBox();
  private trails: THREE.InstancedMesh | null = null;
  private trailCap = 0;
  private walls: THREE.Mesh[] = [];
  private danger: THREE.Mesh[] = [];
  private bikes = new Map<string, Bike>();
  private sparks = new Sparks();
  private theme = -1;
  private floorColor = new THREE.Color();
  private snapYaw = true;
  private half: number;
  private outerSize = 0;
  private geo = {
    sphere: new THREE.SphereGeometry(1, 24, 16),
    circle: new THREE.CircleGeometry(1, 28),
    cone: new THREE.ConeGeometry(1, 1, 12),
    box: new THREE.BoxGeometry(1, 1, 1),
    plane: new THREE.PlaneGeometry(1, 1),
  };
  private shared = {
    canopy: new THREE.MeshToonMaterial({ color: '#1d1733' }),
    shadow: new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.3, depthWrite: false, toneMapped: false }),
    tail: new THREE.MeshBasicMaterial({ color: '#ffe066', toneMapped: false }),
    ghost: new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.24, depthWrite: false, toneMapped: false }),
  };
  private t = { m: new THREE.Matrix4(), q: new THREE.Quaternion(), e: new THREE.Euler(), p: new THREE.Vector3(), s: new THREE.Vector3(), c: new THREE.Color() };

  constructor(
    readonly H: number,
    private opts: WorldOptions,
  ) {
    const phone = opts.mode === 'phone';
    this.wallH = phone ? 0.75 : 1.6;
    // TV uzaktan görülsün diye izler biraz kalın (çarpışma genişliği aynı)
    this.trailW = phone ? 0.5 : 0.95;
    this.bikeScale = opts.bikeScale ?? 1;
    this.labelScale = opts.labelScale ?? 5;
    this.half = H;
    const s = this.scene;
    s.background = new THREE.Color(phone ? SKY_TOP : '#170c28');
    if (phone) s.fog = new THREE.Fog(HAZE, H * 2.2, H * 2.2 + 300);

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(2 * H, 2 * H), this.floorMat);
    floor.rotation.x = -Math.PI / 2;
    const outer = new THREE.Mesh(this.geo.plane, this.outerMat);
    outer.rotation.x = -Math.PI / 2;
    outer.position.y = -0.04;
    this.outerSize = phone ? 1600 : Math.round(H * 10);
    outer.scale.set(this.outerSize, this.outerSize, 1);
    s.add(floor, outer);

    for (let i = 0; i < 4; i++) {
      const w = new THREE.Mesh(this.boxGeo, this.wallMat);
      this.walls.push(w);
      const d = new THREE.Mesh(this.geo.plane, this.dangerMat);
      d.rotation.x = -Math.PI / 2;
      d.position.y = 0.02;
      this.danger.push(d);
      s.add(w, d);
    }

    if (phone) {
      const R = Math.max(450, H * 3 + 300);
      const Hc = R * 0.8;
      const sky = new THREE.Mesh(
        new THREE.CylinderGeometry(R, R, Hc, 48, 1, true),
        new THREE.MeshBasicMaterial({ map: skyTexture(), side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false }),
      );
      sky.position.y = Hc / 2 - 1;
      sky.renderOrder = -1;
      s.add(sky);
    }

    s.add(new THREE.HemisphereLight('#ffffff', '#8a6aa8', 1.5));
    const sun = new THREE.DirectionalLight('#fff2e0', 1.5);
    sun.position.set(-0.6, 1, 0.45);
    s.add(sun);
    s.add(this.sparks.mesh);
    this.setTheme(0);
    this.setArena(H);
  }

  setTheme(i: number) {
    const k = ((i % THEMES.length) + THEMES.length) % THEMES.length;
    if (k === this.theme) return;
    this.theme = k;
    const t = THEMES[k]!;
    this.floorMat.map?.dispose();
    const tex = gridTexture(t);
    tex.repeat.set((2 * this.H) / CELL, (2 * this.H) / CELL);
    this.floorMat.map = tex;
    this.floorMat.needsUpdate = true;
    this.outerMat.map?.dispose();
    // Dış zemin: sönük ızgara (TV'de daha da sönük: arena öne çıksın)
    const dim = new THREE.Color(t.grid).lerp(new THREE.Color(t.outer), this.opts.mode === 'phone' ? 0.6 : 0.86);
    const otex = gridTexture({ floor: t.outer, grid: `#${dim.getHexString()}`, outer: t.outer });
    otex.repeat.set(this.outerSize / CELL, this.outerSize / CELL);
    this.outerMat.map = otex;
    this.outerMat.needsUpdate = true;
    this.floorColor.set(t.floor);
  }

  /** Yeni tur: motorlar ilk yönlerine anında dönsün */
  newRound(round: number) {
    this.setTheme(round - 1);
    this.snapYaw = true;
  }

  /** Güvenli alan daralınca duvarlar içeri gelir, kırmızıya döner */
  setArena(half: number) {
    this.half = half;
    const H = this.H;
    const shrinking = half < H - 0.05;
    this.wallMat.color.set(shrinking ? WALL_DANGER : WALL);
    const w = 0.7;
    const ht = shrinking ? 2.2 : 1.25;
    const [n, s, wv, e] = this.walls as [THREE.Mesh, THREE.Mesh, THREE.Mesh, THREE.Mesh];
    n.position.set(0, ht / 2, -half - w / 2);
    n.scale.set(2 * half + 2 * w, ht, w);
    s.position.set(0, ht / 2, half + w / 2);
    s.scale.set(2 * half + 2 * w, ht, w);
    wv.position.set(-half - w / 2, ht / 2, 0);
    wv.scale.set(w, ht, 2 * half);
    e.position.set(half + w / 2, ht / 2, 0);
    e.scale.set(w, ht, 2 * half);
    const band = Math.max(0.001, H - half);
    const [o1, o2, o3, o4] = this.danger as [THREE.Mesh, THREE.Mesh, THREE.Mesh, THREE.Mesh];
    for (const o of this.danger) o.visible = shrinking;
    o1.position.set(0, 0.02, -half - band / 2);
    o1.scale.set(2 * H, band, 1);
    o2.position.set(0, 0.02, half + band / 2);
    o2.scale.set(2 * H, band, 1);
    o3.position.set(-half - band / 2, 0.02, 0);
    o3.scale.set(band, 2 * half, 1);
    o4.position.set(half + band / 2, 0.02, 0);
    o4.scale.set(band, 2 * half, 1);
  }

  /** Çarpma patlaması */
  burst(x: number, z: number, color: string, n = 46) {
    const c = new THREE.Color(color);
    this.sparks.emit(x, 0.8, z, c, { n, speed: 11, life: 0.9, size: 0.42 * this.bikeScale, grav: 16 });
    this.sparks.emit(x, 0.8, z, new THREE.Color('#ffffff'), { n: Math.round(n / 3), speed: 8, life: 0.6, size: 0.3 * this.bikeScale, grav: 14 });
  }

  private bike(r: WorldRider): Bike {
    let b = this.bikes.get(r.id);
    if (b) return b;
    const color = new THREE.Color(r.color);
    const group = new THREE.Group();
    const tilt = new THREE.Group();
    group.add(tilt);
    const shadow = new THREE.Mesh(this.geo.circle, this.shared.shadow);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.03;
    shadow.scale.set(1.05, 1.4, 1);
    const body = new THREE.Mesh(this.geo.sphere, new THREE.MeshToonMaterial({ color: color.clone().lerp(new THREE.Color('#ffffff'), 0.12) }));
    body.scale.set(0.85, 0.62, 1.18);
    body.position.y = 0.64;
    const canopy = new THREE.Mesh(this.geo.sphere, this.shared.canopy);
    canopy.scale.set(0.5, 0.42, 0.62);
    canopy.position.set(0, 1.02, -0.08);
    const tail = new THREE.Mesh(this.geo.box, this.shared.tail);
    tail.scale.set(0.5, 0.1, 0.1);
    tail.position.set(0, 0.86, 1.02);
    const flame = new THREE.Mesh(
      this.geo.cone,
      new THREE.MeshBasicMaterial({ color: color.clone().lerp(new THREE.Color('#ffffff'), 0.45), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    );
    flame.rotation.x = Math.PI / 2; // uç arkaya (+z)
    flame.position.set(0, 0.64, 1.9);
    flame.scale.set(0.38, 1.6, 0.38);
    flame.visible = false;
    const ghost = new THREE.Mesh(this.geo.sphere, this.shared.ghost);
    ghost.scale.setScalar(1.7);
    ghost.position.y = 0.7;
    ghost.visible = false;
    tilt.add(body, canopy, tail, flame);
    group.add(shadow, ghost);
    group.scale.setScalar(this.bikeScale);
    let label: THREE.Sprite | null = null;
    if (r.id !== this.opts.me) {
      label = labelSprite(r.name, r.color, this.opts.mode === 'phone');
      this.scene.add(label);
    }
    this.scene.add(group);
    b = {
      group,
      tilt,
      flame,
      ghost,
      label,
      yaw: -r.d * (Math.PI / 2),
      trail: color.clone().lerp(new THREE.Color('#ffffff'), 0.22),
      spark: color.clone().lerp(new THREE.Color('#ffffff'), 0.35),
      sparkAcc: 0,
    };
    this.bikes.set(r.id, b);
    return b;
  }

  update(riders: readonly WorldRider[], dt: number) {
    const { m, q, e, p, s, c } = this.t;
    let need = 0;
    for (const r of riders) if (r.fade > 0) need += r.trail.length >> 1;
    const trails = this.ensureTrails(need);
    let i = 0;
    for (const r of riders) {
      const b = this.bike(r);
      // Motor
      const target = -r.d * (Math.PI / 2);
      let diff = Math.atan2(Math.sin(target - b.yaw), Math.cos(target - b.yaw));
      if (this.snapYaw) {
        b.yaw = target;
        diff = 0;
      } else b.yaw += diff * (1 - Math.exp(-20 * dt));
      b.group.visible = r.alive;
      b.group.position.set(r.x, 0, r.z);
      b.group.rotation.y = b.yaw;
      b.tilt.rotation.z = Math.max(-0.5, Math.min(0.5, diff * 0.4));
      b.flame.visible = r.boost && r.alive;
      if (b.flame.visible) b.flame.scale.set(0.38, 1.3 + Math.random() * 0.7, 0.38);
      b.ghost.visible = r.ghost && r.alive;
      if (b.label) {
        b.label.visible = r.alive;
        b.label.position.set(r.x, 2.6 * this.bikeScale + (this.opts.mode === 'tv' ? 1 : 0.3), r.z);
        if (this.opts.mode === 'phone') b.label.scale.set(0.2, 0.05, 1);
        else b.label.scale.set(this.labelScale, this.labelScale / 4, 1);
      }
      if (r.alive && r.boost) {
        b.sparkAcc += dt * 34;
        const fx = -Math.sin(b.yaw);
        const fz = -Math.cos(b.yaw);
        while (b.sparkAcc >= 1) {
          b.sparkAcc -= 1;
          this.sparks.emit(r.x - fx * 1.4 * this.bikeScale, 0.7, r.z - fz * 1.4 * this.bikeScale, b.spark, { n: 1, speed: 4, life: 0.55, size: 0.3 * this.bikeScale, grav: 3, dir: [-fx, -fz] });
        }
      }
      // İz: her parça yönlendirilmiş tek kutu (köşeler dolsun diye uçlar yarım kalınlık uzar)
      const corners = r.trail.length >> 1;
      if (r.fade > 0 && corners > 0) {
        c.copy(b.trail).lerp(this.floorColor, 1 - r.fade);
        // Canlı motorda iz motorun arkasından çıkar (gövdenin içinden geçmesin)
        const rear = r.alive ? 0.9 * this.bikeScale : 0;
        for (let j = 0; j < corners; j++) {
          const last = j + 1 >= corners;
          const ax = r.trail[j * 2]!;
          const az = r.trail[j * 2 + 1]!;
          let bx = last ? r.x : r.trail[j * 2 + 2]!;
          let bz = last ? r.z : r.trail[j * 2 + 3]!;
          let dx = bx - ax;
          let dz = bz - az;
          let len = Math.hypot(dx, dz);
          if (rear && last) {
            if (len <= rear) continue;
            const f = (len - rear) / len;
            bx = ax + dx * f;
            bz = az + dz * f;
            dx *= f;
            dz *= f;
            len -= rear;
          }
          if (len < 0.001) continue;
          e.set(0, Math.atan2(dx, dz), 0);
          q.setFromEuler(e);
          m.compose(p.set((ax + bx) / 2, this.wallH / 2, (az + bz) / 2), q, s.set(this.trailW, this.wallH, len + this.trailW));
          trails.setMatrixAt(i, m);
          trails.setColorAt(i, c);
          i++;
        }
      }
    }
    trails.count = i;
    trails.instanceMatrix.needsUpdate = true;
    if (trails.instanceColor) trails.instanceColor.needsUpdate = true;
    this.sparks.update(dt);
    this.snapYaw = false;
  }

  private ensureTrails(n: number): THREE.InstancedMesh {
    if (this.trails && n <= this.trailCap) return this.trails;
    let cap = Math.max(256, this.trailCap);
    while (cap < n) cap *= 2;
    if (this.trails) {
      this.scene.remove(this.trails);
      this.trails.dispose();
    }
    const t = new THREE.InstancedMesh(this.boxGeo, this.trailMat, cap);
    t.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    t.setColorAt(0, new THREE.Color('#ffffff'));
    t.frustumCulled = false;
    t.count = 0;
    this.scene.add(t);
    this.trails = t;
    this.trailCap = cap;
    return t;
  }

  dispose() {
    const seen = new Set<unknown>();
    const free = (x: { dispose(): void } | null | undefined) => {
      if (!x || seen.has(x)) return;
      seen.add(x);
      x.dispose();
    };
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.geometry) free(mesh.geometry);
      const mats = mesh.material ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : [];
      for (const mt of mats) {
        free((mt as THREE.MeshBasicMaterial).map);
        free(mt);
      }
      if (o instanceof THREE.InstancedMesh) o.dispose();
    });
    free(this.floorMat.map);
    free(this.outerMat.map);
    for (const g of Object.values(this.geo)) free(g);
    for (const mt of Object.values(this.shared)) free(mt);
    free(this.boxGeo);
  }
}
