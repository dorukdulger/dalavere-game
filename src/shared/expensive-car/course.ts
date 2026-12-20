/**
 * Pahalı Araba parkuru: pist + yol, kemer, direkler, binalar, ağaçlar, hız şeritleri, kutular, kestirme kapısı.
 * TV ve telefon AYNI tohumla birebir aynı parkuru kurar (pist ve dekor kendi rastgele akışlarından).
 * Yalnızca tarayıcıda çalışır (tuval dokuları).
 */
import * as THREE from 'three';
import { makeRng } from '../rng';
import { ground } from '../world';
import { buildDecor } from './decor';
import { THEMES, type Theme, type ThemeId } from './themes';
import { buildLoopTrack, ribbon, type Track } from './track';
import { CAR_TUNING as T } from './tuning';

/** Oyunlar arasında paylaşılır, silinmez */
export const PROP_GEO = {
  box: new THREE.BoxGeometry(1.6, 1.6, 1.6),
  ball: new THREE.IcosahedronGeometry(0.6, 1),
  ice: new THREE.CylinderGeometry(1, 1, 0.08, 20),
  coin: new THREE.CylinderGeometry(0.75, 0.75, 0.16, 18).rotateX(Math.PI / 2),
  zabita: new THREE.SphereGeometry(1, 16, 10),
};

/** Uçan zabıta: lacivert gövde, tepede kırmızı-mavi lamba */
export function makeZabitaMesh(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(PROP_GEO.zabita, new THREE.MeshStandardMaterial({ color: '#1f3a8a', emissive: '#1a40ff', emissiveIntensity: 0.5 }));
  body.scale.set(1.3, 0.8, 1.6);
  const red = new THREE.Mesh(PROP_GEO.zabita, new THREE.MeshBasicMaterial({ color: '#ff2a40' }));
  red.scale.setScalar(0.45);
  red.position.set(-0.45, 0.8, 0);
  const blue = new THREE.Mesh(PROP_GEO.zabita, new THREE.MeshBasicMaterial({ color: '#2f8bff' }));
  blue.scale.setScalar(0.45);
  blue.position.set(0.45, 0.8, 0);
  g.add(body, red, blue);
  g.scale.setScalar(1.4);
  return g;
}

export const makeBallMaterial = () => new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.3, emissive: '#3060ff', emissiveIntensity: 0.4 });
export const makeIceMaterial = () => new THREE.MeshBasicMaterial({ color: '#9fe8ff', transparent: true, opacity: 0.75 });

export interface Course {
  track: Track;
  theme: Theme;
  /** Sahneye eklenecek her şey */
  group: THREE.Group;
  /** Sırası TV ile telefonda aynıdır (telefon görünürlüğü indeksle alır) */
  boxes: { mesh: THREE.Mesh; x: number; z: number }[];
  pads: { x: number; z: number }[];
  /** Yolda toplanan bozukluklar (sırası TV ile telefonda aynı) */
  coins: { mesh: THREE.Mesh; x: number; z: number }[];
  gate: { x: number; z: number; mesh: THREE.Mesh };
  /** temanın hareketli dekoru (balonlar vb.) */
  animateDecor?: (dt: number, time: number) => void;
  dispose(): void;
}

