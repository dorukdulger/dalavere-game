/**
 * Pahalı Araba parkuru: pist + yol, kemer, direkler, binalar, ağaçlar, hız şeritleri, kutular, kestirme kapısı.
 * TV ve telefon AYNI tohumla birebir aynı parkuru kurar (pist ve dekor kendi rastgele akışlarından).
 * Yalnızca tarayıcıda çalışır (tuval dokuları).
 */
import * as THREE from 'three';
import { makeRng } from '../rng';
import { ground } from '../world';
import { buildDecor } from './decor';
import { THEMES, loopOptions, trackSeed, type Theme, type ThemeId } from './themes';
import { STEP, buildLoopTrack, ribbon, roadWidths, type Track } from './track';
import type { Ramp } from './physics';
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

/** Yol tuzağı: yağ birikintisi (kar temasında buzlanma) kaydırır, çukur yavaşlatır. TV ile telefonda aynı yerde. */
export type TrapKind = 'yag' | 'cukur';
export interface Trap { kind: TrapKind; s: number; lat: number; r: number; x: number; z: number }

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
  /** Faz C rampaları (fizik bunlarla zıplatır; TV ile telefonda aynı) */
  ramps: Ramp[];
  /** Yol tuzakları (TV yakalar; telefon yalnız gösterir) */
  traps: Trap[];
  /** temanın hareketli dekoru (balonlar vb.) */
  animateDecor?: (dt: number, time: number) => void;
  dispose(): void;
}

