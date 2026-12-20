/**
 * Tema dekorları (Faz C). Pistin çevresine konan her şey; yol ve kutular course.ts'te.
 * Dekor kendi rastgele akışından kurulur: TV ve telefonda aynı tohum → aynı dekor.
 */
import * as THREE from 'three';
import type { Rng } from '../rng';
import { buildings, Snowfall, trees, type BuildingSpec, type Disposable } from '../world';
import { distanceToTrack, ribbon, type Track } from './track';
import type { Theme } from './themes';

export interface Decor {
  group: THREE.Group;
  disposables: Disposable[];
  /** her karede çağrılır (balonlar süzülür vb.) */
  animate?: (dt: number, time: number) => void;
}

interface Bounds { minX: number; maxX: number; minZ: number; maxZ: number }

function bounds(t: Track): Bounds {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < t.n; i++) {
    minX = Math.min(minX, t.px[i]!); maxX = Math.max(maxX, t.px[i]!);
    minZ = Math.min(minZ, t.pz[i]!); maxZ = Math.max(maxZ, t.pz[i]!);
  }
  return { minX, maxX, minZ, maxZ };
}

/** Pist boyunca iki yanda, yola belli uzaklıkta aday noktalar (piste fazla yaklaşanlar elenir) */
function alongside(t: Track, rng: Rng, every: number, chance: number, dist: [number, number], clear: number, out: (x: number, z: number, i: number) => void) {
  for (let i = 0; i < t.n; i += every) {
    for (const side of [-1, 1]) {
      if (rng.next() >= chance) continue;
      const d = rng.range(dist[0], dist[1]);
      const x = t.px[i]! - t.tz[i]! * side * d;
      const z = t.pz[i]! + t.tx[i]! * side * d;
      if (distanceToTrack(t, x, z) > clear) out(x, z, i);
    }
  }
}

const own = <T extends { dispose(): void }>(list: Disposable[], v: T) => {
  list.push(v);
  return v;
};

/** Temanın yağan parçacıkları (kar / toz); yoksa null. TV çok, telefon az parçacık kullanır. */
export function themeParticles(theme: Theme, count: number, radius: number, height: number): Snowfall | null {
  const p = theme.particles;
  if (p.kind === 'none') return null;
  const s = new Snowfall(p.kind === 'dust' ? Math.round(count * 0.5) : count, radius, height);
  const m = s.points.material as THREE.PointsMaterial;
  m.color.set(p.color);
  m.size = p.size;
  if (p.kind === 'dust') m.opacity = 0.55;
  return s;
}

export function buildDecor(theme: Theme, t: Track, rng: Rng, wall: number): Decor {
  switch (theme.id) {
    case 'bogaz': return bogaz(t, rng, wall);
    case 'kapadokya': return kapadokya(t, rng, wall);
    case 'neon': return neon(t, rng, wall);
    default: return kar(t, rng, wall);
  }
}

