/** Yılbaşı gecesi mahalle meydanı: dükkânlı apartmanlar, süslü ağaç, ışık ipleri, simitçi. Lobi ve kürsü burada geçer. */
import * as THREE from 'three';
import { halo, Kit, sign } from '../shared/kit';
import { makeRng, type Rng } from '../shared/rng';
import { ground, trees } from '../shared/world';

const WALLS = ['#e8a04c', '#d9574a', '#f0d9a8', '#5fa89a', '#c97b9a', '#7fa3c9', '#e9c46a', '#b8604a', '#9dbf8a'];
const BULBS = ['#ffd45e', '#ff5a6e', '#7fe0ff', '#8dff9a', '#ffffff'];
const SHOPS: [string, string][] = [
  ['Bakkal', '#1f6f54'], ['Kuruyemiş', '#a3401b'], ['Çay Ocağı', '#8f0f24'], ['Piyango', '#c98a00'], ['Tombalacı', '#233a8f'],
  ['Börekçi', '#a3401b'], ['Berber', '#1b6d8f'], ['Manav', '#2f7a3e'], ['Pastane', '#a92a62'], ['Terzi', '#5b3a86'], ['Kitapçı', '#1f6f54'], ['Çiçekçi', '#a92a62'], ['Kırtasiye', '#233a8f'],
];
const TREE_Z = -15;

/** Bir apartman: altta dükkân, üstte ışıklı pencereler, karlı kiremit çatı. Önü yerel +z. */
function house(kit: Kit, rng: Rng, w: number, floors: number, wall: string, awning: string) {
  const F = 3.1;
  const D = 7;
  const h = 3.6 + floors * F;
  kit.mat('box', wall, 0, h / 2, -D / 2, w, h, D);
  kit.mat('box', '#fff1dc', 0, 3.55, 0.05, w + 0.15, 0.25, 0.3);
  kit.mat('box', '#fff1dc', 0, h, -D / 2, w + 0.6, 0.3, D + 0.6);
  // Çatı: kiremit, üstünde kar
  const rh = 2.2 + rng.range(0, 1);
  kit.mat('roof', '#9c4030', 0, h + 0.1, -D / 2, w + 0.8, rh, D + 1);
  kit.mat('roof', '#f4f7ff', 0, h + 0.42, -D / 2, w + 0.5, rh, D + 0.4);
  if (rng.next() < 0.7) kit.mat('box', '#8d6a5a', w * 0.25, h + rh * 0.8, -D / 2 - 0.6, 0.9, 1.8, 0.9);
  // Dükkân: ışıklı vitrin, çizgili tente
  kit.glow('box', '#ffd894', -w * 0.12, 1.5, 0.04, w * 0.58, 2.1, 0.12);
  kit.mat('box', '#4a2f22', w * 0.33, 1.35, 0.05, w * 0.17, 2.7, 0.16);
  const n = Math.round(w / 0.9);
  for (let i = 0; i < n; i++) kit.mat('box', i % 2 ? '#fff3d9' : awning, -w / 2 + (i + 0.5) * (w / n), 2.72, 0.75, w / n, 0.1, 1.7, { rx: 0.42 });
  // Pencereler
  const cols = Math.max(2, Math.round(w / 2.7));
  for (let f = 0; f < floors; f++) {
    for (let c = 0; c < cols; c++) {
      const x = -w / 2 + (c + 0.5) * (w / cols);
      const y = 3.6 + f * F + 1.65;
      kit.mat('box', '#fff1dc', x, y, 0.04, 1.35, 1.85, 0.12);
      if (rng.next() < 0.68) kit.glow('box', rng.pick(['#ffcf7a', '#ffdf9e', '#ffb45a', '#ffe9c2']), x, y, 0.09, 1.05, 1.55, 0.1);
      else kit.mat('box', '#33406b', x, y, 0.09, 1.05, 1.55, 0.1);
      kit.mat('box', '#fff1dc', x, y, 0.15, 0.09, 1.55, 0.05);
      kit.mat('box', '#f4f7ff', x, y - 1, 0.2, 1.5, 0.16, 0.4);
    }
    if (rng.next() < 0.45) {
      const x = -w / 2 + (Math.floor(rng.next() * cols) + 0.5) * (w / cols);
      const y = 3.6 + f * F + 0.5;
      kit.mat('box', '#3a3146', x, y, 0.55, 2, 0.16, 1.1);
      for (let k = 0; k < 6; k++) kit.mat('box', '#3a3146', x - 0.95 + k * 0.38, y + 0.45, 1.05, 0.07, 0.9, 0.07);
      kit.mat('box', '#3a3146', x, y + 0.9, 1.05, 2, 0.09, 0.12);
    }
  }
}