export function createCourse(seed: number, themeId: ThemeId = 'kar'): Course {
  const theme = THEMES[themeId];
  const track = buildLoopTrack(makeRng(trackSeed(seed, theme.id)), T.lapLength, loopOptions(theme.id));
  // Faz C: değişken yol genişliği (ayrı rastgele akış: pist şekli ve dekor eskisiyle aynı kalır)
  track.hw = roadWidths(track, makeRng((seed ^ 0x2c1b3c6d) >>> 0), {
    base: T.roadHalfWidth, min: T.roadMinHalfWidth, max: T.roadMaxHalfWidth, verge: T.snowWidth, startFlat: 40,
  });
  const rng = makeRng((seed ^ 0x9e3779b9) >>> 0);
  const t = track;
  const W = track.hw;
  const group = new THREE.Group();
  const disposables: { dispose(): void }[] = [];
  const hw = (i: number) => W[i]!;
  const wallAt = (i: number) => W[i]! + T.snowWidth;
  /** Dekor için en geniş duvar: dekor hiçbir yerde yola taşmasın */
  const wall = T.roadMaxHalfWidth + T.snowWidth;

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
  const neg = (f: (i: number) => number, d = 0) => (i: number) => -f(i) - d;
  const pos = (f: (i: number) => number, d = 0) => (i: number) => f(i) + d;
  add(ribbon(t, neg(wallAt), wallAt, 0.015), new THREE.MeshLambertMaterial({ color: theme.verge }));
  add(ribbon(t, neg(hw), hw, 0.02), new THREE.MeshLambertMaterial({ color: theme.road }));
  add(ribbon(t, -0.25, 0.25, 0.04, (i) => Math.floor(i / 4) % 2 === 0), new THREE.MeshBasicMaterial({ color: theme.line }));
  add(ribbon(t, neg(hw, 0.6), neg(hw), 0.05), new THREE.MeshBasicMaterial({ color: theme.edgeL }));
  add(ribbon(t, hw, pos(hw, 0.6), 0.05), new THREE.MeshBasicMaterial({ color: theme.edgeR }));
  add(ribbon(t, neg(wallAt, 2), neg(wallAt), 0.3), new THREE.MeshLambertMaterial({ color: theme.bank }));
  add(ribbon(t, wallAt, pos(wallAt, 2), 0.3), new THREE.MeshLambertMaterial({ color: theme.bank }));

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
    posts.push(new THREE.Vector3(t.px[i]! - t.tz[i]! * side * (hw(i) + 2.5), 0, t.pz[i]! + t.tx[i]! * side * (hw(i) + 2.5)));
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
  const padS: number[] = [];
  for (let s = 120; s < t.length - 60; s += T.padSpacing) {
    const i = t.index(s + rng.range(-40, 40));
    padS.push(i * STEP);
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
  const boxMat = new THREE.MeshStandardMaterial({ map: qTex, emissive: '#ffffff', emissiveIntensity: 0.55, emissiveMap: qTex, roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.93 });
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
  const coinS: number[] = [];
  for (let s0 = 180; s0 < t.length - 60; s0 += T.coinSpacing) {
    const base = s0 + crng.range(-15, 15);
    coinS.push(base + 7);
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
  const off = hw(gi) + T.snowWidth * 0.6;
  const gx = t.px[gi]! - t.tz[gi]! * side * off;
  const gz = t.pz[gi]! + t.tx[gi]! * side * off;
  const gateMesh = new THREE.Mesh(
    new THREE.TorusGeometry(T.shortcutGateRadius, 0.35, 8, 24, Math.PI),
    new THREE.MeshBasicMaterial({ color: '#ff5fd0', transparent: true, opacity: 0.55 }),
  );
  gateMesh.position.set(gx, 0, gz);
  // kapı yola dik: araba içinden geçer
  gateMesh.rotation.y = Math.atan2(t.tx[gi]!, t.tz[gi]!);
  group.add(gateMesh);

  // Rampalar (Faz C): düz yerlerde, kutu, hız şeridi, bozukluk ve kestirmeden uzak
  const boxS: number[] = [];
  for (let s = 80; s < t.length - 40; s += T.boxSpacing) boxS.push(s);
  const ramps = placeRamps(t, makeRng((seed ^ 0x7a3c19e5) >>> 0), [
    ...boxS.map((s) => ({ s, gap: 30 })),
    ...padS.map((s) => ({ s, gap: 22 })),
    ...coinS.map((s) => ({ s, gap: 18 })),
    { s: gi * STEP, gap: 45 },
  ]);
  const rampMat = new THREE.MeshLambertMaterial({ color: theme.edgeL });
  const rampTop = new THREE.MeshBasicMaterial({ map: padTex, transparent: true, depthWrite: false, color: '#ffffff' });
  disposables.push(rampMat, rampTop);
  for (const r of ramps) {
    const m = rampMesh(r.half, rampMat, rampTop, disposables);
    const i = t.index(r.s);
    m.position.set(t.px[i]! - t.tz[i]! * r.lat, 0.02, t.pz[i]! + t.tx[i]! * r.lat);
    m.rotation.y = Math.atan2(t.tx[i]!, t.tz[i]!);
    group.add(m);
  }

  // Yol tuzakları: her şeyden ve rampalardan uzak, yolun bir yanında (yanından geçilebilsin)
  const traps = placeTraps(t, makeRng((seed ^ 0x3c6ef372) >>> 0), [
    ...boxS.map((s) => ({ s, gap: 22 })),
    ...padS.map((s) => ({ s, gap: 18 })),
    ...coinS.map((s) => ({ s, gap: 16 })),
    ...ramps.map((r) => ({ s: r.s, gap: 30 })),
    { s: gi * STEP, gap: 30 },
  ]);
  const icy = theme.id === 'kar';
  const slickTex = trapTexture(icy ? 'buz' : 'yag');
  const holeTex = trapTexture('cukur');
  const slickMat = new THREE.MeshBasicMaterial({ map: slickTex, transparent: true, depthWrite: false });
  const holeMat = new THREE.MeshBasicMaterial({ map: holeTex, transparent: true, depthWrite: false });
  const trapGeo = new THREE.PlaneGeometry(2, 2);
  trapGeo.rotateX(-Math.PI / 2);
  disposables.push(slickTex, holeTex, slickMat, holeMat, trapGeo);
  for (const tr of traps) {
    const m = new THREE.Mesh(trapGeo, tr.kind === 'yag' ? slickMat : holeMat);
    m.position.set(tr.x, 0.06, tr.z);
    // yağ biraz uzun ve yamuk, çukur yuvarlak
    m.scale.set(tr.r * (tr.kind === 'yag' ? 1.25 : 1.15), 1, tr.r * (tr.kind === 'yag' ? 1.6 : 1.15));
    m.rotation.y = Math.atan2(t.tx[t.index(tr.s)]!, t.tz[t.index(tr.s)]!) + (tr.kind === 'yag' ? 0.4 : 0);
    group.add(m);
  }

  return {
    track,
    theme,
    group,
    animateDecor: decor.animate,
    boxes,
    pads,
    coins,
    gate: { x: gx, z: gz, mesh: gateMesh },
    ramps,
    traps,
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

/**
 * Rampa yerleri: pistin %18–88'i arasında, ±24 m boyunca neredeyse düz yerler; engellerden (kutu vb.) uzak,
 * birbirinden en az tur / (rampa sayısı + 2). Yarısı tüm yolu kaplar, yarısı yolun bir yanındadır.
 */
export function placeRamps(t: Track, rng: { next(): number }, avoid: { s: number; gap: number }[]): Ramp[] {
  const n = t.n;
  const head = (i: number) => Math.atan2(t.tx[(i + n) % n]!, t.tz[(i + n) % n]!);
  const out: Ramp[] = [];
  // Önce en düz yerler; yetmezse biraz kıvrımlı yerler de olur
  for (const maxBend of [0.3, 0.55, 0.9]) {
    const pool: number[] = [];
    for (let s = t.length * 0.18; s < t.length * 0.88; s += 4) {
      const i = t.index(s);
      const bend = Math.abs(Math.atan2(Math.sin(head(i + 12) - head(i - 12)), Math.cos(head(i + 12) - head(i - 12))));
      if (bend > maxBend) continue;
      if (avoid.some((a) => Math.abs(a.s - s) < a.gap)) continue;
      pool.push(s);
    }
    pickRamps(t, rng, pool, out);
    if (out.length >= T.rampCount) break;
  }
  return out.sort((a, b) => a.s - b.s);
}

function pickRamps(t: Track, rng: { next(): number }, pool: number[], out: Ramp[]) {
  while (out.length < T.rampCount && pool.length) {
    const s = pool.splice(Math.floor(rng.next() * pool.length), 1)[0]!;
    if (out.some((r) => Math.abs(r.s - s) < t.length / (T.rampCount + 2))) continue;
    const half = t.hw?.[t.index(s)] ?? T.roadHalfWidth;
    const full = rng.next() < 0.5;
    const side = rng.next() < 0.5 ? -1 : 1;
    out.push(full ? { s, lat: 0, half } : { s, lat: side * half * 0.5, half: half * 0.5 });
  }
}

/**
 * Tuzak yerleri: turda her trapSpacing'de bir (±%25), başlangıçtan 140 m sonra; kutu, hız şeridi, bozukluk,
 * rampa ve kestirmeden uzak. Yolun bir yanında durur: öbür yandan her zaman geçilir.
 */
export function placeTraps(t: Track, rng: { next(): number; range(a: number, b: number): number }, avoid: { s: number; gap: number }[]): Trap[] {
  const out: Trap[] = [];
  for (let s0 = 140; s0 < t.length - 60; s0 += T.trapSpacing) {
    let s = -1;
    for (let k = 0; k < 8 && s < 0; k++) {
      const c = s0 + rng.range(-0.25, 0.25) * T.trapSpacing;
      if (c < 120 || c > t.length - 50) continue;
      if (!avoid.some((a) => Math.abs(a.s - c) < a.gap)) s = c;
    }
    if (s < 0) continue;
    const kind: TrapKind = rng.next() < 0.55 ? 'yag' : 'cukur';
    const r = kind === 'yag' ? T.slickRadius : T.potholeRadius;
    const i = t.index(s);
    const half = t.hw?.[i] ?? T.roadHalfWidth;
    const side = rng.next() < 0.5 ? -1 : 1;
    const lat = side * rng.range(0.15, 0.55) * Math.max(0, half - r - 1);
    out.push({ kind, s: i * STEP, lat, r, x: t.px[i]! - t.tz[i]! * lat, z: t.pz[i]! + t.tx[i]! * lat });
  }
  return out;
}

/** Tuzak dokusu (yukarıdan bakılır, şeffaf kenar): yağ gökkuşağı parıltılı, buz mavi çatlaklı, çukur karanlık delik */
function trapTexture(kind: 'yag' | 'buz' | 'cukur'): THREE.CanvasTexture {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const blob = (r: number, wob: number, seed: number) => {
    g.beginPath();
    for (let a = 0; a <= 64; a++) {
      const th = (a / 64) * Math.PI * 2;
      const rr = r * (1 + wob * Math.sin(th * 3 + seed) + wob * 0.6 * Math.sin(th * 5 + seed * 2));
      const x = S / 2 + Math.cos(th) * rr;
      const y = S / 2 + Math.sin(th) * rr;
      if (a) g.lineTo(x, y);
      else g.moveTo(x, y);
    }
    g.closePath();
  };
  if (kind === 'cukur') {
    // koyu yolda seçilsin: sarı uyarı halkası, açık renk kırık asfalt kenarı, içe doğru kararan delik
    g.lineWidth = 5;
    g.strokeStyle = '#ffd23aaa';
    g.setLineDash([10, 8]);
    g.beginPath();
    g.arc(S / 2, S / 2, 61, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
    blob(56, 0.07, 1.3);
    g.fillStyle = '#9a9288';
    g.fill();
    const grad = g.createRadialGradient(S / 2, S / 2, 6, S / 2, S / 2, 52);
    grad.addColorStop(0, '#050403');
    grad.addColorStop(0.7, '#1c1a17');
    grad.addColorStop(1, '#3a3632');
    blob(50, 0.08, 2.1);
    g.fillStyle = grad;
    g.fill();
    g.strokeStyle = '#2a2724';
    g.lineWidth = 3;
    for (let k = 0; k < 6; k++) {
      const th = k * 1.05 + 0.3;
      g.beginPath();
      g.moveTo(S / 2 + Math.cos(th) * 52, S / 2 + Math.sin(th) * 52);
      g.lineTo(S / 2 + Math.cos(th + 0.15) * 63, S / 2 + Math.sin(th + 0.15) * 63);
      g.stroke();
    }
  } else if (kind === 'yag') {
    blob(54, 0.12, 0.7);
    g.fillStyle = '#07070cee';
    g.fill();
    // gökkuşağı yağ parıltısı
    const sheen = g.createLinearGradient(20, 20, 108, 108);
    ['#ff3fa4', '#ffd84a', '#5dff8a', '#23d5ff', '#a05dff'].forEach((col, k) => sheen.addColorStop(k / 4, col));
    g.globalAlpha = 0.35;
    blob(34, 0.18, 2.4);
    g.fillStyle = sheen;
    g.fill();
    g.globalAlpha = 0.5;
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.ellipse(48, 46, 12, 5, -0.6, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 1;
  } else {
    blob(56, 0.1, 0.4);
    const grad = g.createRadialGradient(S / 2 - 10, S / 2 - 10, 4, S / 2, S / 2, 60);
    grad.addColorStop(0, '#ffffffee');
    grad.addColorStop(1, '#8fdcffcc');
    g.fillStyle = grad;
    g.fill();
    g.strokeStyle = '#ffffffaa';
    g.lineWidth = 2;
    for (let k = 0; k < 5; k++) {
      const th = k * 1.3;
      g.beginPath();
      g.moveTo(S / 2, S / 2);
      g.lineTo(S / 2 + Math.cos(th) * 30, S / 2 + Math.sin(th) * 30);
      g.lineTo(S / 2 + Math.cos(th + 0.3) * 48, S / 2 + Math.sin(th + 0.3) * 48);
      g.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Kama: arkası yerde, kalkış kenarı (yerel z = 0) rampHeight yüksekliğinde; üstünde ok deseni */
function rampMesh(half: number, mat: THREE.Material, topMat: THREE.Material, ds: { dispose(): void }[]): THREE.Group {
  const L = T.rampLength;
  const H = T.rampHeight;
  const w = half;
  // yüzler: eğim, arka (dik), iki yan
  const v = [
    -w, 0, -L, w, 0, -L, w, H, 0, -w, 0, -L, w, H, 0, -w, H, 0, // eğim
    -w, H, 0, w, H, 0, w, 0, 0, -w, H, 0, w, 0, 0, -w, 0, 0, // kalkış yüzü
    -w, 0, -L, -w, H, 0, -w, 0, 0, // sol
    w, 0, -L, w, 0, 0, w, H, 0, // sağ
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  geo.computeVertexNormals();
  const top = new THREE.PlaneGeometry(w * 2 - 0.6, Math.hypot(L, H) - 0.4);
  ds.push(geo, top);
  const g = new THREE.Group();
  const body = new THREE.Mesh(geo, mat);
  (body.material as THREE.Material).side = THREE.DoubleSide;
  const arrows = new THREE.Mesh(top, topMat);
  // hız şeridi okları gibi ileri bakar, eğime yatırılır
  arrows.rotation.set(-Math.PI / 2 - Math.atan2(H, L), 0, Math.PI);
  arrows.position.set(0, H / 2 + 0.04, -L / 2);
  g.add(body, arrows);
  return g;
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
  sg.font = '900 72px Rubik, system-ui, sans-serif';
  const tw = sg.measureText(text).width;
  if (tw > 480) sg.font = `900 ${Math.floor((72 * 480) / tw)}px Rubik, system-ui, sans-serif`;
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

/** Eşya kutusu: gökkuşağı geçişli, parlak cam gibi; ortada gölgeli "?" ve çapraz parıltı */
function questionTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 256, 256);
  grad.addColorStop(0, '#ffe066');
  grad.addColorStop(0.35, '#ff8a3a');
  grad.addColorStop(0.65, '#ff3fa4');
  grad.addColorStop(1, '#8a5cff');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  // iç panel ve çerçeve (eski Safari'de roundRect yok: düz kare)
  const rr = (x: number, y: number, w: number, h: number, r: number) => (typeof g.roundRect === 'function' ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h));
  g.fillStyle = '#ffffff22';
  g.beginPath();
  rr(22, 22, 212, 212, 28);
  g.fill();
  g.strokeStyle = '#ffffff';
  g.lineWidth = 12;
  g.beginPath();
  rr(10, 10, 236, 236, 34);
  g.stroke();
  // çapraz parıltı
  const shine = g.createLinearGradient(0, 0, 256, 256);
  shine.addColorStop(0.18, '#ffffff00');
  shine.addColorStop(0.28, '#ffffff88');
  shine.addColorStop(0.36, '#ffffff00');
  g.fillStyle = shine;
  g.fillRect(0, 0, 256, 256);
  g.font = '900 176px Rubik, system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#2c234299';
  g.fillText('?', 136, 148);
  g.fillStyle = '#ffffff';
  g.fillText('?', 128, 140);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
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