// ------------------------------------------------------------ Karlı Şehir (ilk pist)
function kar(t: Track, rng: Rng, wall: number): Decor {
  const group = new THREE.Group();
  const bspecs: BuildingSpec[] = [];
  const tspecs: { x: number; z: number; s: number }[] = [];
  // Kapalı devrede iç taraftaki dekor pistin karşı kısmına düşebilir: piste çok yakın olan atlanır
  for (let i = 0; i < t.n; i += 9) {
    for (const side of [-1, 1]) {
      const nx = -t.tz[i]! * side;
      const nz = t.tx[i]! * side;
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
  group.add(b, tr);
  return { group, disposables: [b, tr] };
}

// ------------------------------------------------------------ Boğaz Sahili: deniz, sahil şeridi, köprü, yalılar, cami silüeti
function bogaz(t: Track, rng: Rng, wall: number): Decor {
  const group = new THREE.Group();
  const ds: Disposable[] = [];
  // Zemin deniz (temanın ground rengi); pistin iki yanında kara şeridi (park), doğrudan denize iner.
  // (Kum şeridi ikinci bir toprak yol gibi görünüp kafa karıştırıyordu, kaldırıldı.)
  const landMat = own(ds, new THREE.MeshLambertMaterial({ color: '#7cae62' }));
  group.add(new THREE.Mesh(own(ds, ribbon(t, -wall - 38, wall + 38, 0.012)), landMat));

  // Ağaçlar (karsız: çam yeşili tepe) ve yalılar
  const pine = own(ds, new THREE.ConeGeometry(1.5, 4, 7));
  pine.translate(0, 3, 0);
  const trunk = own(ds, new THREE.CylinderGeometry(0.25, 0.3, 1.2, 6));
  trunk.translate(0, 0.6, 0);
  const pts: THREE.Matrix4[] = [];
  alongside(t, rng, 7, 0.7, [wall + 4, wall + 14], wall + 2, (x, z) => pts.push(new THREE.Matrix4().makeScale(1, 1, 1).setPosition(x, 0, z)));
  const pineMesh = new THREE.InstancedMesh(pine, own(ds, new THREE.MeshLambertMaterial({ color: '#2f7a3e', flatShading: true })), pts.length);
  const trunkMesh = new THREE.InstancedMesh(trunk, own(ds, new THREE.MeshLambertMaterial({ color: '#6a4426' })), pts.length);
  pts.forEach((m, k) => {
    const s = 0.8 + ((k * 37) % 10) / 12;
    m.scale(new THREE.Vector3(s, s, s));
    pineMesh.setMatrixAt(k, m);
    trunkMesh.setMatrixAt(k, m);
  });
  group.add(pineMesh, trunkMesh);
  ds.push(pineMesh, trunkMesh);

  const houses: { x: number; z: number; rot: number; w: number; h: number; c: string }[] = [];
  const pastel = ['#f6e7d0', '#f2c6b4', '#cfe3f0', '#f7f0a8', '#e8d0f0', '#ffffff'];
  alongside(t, rng, 11, 0.6, [wall + 18, wall + 30], wall + 14, (x, z, i) => houses.push({ x, z, rot: Math.atan2(t.tx[i]!, t.tz[i]!), w: rng.range(7, 11), h: rng.range(6, 11), c: rng.pick(pastel) }));
  const box = own(ds, new THREE.BoxGeometry(1, 1, 1));
  box.translate(0, 0.5, 0);
  const roof = own(ds, new THREE.ConeGeometry(0.75, 0.5, 4));
  roof.rotateY(Math.PI / 4);
  roof.translate(0, 0.25, 0);
  const bodyMesh = new THREE.InstancedMesh(box, own(ds, new THREE.MeshLambertMaterial({ color: '#ffffff' })), houses.length);
  const roofMesh = new THREE.InstancedMesh(roof, own(ds, new THREE.MeshLambertMaterial({ color: '#b5462e' })), houses.length);
  const q = new THREE.Quaternion();
  const m4 = new THREE.Matrix4();
  const col = new THREE.Color();
  houses.forEach((h, k) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), h.rot);
    m4.compose(new THREE.Vector3(h.x, 0, h.z), q, new THREE.Vector3(h.w, h.h, h.w * 0.8));
    bodyMesh.setMatrixAt(k, m4);
    bodyMesh.setColorAt(k, col.set(h.c));
    m4.compose(new THREE.Vector3(h.x, h.h, h.z), q, new THREE.Vector3(h.w * 1.5, h.h * 0.8, h.w * 1.2));
    roofMesh.setMatrixAt(k, m4);
  });
  group.add(bodyMesh, roofMesh);
  ds.push(bodyMesh, roofMesh);

  // Uzakta asma köprü: iki kule, tabliye, ana kablolar (pistin dışında, bir yanda)
  const b = bounds(t);
  const cx = (b.minX + b.maxX) / 2;
  const cz = (b.minZ + b.maxZ) / 2;
  const span = Math.max(b.maxX - b.minX, b.maxZ - b.minZ);
  const dir = rng.range(0, Math.PI * 2);
  const bridge = new THREE.Group();
  const steel = own(ds, new THREE.MeshLambertMaterial({ color: '#d8dbe6' }));
  const red = own(ds, new THREE.MeshBasicMaterial({ color: '#ff5050' }));
  const towerGeo = own(ds, new THREE.BoxGeometry(3, 70, 3));
  towerGeo.translate(0, 35, 0);
  const deckGeo = own(ds, new THREE.BoxGeometry(320, 2, 10));
  deckGeo.translate(0, 18, 0);
  for (const x of [-80, 80]) for (const z of [-4, 4]) {
    const tw = new THREE.Mesh(towerGeo, steel);
    tw.position.set(x, 0, z);
    bridge.add(tw);
  }
  bridge.add(new THREE.Mesh(deckGeo, steel));
  // Kablo: kuleler arası sarkan eğri + iki uçta inen parçalar
  const cablePts: THREE.Vector3[] = [];
  for (let k = 0; k <= 40; k++) {
    const x = -160 + (k / 40) * 320;
    const y = Math.abs(x) <= 80 ? 20 + (x / 80) ** 2 * 50 : 70 - ((Math.abs(x) - 80) / 80) * 52;
    cablePts.push(new THREE.Vector3(x, y, 0));
  }
  const cableGeo = own(ds, new THREE.BufferGeometry().setFromPoints(cablePts));
  for (const z of [-4, 4]) {
    const line = new THREE.Line(cableGeo, red);
    line.position.z = z;
    bridge.add(line);
  }
  const lamps = own(ds, new THREE.SphereGeometry(1.2, 8, 6));
  for (const x of [-80, 80]) {
    const l = new THREE.Mesh(lamps, red);
    l.position.set(x, 71, 0);
    bridge.add(l);
  }
  bridge.position.set(cx + Math.cos(dir) * (span * 0.5 + 140), 0, cz + Math.sin(dir) * (span * 0.5 + 140));
  bridge.rotation.y = -dir + Math.PI / 2;
  group.add(bridge);

  // Karşı yakada cami silüetleri: kubbe + iki minare
  const dome = own(ds, new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2));
  const drum = own(ds, new THREE.CylinderGeometry(1, 1, 1, 16));
  drum.translate(0, 0.5, 0);
  const minaret = own(ds, new THREE.CylinderGeometry(0.5, 0.6, 1, 8));
  minaret.translate(0, 0.5, 0);
  const spire = own(ds, new THREE.ConeGeometry(0.7, 1, 8));
  spire.translate(0, 0.5, 0);
  const stone = own(ds, new THREE.MeshLambertMaterial({ color: '#8c7f8f' }));
  for (let k = 0; k < 3; k++) {
    const a = dir + Math.PI + (k - 1) * 0.45;
    const r = span * 0.5 + 170 + k * 25;
    const g = new THREE.Group();
    const s = rng.range(10, 16);
    const d1 = new THREE.Mesh(drum, stone);
    d1.scale.set(s, s * 0.8, s);
    const d2 = new THREE.Mesh(dome, stone);
    d2.scale.set(s, s, s);
    d2.position.y = s * 0.8;
    g.add(d1, d2);
    for (const side of [-1, 1]) {
      const mn = new THREE.Mesh(minaret, stone);
      mn.scale.set(1.4, s * 3.2, 1.4);
      mn.position.set(side * s * 1.6, 0, 0);
      const sp = new THREE.Mesh(spire, stone);
      sp.scale.set(1.4, s * 0.6, 1.4);
      sp.position.set(side * s * 1.6, s * 3.2, 0);
      g.add(mn, sp);
    }
    g.position.set(cx + Math.cos(a) * r, 0, cz + Math.sin(a) * r);
    group.add(g);
  }
  return { group, disposables: ds };
}