export function createCourse(seed: number, themeId: ThemeId = 'kar'): Course {
  const theme = THEMES[themeId];
  const track = buildLoopTrack(makeRng(seed), T.lapLength, { minRadius: T.minCurveRadius, minGap: T.minTrackGap, wiggle: theme.shape.wiggle, aspect: theme.shape.aspect });
  const rng = makeRng((seed ^ 0x9e3779b9) >>> 0);
  const t = track;
  const group = new THREE.Group();
  const disposables: { dispose(): void }[] = [];
  const hw = T.roadHalfWidth;
  const wall = hw + T.snowWidth;

  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < t.n; i++) {
    minX = Math.min(minX, t.px[i]!); maxX = Math.max(maxX, t.px[i]!);
    minZ = Math.min(minZ, t.pz[i]!); maxZ = Math.max(maxZ, t.pz[i]!);
  }
  const g = ground(Math.max(maxX - minX, maxZ - minZ) + 300, theme.ground);
  g.position.set((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
  group.add(g);

  const add = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
    const m = new THREE.Mesh(geo, mat);
    group.add(m);
    return m;
  };
  // Yol dışı şerit (kar / çim / kum): zemin başka renkteyse de görünsün
  add(ribbon(t, -wall, wall, 0.015), new THREE.MeshLambertMaterial({ color: theme.verge }));
  add(ribbon(t, -hw, hw, 0.02), new THREE.MeshLambertMaterial({ color: theme.road }));
  add(ribbon(t, -0.25, 0.25, 0.04, (i) => Math.floor(i / 4) % 2 === 0), new THREE.MeshBasicMaterial({ color: theme.line }));
  add(ribbon(t, -hw - 0.6, -hw, 0.05), new THREE.MeshBasicMaterial({ color: theme.edgeL }));
  add(ribbon(t, hw, hw + 0.6, 0.05), new THREE.MeshBasicMaterial({ color: theme.edgeR }));
  add(ribbon(t, -wall - 2, -wall, 0.3), new THREE.MeshLambertMaterial({ color: theme.bank }));
  add(ribbon(t, wall, wall + 2, 0.3), new THREE.MeshLambertMaterial({ color: theme.bank }));

  // Kapalı devre: başlangıç çizgisi aynı zamanda bitiş
  group.add(finishLine(t, '#ffd84a', 'BAŞLA · BİTİŞ'));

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
  const postMesh = new THREE.InstancedMesh(postGeo, new THREE.MeshLambertMaterial({ color: theme.post }), posts.length);
  const bulbMesh = new THREE.InstancedMesh(bulbGeo, new THREE.MeshBasicMaterial({ color: '#ffffff' }), posts.length);
  const m4 = new THREE.Matrix4();
  const neon = theme.bulbs;
  posts.forEach((p, k) => {
    m4.makeTranslation(p.x, 0, p.z);
    postMesh.setMatrixAt(k, m4);
    bulbMesh.setMatrixAt(k, m4);
    bulbMesh.setColorAt(k, new THREE.Color(neon[k % 3]!));
  });
  group.add(postMesh, bulbMesh);

  // Temanın dekoru (binalar, ağaçlar, köprü, peri bacaları, neon kemerler…)
  const decor = buildDecor(theme, t, rng, wall);
  group.add(decor.group);
  disposables.push(...decor.disposables);

  // Hız şeritleri: yolda parlayan oklar
  const padTex = chevronTexture();
  disposables.push(padTex);
  const padMat = new THREE.MeshBasicMaterial({ map: padTex, transparent: true, depthWrite: false });
  const padGeo = new THREE.PlaneGeometry(5, 6);
  const pads: Course['pads'] = [];
  for (let s = 120; s < t.length - 60; s += T.padSpacing) {
    const i = t.index(s + rng.range(-40, 40));
    const lat = rng.range(-6, 6);
    const x = t.px[i]! - t.tz[i]! * lat;
    const z = t.pz[i]! + t.tx[i]! * lat;
    const m = new THREE.Mesh(padGeo, padMat);
    m.rotation.set(-Math.PI / 2, 0, Math.atan2(t.tx[i]!, t.tz[i]!) + Math.PI);
    m.position.set(x, 0.07, z);
    group.add(m);
    pads.push({ x, z });
  }

  // Kutular
  const qTex = questionTexture();
  disposables.push(qTex);
  const boxMat = new THREE.MeshStandardMaterial({ map: qTex, emissive: '#ffb000', emissiveIntensity: 0.6, emissiveMap: qTex, transparent: true, opacity: 0.95 });
  const boxes: Course['boxes'] = [];
  for (let s = 80; s < t.length - 40; s += T.boxSpacing) {
    const i = t.index(s);
    for (const lat of [-7, -2.5, 2.5, 7]) {
      const mesh = new THREE.Mesh(PROP_GEO.box, boxMat);
      const x = t.px[i]! - t.tz[i]! * lat;
      const z = t.pz[i]! + t.tx[i]! * lat;
      mesh.position.set(x, 1.4, z);
      group.add(mesh);
      boxes.push({ mesh, x, z });
    }
  }

  // Bozukluklar: yolda 4'lü sıralar (ayrı rastgele akış: pist ve dekor eskisiyle aynı kalır)
  const crng = makeRng((seed ^ 0x51ed27a3) >>> 0);
  const coinMat = new THREE.MeshStandardMaterial({ color: '#ffc93a', metalness: 0.6, roughness: 0.3, emissive: '#a06a00', emissiveIntensity: 0.5 });
  disposables.push(coinMat);
  const coins: Course['coins'] = [];
  for (let s0 = 180; s0 < t.length - 60; s0 += T.coinSpacing) {
    const base = s0 + crng.range(-15, 15);
    const lat = crng.range(-7, 7);
    for (let k = 0; k < 4; k++) {
      const i = t.index(base + k * 5);
      const x = t.px[i]! - t.tz[i]! * lat;
      const z = t.pz[i]! + t.tx[i]! * lat;
      const mesh = new THREE.Mesh(PROP_GEO.coin, coinMat);
      mesh.position.set(x, 1.1, z);
      group.add(mesh);
      coins.push({ mesh, x, z });
    }
  }

  // Gizli kestirme: viraj içinde, karın içinde parıldayan şeker kamışı kapı
  const gi = t.index(rng.range(0.3, 0.6) * t.length);
  const side = rng.next() < 0.5 ? -1 : 1;
  const off = hw + T.snowWidth * 0.6;
  const gx = t.px[gi]! - t.tz[gi]! * side * off;
  const gz = t.pz[gi]! + t.tx[gi]! * side * off;
  const gateMesh = new THREE.Mesh(
    new THREE.TorusGeometry(T.shortcutGateRadius, 0.35, 8, 24, Math.PI),
    new THREE.MeshBasicMaterial({ color: '#ff5fd0', transparent: true, opacity: 0.55 }),
  );
  gateMesh.position.set(gx, 0, gz);
  gateMesh.rotation.y = Math.atan2(t.tx[gi]!, t.tz[gi]!) + Math.PI / 2;
  group.add(gateMesh);

  return {
    track,
    theme,
    group,
    animateDecor: decor.animate,
    boxes,
    pads,
    coins,
    gate: { x: gx, z: gz, mesh: gateMesh },
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

/** Kutuları döndür, kestirme kapısını nabız gibi parlat (TV ve telefon aynı) */
export function animateCourse(c: Course, dt: number) {
  for (const b of c.boxes) {
    b.mesh.rotation.y += dt * 1.5;
    b.mesh.rotation.x += dt * 0.7;
  }
  for (const c0 of c.coins) c0.mesh.rotation.y += dt * 3;
  (c.gate.mesh.material as THREE.MeshBasicMaterial).opacity = 0.35 + Math.sin(performance.now() / 300) * 0.2;
  c.animateDecor?.(dt, performance.now() / 1000);
}

function finishLine(t: Track, color: string, text: string): THREE.Group {
  const i = 0;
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
  const holder = new THREE.Group();
  holder.position.set(t.px[i]!, 0.06, t.pz[i]!);
  holder.rotation.y = Math.atan2(t.tx[i]!, t.tz[i]!);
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
  return holder;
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