export class Mahalle {
  readonly group = new THREE.Group();
  private bulbs: THREE.InstancedMesh;
  private twinkle = 0;
  private dispo: { dispose(): void }[] = [];

  constructor(opts: { tree?: boolean } = {}) {
    const rng = makeRng(2027);
    const kit = new Kit();
    const g = this.group;
    const snow = ground(500, '#e3eaff');
    snow.position.y = -0.03;
    g.add(snow, plaza());

    // Meydanı saran apartmanlar
    const R = 31;
    const roofs: THREE.Vector3[] = [];
    for (let i = 0; i < 13; i++) {
      const a = ((i - 6) * 15.6 * Math.PI) / 180;
      const x = Math.sin(a) * R;
      const z = 3 - Math.cos(a) * R;
      const floors = [2, 3, 2, 4, 3, 2, 3, 2, 4, 3, 2, 3, 2][i]!;
      const w = 7.6;
      const [name, color] = SHOPS[i]!;
      kit.at(x, 0, z, -a);
      house(kit, rng, w, floors, WALLS[i % WALLS.length]!, color);
      const s = sign(name, color, '#fff3d9', 4.6, 0.95, 0, 0, 0, -a);
      s.position.set(x + Math.sin(-a) * 0.18, 3.95, z + Math.cos(-a) * 0.18);
      g.add(s);
      roofs.push(new THREE.Vector3(x, 3.6 + floors * 3.1 - 0.3, z).addScaledVector(new THREE.Vector3(Math.sin(-a), 0, Math.cos(-a)), 0.4));
    }
    // Arkada şehir: kule ve uzak binalar
    kit.at(-30, 0, -78);
    kit.mat('cyl', '#b9a58c', 0, 17, 0, 15, 34, 15).mat('cyl', '#d8c5a6', 0, 34.5, 0, 17, 1.4, 17).mat('cyl', '#b9a58c', 0, 38, 0, 12, 6, 12).mat('cone', '#4a5a86', 0, 48, 0, 15, 15, 15);
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      kit.glow('box', '#ffcf7a', Math.sin(a) * 6.1, 38, Math.cos(a) * 6.1, 1.4, 2.6, 1.4, { ry: a });
    }
    kit.at();
    for (let i = 0; i < 26; i++) {
      const a = ((i - 12.5) * 8.2 * Math.PI) / 180;
      const d = rng.range(56, 74);
      const h = rng.range(12, 27);
      const x = Math.sin(a) * d;
      const z = 3 - Math.cos(a) * d;
      if (Math.hypot(x + 30, z + 78) < 18) continue;
      kit.mat('box', rng.pick(['#5a5f94', '#6a5a8c', '#4f5c8a']), x, h / 2, z, 11, h, 9, { ry: -a });
      for (let k = 0; k < 7; k++) kit.glow('box', '#ffca78', x + rng.range(-3.6, 3.6) + Math.sin(-a) * 4.7, rng.range(6, h - 1), z + Math.cos(-a) * 4.7, 0.9, 1.2, 0.3, { ry: -a });
    }
    // Sokak lambaları
    for (const [x, z] of [[-19, -10], [19, -10], [-21, 6], [21, 6], [-9, -21], [9, -21]] as const) {
      kit.mat('cyl', '#2f2740', x, 2.6, z, 0.22, 5.2, 0.22).mat('cyl', '#2f2740', x, 0.2, z, 0.8, 0.4, 0.8).glow('ball', '#ffe2a3', x, 5.5, z, 0.95).mat('cone', '#2f2740', x, 6.15, z, 1.3, 0.6, 1.3);
      const l = halo('#ffb65a', 7);
      l.position.set(x, 5.5, z);
      g.add(l);
    }
    // Simit arabası
    kit.at(-14.5, 0, -12.5, 0.55);
    kit.mat('box', '#d81e3a', 0, 1.25, 0, 3.4, 1.1, 1.7).mat('box', '#fff3d9', 0, 1.85, 0, 3.6, 0.15, 1.9).mat('box', '#d81e3a', 0, 3.7, 0, 3.9, 0.18, 2.2);
    for (const sx of [-1.6, 1.6]) kit.mat('cyl', '#fff3d9', sx, 2.75, 0.8, 0.1, 1.8, 0.1).mat('cyl', '#fff3d9', sx, 2.75, -0.8, 0.1, 1.8, 0.1).mat('ring', '#3a2a22', sx * 0.7, 0.6, 0.95, 1.2, 1.2, 1.2);
    for (let k = 0; k < 10; k++) kit.mat('ring', '#b8702a', -1.3 + (k % 5) * 0.65, 2.05 + Math.floor(k / 5) * 0.16, 0.15, 0.6, 0.6, 0.9, { rx: Math.PI / 2 });
    const cart = sign('Taze Simit', '#fff3d9', '#d81e3a', 3.2, 0.7, -14.5 + Math.sin(0.55) * 0.9, 1.25, -12.5 + Math.cos(0.55) * 0.9, 0.55);
    g.add(cart);
    // Kardan adam
    kit.at(14.5, 0, -12.5, -0.5);
    kit.mat('ball', '#ffffff', 0, 0.95, 0, 2.3).mat('ball', '#ffffff', 0, 2.4, 0, 1.6).mat('ball', '#ffffff', 0, 3.5, 0, 1.15)
      .mat('cone', '#ff8a1f', 0, 3.5, 0.75, 0.24, 0.8, 0.24, { rx: Math.PI / 2 }).mat('ball', '#231530', -0.2, 3.7, 0.52, 0.14).mat('ball', '#231530', 0.2, 3.7, 0.52, 0.14)
      .mat('ring', '#d81e3a', 0, 2.98, 0, 1.15, 1.15, 3, { rx: Math.PI / 2 }).mat('cyl', '#231530', 0, 4.05, 0, 1.3, 0.1, 1.3).mat('cyl', '#231530', 0, 4.45, 0, 0.8, 0.8, 0.8);
    // Kar yığınları
    kit.at();
    for (let i = 0; i < 26; i++) {
      const a = rng.range(-1.9, 1.9);
      const d = rng.range(24, 27.5);
      kit.mat('ball', '#f2f6ff', Math.sin(a) * d, 0, 3 - Math.cos(a) * d, rng.range(1.6, 3.6), rng.range(0.7, 1.5), rng.range(1.4, 2.6));
    }