// ------------------------------------------------------------ Kapadokya: kum, peri bacaları, gökte balonlar
function kapadokya(t: Track, rng: Rng, wall: number): Decor {
  const group = new THREE.Group();
  const ds: Disposable[] = [];
  const chimneys: { x: number; z: number; r: number; h: number }[] = [];
  alongside(t, rng, 8, 0.75, [wall + 8, wall + 45], 0, (x, z) => {
    const r = rng.range(2.5, 6);
    if (distanceToTrack(t, x, z) > wall + 3 + r) chimneys.push({ x, z, r, h: rng.range(9, 26) });
  });
  // Gövde: tepesi sivri koni, üstünde koyu "şapka"
  const body = own(ds, new THREE.CylinderGeometry(0.35, 1, 1, 9));
  body.translate(0, 0.5, 0);
  const hat = own(ds, new THREE.ConeGeometry(0.55, 0.28, 9));
  hat.translate(0, 0.14, 0);
  const bodyMesh = new THREE.InstancedMesh(body, own(ds, new THREE.MeshLambertMaterial({ color: '#f0d2a8', flatShading: true })), chimneys.length);
  const hatMesh = new THREE.InstancedMesh(hat, own(ds, new THREE.MeshLambertMaterial({ color: '#8a5a3c', flatShading: true })), chimneys.length);
  const m4 = new THREE.Matrix4();
  const col = new THREE.Color();
  const tones = ['#f0d2a8', '#e8c095', '#f6dfc0', '#dcae80'];
  chimneys.forEach((c, k) => {
    m4.makeScale(c.r, c.h, c.r).setPosition(c.x, 0, c.z);
    bodyMesh.setMatrixAt(k, m4);
    bodyMesh.setColorAt(k, col.set(tones[k % tones.length]!));
    m4.makeScale(c.r, c.h * 0.6, c.r).setPosition(c.x, c.h, c.z);
    hatMesh.setMatrixAt(k, m4);
  });
  group.add(bodyMesh, hatMesh);
  ds.push(bodyMesh, hatMesh);

  // Küçük çalılar yol kenarında
  const bush = own(ds, new THREE.IcosahedronGeometry(1, 0));
  const bushes: THREE.Matrix4[] = [];
  alongside(t, rng, 5, 0.5, [wall + 2, wall + 7], wall + 1, (x, z) => bushes.push(new THREE.Matrix4().makeScale(rng.range(0.6, 1.3), rng.range(0.4, 0.8), rng.range(0.6, 1.3)).setPosition(x, 0.3, z)));
  const bushMesh = new THREE.InstancedMesh(bush, own(ds, new THREE.MeshLambertMaterial({ color: '#8a9a52', flatShading: true })), bushes.length);
  bushes.forEach((m, k) => bushMesh.setMatrixAt(k, m));
  group.add(bushMesh);
  ds.push(bushMesh);

  // Balonlar: renkli küre + sepet, yavaşça süzülür
  const b = bounds(t);
  const balloonGeo = own(ds, new THREE.SphereGeometry(1, 14, 10));
  balloonGeo.scale(1, 1.2, 1);
  const basketGeo = own(ds, new THREE.BoxGeometry(0.5, 0.4, 0.5));
  basketGeo.translate(0, -1.75, 0);
  const basketMat = own(ds, new THREE.MeshLambertMaterial({ color: '#6b4a2a' }));
  const colors = ['#ff5f5f', '#ffd84a', '#23d5ff', '#ff3fa4', '#5dff8a', '#ff8a3d', '#8a4dff'];
  const balloons: { g: THREE.Group; y: number; ph: number; vx: number; vz: number }[] = [];
  for (let k = 0; k < 14; k++) {
    const g = new THREE.Group();
    const mat = own(ds, new THREE.MeshLambertMaterial({ color: colors[k % colors.length], emissive: colors[k % colors.length], emissiveIntensity: 0.15 }));
    g.add(new THREE.Mesh(balloonGeo, mat), new THREE.Mesh(basketGeo, basketMat));
    const s = rng.range(4, 7);
    g.scale.setScalar(s);
    const y = rng.range(28, 75);
    g.position.set(rng.range(b.minX - 80, b.maxX + 80), y, rng.range(b.minZ - 80, b.maxZ + 80));
    group.add(g);
    balloons.push({ g, y, ph: rng.range(0, Math.PI * 2), vx: rng.range(-0.8, 0.8), vz: rng.range(-0.8, 0.8) });
  }
  return {
    group,
    disposables: ds,
    animate: (dt, time) => {
      for (const bl of balloons) {
        bl.g.position.y = bl.y + Math.sin(time * 0.4 + bl.ph) * 2.5;
        bl.g.position.x += bl.vx * dt;
        bl.g.position.z += bl.vz * dt;
      }
    },
  };
}

