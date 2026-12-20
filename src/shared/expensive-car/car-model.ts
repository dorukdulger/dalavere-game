import * as THREE from 'three';
import { bodyMaterial } from '../player-material';

/** Klasik açık mavi dolmuş; oyuncunun rengi bel şeridinde ve tavandaki tabelada */
const BLUE = '#46b4e6';

const G = {
  body: new THREE.BoxGeometry(2.3, 1.05, 4.9),
  cabin: new THREE.BoxGeometry(2.2, 0.85, 4.6),
  roof: new THREE.BoxGeometry(2.34, 0.16, 4.8),
  pillar: new THREE.BoxGeometry(0.12, 0.85, 0.14),
  stripe: new THREE.BoxGeometry(2.34, 0.2, 4.94),
  bumper: new THREE.BoxGeometry(2.38, 0.24, 0.2),
  grille: new THREE.BoxGeometry(1.1, 0.32, 0.06),
  light: new THREE.BoxGeometry(0.42, 0.24, 0.08),
  wheel: new THREE.CylinderGeometry(0.48, 0.48, 0.42, 14).rotateZ(Math.PI / 2),
  sign: new THREE.BoxGeometry(1.2, 0.4, 0.14),
  signFace: new THREE.PlaneGeometry(1.1, 0.32),
  flame: new THREE.ConeGeometry(0.45, 2.2, 10).rotateX(-Math.PI / 2),
  // Eşya etkileri (Faz B)
  aura: new THREE.SphereGeometry(3.3, 20, 14),
  busBody: new THREE.BoxGeometry(2.7, 2.5, 8.4),
  busWin: new THREE.BoxGeometry(2.74, 0.8, 7.4),
  busStripe: new THREE.BoxGeometry(2.74, 0.25, 8.44),
  busJoint: new THREE.BoxGeometry(2.76, 2.3, 0.5),
};
const M = {
  blue: new THREE.MeshStandardMaterial({ color: BLUE, roughness: 0.45, metalness: 0.1 }),
  white: new THREE.MeshStandardMaterial({ color: '#f4f6ff', roughness: 0.5 }),
  // Yarı saydam cam: sürücü (oyuncunun karakteri ve şapkası) içeriden görünsün
  glass: new THREE.MeshStandardMaterial({ color: '#1a2348', metalness: 0.3, roughness: 0.15, transparent: true, opacity: 0.4, depthWrite: false }),
  dark: new THREE.MeshStandardMaterial({ color: '#20233a', roughness: 0.8 }),
  tire: new THREE.MeshStandardMaterial({ color: '#15151c', roughness: 0.9 }),
  head: new THREE.MeshBasicMaterial({ color: '#fff6c0' }),
  tail: new THREE.MeshBasicMaterial({ color: '#ff2040' }),
  flame: new THREE.MeshBasicMaterial({ color: '#ffb020', transparent: true, opacity: 0.85 }),
  /** Nazar halesi: rengi animateItemFx ile döner (bütün arabalarda aynı) */
  aura: new THREE.MeshBasicMaterial({ color: '#4fb4ff', transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending }),
  busRed: new THREE.MeshStandardMaterial({ color: '#e8343c', roughness: 0.45 }),
  busWin: new THREE.MeshStandardMaterial({ color: '#203050', roughness: 0.2, metalness: 0.3 }),
  busJoint: new THREE.MeshStandardMaterial({ color: '#20233a', roughness: 0.9 }),
};
/** Tabela yazısı tuvalden: ilk araba yapılırken kurulur (testlerde DOM yok) */
let signText: THREE.MeshBasicMaterial | null = null;

function signMaterial(): THREE.MeshBasicMaterial {
  if (signText) return signText;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 72;
  const g = c.getContext('2d')!;
  g.font = '900 54px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 8;
  g.strokeStyle = '#0b1030';
  g.strokeText('DOLMUŞ', 128, 40);
  g.fillStyle = '#ffffff';
  g.fillText('DOLMUŞ', 128, 40);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  signText = new THREE.MeshBasicMaterial({ map: tex, transparent: true });
  return signText;
}