    const lights: { p: THREE.Vector3; s: number }[] = [];
    if (opts.tree !== false) this.tree(kit, lights);
    // Işık ipleri: damlardan ağacın tepesine (ağaç yoksa karşı damlara)
    const top = new THREE.Vector3(0, 13.6, TREE_Z);
    const wire: THREE.Vector3[] = [];
    [0, 2, 4, 5, 7, 8, 10, 12].forEach((i) => {
      const from = roofs[i]!;
      const to = opts.tree === false ? roofs[12 - i]! : top;
      if (from === to) return;
      let prev = from;
      const N = Math.round(from.distanceTo(to) / 1.9);
      for (let k = 1; k <= N; k++) {
        const t = k / N;
        const p = from.clone().lerp(to, t);
        p.y -= Math.sin(t * Math.PI) * 2.6;
        wire.push(prev, p);
        if (k < N) lights.push({ p: p.clone().setY(p.y - 0.25), s: 0.42 });
        prev = p;
      }
    });
    g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(wire), new THREE.LineBasicMaterial({ color: '#2a2140' })));

    g.add(kit.build());
    this.bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 10, 8), new THREE.MeshBasicMaterial({ color: '#fff' }), lights.length);
    const m = new THREE.Matrix4();
    lights.forEach((l, i) => {
      this.bulbs.setMatrixAt(i, m.makeScale(l.s, l.s, l.s).setPosition(l.p));
      this.bulbs.setColorAt(i, new THREE.Color(BULBS[i % BULBS.length]));
    });
    g.add(this.bulbs);

    const pines = [];
    for (let i = 0; i < 16; i++) {
      const a = (i < 8 ? -1 : 1) * rng.range(1.75, 2.3);
      const d = rng.range(27, 40);
      pines.push({ x: Math.sin(a) * d, z: 3 - Math.cos(a) * d, s: rng.range(0.9, 1.6) });
    }
    const t = trees(pines);
    this.dispo.push(t, snow);
    g.add(t);
  }

  private tree(kit: Kit, lights: { p: THREE.Vector3; s: number }[]) {
    kit.at(0, 0, TREE_Z);
    kit.mat('cyl', '#5a3820', 0, 0.8, 0, 1.4, 1.8, 1.4);
    for (let k = 0; k < 6; k++) {
      const w = 11 - k * 1.65;
      kit.mat('cone', k % 2 ? '#1f7a50' : '#1a6b46', 0, 2.8 + k * 1.95, 0, w, 3.6, w);
      kit.mat('cone', '#f4f8ff', 0, 4.05 + k * 1.95, 0, w * 0.34, 1.25, w * 0.34);
    }
    for (let k = 0; k < 46; k++) {
      const y = 1.7 + (k / 46) * 10.6;
      const r = ((13.4 - y) / 13.4) * 6.1 + 0.15;
      const a = k * 1.05;
      const p = new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r);
      if (k % 3 === 0) kit.mat('ball', ['#d81e3a', '#ffc93c', '#3a6bff'][(k / 3) % 3]!, p.x, p.y, p.z, 0.95);
      else lights.push({ p: p.setZ(p.z + TREE_Z), s: 0.5 });
    }
    kit.glow('cone', '#ffd84a', 0, 14.4, 0, 1, 1.5, 0.5).glow('cone', '#ffd84a', 0, 13.95, 0, 1, 1.5, 0.5, { rz: Math.PI * 0.66 }).glow('cone', '#ffd84a', 0, 13.95, 0, 1, 1.5, 0.5, { rz: -Math.PI * 0.66 });
    // Hediyeler
    ([[-3.6, 4.4, 1.7, '#d81e3a'], [-1.7, 5.3, 1.2, '#ffc93c'], [2.4, 4.9, 1.5, '#3a6bff'], [4.3, 3.8, 1.9, '#ff8a1f'], [0.6, 5.6, 1, '#8dd6a8']] as const).forEach(([x, z, s, c]) => {
      kit.mat('box', c, x, s / 2, z, s, s, s, { ry: x }).mat('box', '#fff3d9', x, s / 2, z, s * 1.03, s * 1.03, s * 0.2, { ry: x }).mat('box', '#fff3d9', x, s / 2, z, s * 0.2, s * 1.03, s * 1.03, { ry: x });
    });
    kit.at();
    const glow = new THREE.PointLight('#ffb45a', 260, 34);
    glow.position.set(0, 6, TREE_Z + 8);
    const star = halo('#ffd84a', 9, 0.8);
    star.position.set(0, 14.2, TREE_Z);
    this.group.add(glow, star);
  }

  update(dt: number) {
    this.twinkle -= dt;
    if (this.twinkle > 0) return;
    this.twinkle = 0.4;
    const c = new THREE.Color();
    for (let i = 0; i < this.bulbs.count; i++) {
      if (Math.random() < 0.18) this.bulbs.setColorAt(i, c.set(BULBS[Math.floor(Math.random() * BULBS.length)]!));
    }
    this.bulbs.instanceColor!.needsUpdate = true;
  }

  dispose() {
    this.dispo.forEach((d) => d.dispose());
  }
}