// ------------------------------------------------------------ Neon Gece: ızgara zemin, neon kemerler, ışıklı kuleler
function neon(t: Track, rng: Rng, wall: number): Decor {
  const group = new THREE.Group();
  const ds: Disposable[] = [];
  // Izgara: zeminin hemen üstünde, büyük karo dokulu düzlem
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g2 = c.getContext('2d')!;
  g2.fillStyle = '#0b0420';
  g2.fillRect(0, 0, 128, 128);
  g2.strokeStyle = '#ff3fa4';
  g2.lineWidth = 3;
  g2.strokeRect(0, 0, 128, 128);
  const tex = own(ds, new THREE.CanvasTexture(c));
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  const b = bounds(t);
  const size = Math.max(b.maxX - b.minX, b.maxZ - b.minZ) + 300;
  tex.repeat.set(size / 12, size / 12);
  const plane = own(ds, new THREE.PlaneGeometry(size, size));
  plane.rotateX(-Math.PI / 2);
  const gridMesh = new THREE.Mesh(plane, own(ds, new THREE.MeshBasicMaterial({ map: tex })));
  gridMesh.position.set((b.minX + b.maxX) / 2, 0.005, (b.minZ + b.maxZ) / 2);
  group.add(gridMesh);

  // Yolun üstünden geçen neon kemerler
  const arch = own(ds, new THREE.TorusGeometry(wall + 1.5, 0.35, 8, 28, Math.PI));
  const archMats = ['#23d5ff', '#ff3fa4', '#ffd84a', '#5dff8a'].map((cl) => own(ds, new THREE.MeshBasicMaterial({ color: cl })));
  let k = 0;
  for (let i = 24; i < t.n - 10; i += 38) {
    const m = new THREE.Mesh(arch, archMats[k++ % archMats.length]!);
    m.position.set(t.px[i]!, 0, t.pz[i]!);
    // halkanın düzlemi yola dik: arabalar kemerin altından geçer
    m.rotation.y = Math.atan2(t.tx[i]!, t.tz[i]!);
    group.add(m);
  }

  // Işıklı kuleler: şehir binaları (pencereli) + tepesinde neon çubuk
  const bspecs: BuildingSpec[] = [];
  alongside(t, rng, 10, 0.65, [wall + 16, wall + 50], 0, (x, z, i) => {
    const w = rng.range(7, 14);
    if (distanceToTrack(t, x, z) > wall + 4 + w * 0.8) bspecs.push({ x, z, w, d: rng.range(7, 14), h: rng.range(18, 70), rot: Math.atan2(t.tx[i]!, t.tz[i]!) });
  });
  const towers = buildings(bspecs, rng);
  group.add(towers);
  ds.push(towers);
  return { group, disposables: ds };
}