export function carSharedResources(): unknown[] {
  return [...Object.values(G), ...Object.values(M), ...(signText ? [signText, signText.map] : [])];
}

export interface CarModel {
  group: THREE.Group;
  wheels: THREE.Mesh[];
  flame: THREE.Mesh;
  seat: THREE.Group;
  /** Nazar Boncuğu halesi */
  aura: THREE.Mesh;
  /** Metrobüs kaplaması (otomatik pilotta dolmuşun üstünü örter) */
  bus: THREE.Group;
}

/** Eşya etkilerini modele uygula (TV ve telefon aynı): nazar halesi, metrobüs, elektrikte küçülme */
export function applyItemFx(m: CarModel, fx: { starT: number; autoT: number; shrinkT: number }, shrinkScale: number, dt: number) {
  m.aura.visible = fx.starT > 0;
  if (m.aura.visible) m.aura.scale.setScalar(0.92 + Math.sin(performance.now() / 90) * 0.08);
  m.bus.visible = fx.autoT > 0;
  const want = fx.shrinkT > 0 && fx.autoT <= 0 && fx.starT <= 0 ? shrinkScale : 1;
  const cur = m.group.scale.x;
  m.group.scale.setScalar(cur + (want - cur) * Math.min(1, dt * 8));
}

/** Nazar halesinin rengi döner (karede bir kez) */
export function animateItemFx() {
  M.aura.color.setHSL(((performance.now() / 1500) % 1 + 1) % 1, 0.9, 0.6);
}

/** Mavi dolmuş. +z yönüne bakar. Sürücü sol koltukta, camdan görünür. */
export function makeCarModel(colorIndex: number): CarModel {
  const group = new THREE.Group();
  const paint = bodyMaterial(colorIndex);
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    group.add(o);
    return o;
  };
  add(G.body, M.blue, 0, 0.98, 0);
  add(G.stripe, paint, 0, 1.22, 0);
  add(G.cabin, M.glass, 0, 1.92, -0.05);
  add(G.roof, M.white, 0, 2.42, -0.05);
  for (const x of [-1.1, 1.1]) for (const z of [2.2, 0.75, -0.8, -2.25]) add(G.pillar, M.blue, x, 1.92, z);
  for (const z of [2.5, -2.5]) add(G.bumper, M.dark, 0, 0.52, z);
  add(G.grille, M.dark, 0, 0.92, 2.46);
  for (const s of [-0.78, 0.78]) {
    add(G.light, M.head, s, 0.95, 2.47);
    add(G.light, M.tail, s, 1.05, -2.47);
  }
  // Tavanda oyuncu renginde "DOLMUŞ" tabelası (önden ve arkadan okunur)
  add(G.sign, paint, 0, 2.72, 1.7);
  add(G.signFace, signMaterial(), 0, 2.72, 1.78);
  add(G.signFace, signMaterial(), 0, 2.72, 1.62).rotation.y = Math.PI;
  const wheels: THREE.Mesh[] = [];
  for (const [x, z] of [[-1.1, 1.6], [1.1, 1.6], [-1.1, -1.55], [1.1, -1.55]] as const) {
    wheels.push(add(G.wheel, M.tire, x, 0.48, z));
  }
  const flame = add(G.flame, M.flame, 0, 0.7, -3.1);
  flame.visible = false;
  // Sürücü sol koltukta (+x sol taraf), kafası cam bandında
  const seat = new THREE.Group();
  seat.position.set(0.5, 0.95, 1.2);
  seat.scale.setScalar(0.62);
  group.add(seat);
  const aura = add(G.aura, M.aura, 0, 1.4, 0);
  aura.visible = false;
  const bus = new THREE.Group();
  for (const [geo, mat, y, z] of [
    [G.busBody, M.busRed, 1.75, -0.4],
    [G.busWin, M.busWin, 2.3, -0.4],
    [G.busStripe, M.white, 1.3, -0.4],
    [G.busJoint, M.busJoint, 1.75, -0.4],
  ] as const) {
    const o = new THREE.Mesh(geo, mat);
    o.position.set(0, y, z);
    bus.add(o);
  }
  bus.visible = false;
  group.add(bus);
  return { group, wheels, flame, seat, aura, bus };
}