/** Karı süpürülmüş arnavut kaldırımı */
function plaza(): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d')!;
  g.fillStyle = '#7d7392';
  g.fillRect(0, 0, 1024, 1024);
  const rng = makeRng(7);
  for (let r = 20; r < 520; r += 21) {
    const n = Math.max(6, Math.round((r * Math.PI * 2) / 32));
    for (let i = 0; i < n; i++) {
      const a = ((i + (r % 42 ? 0.5 : 0)) / n) * Math.PI * 2;
      g.save();
      g.translate(512 + Math.cos(a) * r, 512 + Math.sin(a) * r);
      g.rotate(a);
      g.fillStyle = rng.pick(['#a79bb8', '#9b90ae', '#b3a7c0', '#8f86a4', '#c0b2c4']);
      g.beginPath();
      g.roundRect(-8.5, -13.5, 17, 27, 5);
      g.fill();
      g.restore();
    }
  }
  // Kenara doğru kar
  const edge = g.createRadialGradient(512, 512, 330, 512, 512, 512);
  edge.addColorStop(0, '#eef3ff00');
  edge.addColorStop(0.75, '#eef3ffcc');
  edge.addColorStop(1, '#eef3ff');
  g.fillStyle = edge;
  g.fillRect(0, 0, 1024, 1024);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  const geo = new THREE.CircleGeometry(25, 64);
  geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: t }));
  m.receiveShadow = true;
  return m;
}
