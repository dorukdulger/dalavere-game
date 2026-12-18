import * as THREE from 'three';
import { bodyMaterial } from '../player-material';

const G = {
  body: new THREE.BoxGeometry(2.3, 0.7, 4),
  nose: new THREE.BoxGeometry(2.1, 0.45, 1.2),
  windshield: new THREE.BoxGeometry(1.9, 0.55, 0.08),
  wheel: new THREE.CylinderGeometry(0.5, 0.5, 0.45, 12).rotateZ(Math.PI / 2),
  light: new THREE.BoxGeometry(0.45, 0.2, 0.1),
  spoiler: new THREE.BoxGeometry(2.4, 0.12, 0.5),
  post: new THREE.BoxGeometry(0.12, 0.5, 0.12),
  flame: new THREE.ConeGeometry(0.45, 2.2, 10).rotateX(-Math.PI / 2),
  stripe: new THREE.BoxGeometry(0.4, 0.02, 4.05),
};
const M = {
  glass: new THREE.MeshStandardMaterial({ color: '#10153a', metalness: 0.6, roughness: 0.15 }),
  tire: new THREE.MeshStandardMaterial({ color: '#15151c', roughness: 0.9 }),
  head: new THREE.MeshBasicMaterial({ color: '#fff6c0' }),
  tail: new THREE.MeshBasicMaterial({ color: '#ff2040' }),
  flame: new THREE.MeshBasicMaterial({ color: '#ffb020', transparent: true, opacity: 0.85 }),
  gold: new THREE.MeshStandardMaterial({ color: '#ffd84a', metalness: 0.8, roughness: 0.25 }),
  white: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 }),
};

export function carSharedResources(): unknown[] {
  return [...Object.values(G), ...Object.values(M)];
}

export interface CarModel {
  group: THREE.Group;
  wheels: THREE.Mesh[];
  flame: THREE.Mesh;
  seat: THREE.Group;
}

/** "Pahalı" spor araba: altın şeritli, spoylerli. +z yönüne bakar. */
export function makeCarModel(colorIndex: number): CarModel {
  const group = new THREE.Group();
  const paint = bodyMaterial(colorIndex);
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    group.add(o);
    return o;
  };
  add(G.body, paint, 0, 0.65, 0);
  add(G.nose, paint, 0, 0.55, 2.3);
  add(G.windshield, M.glass, 0, 1.25, 0.75).rotation.x = -0.45; // üstü açık: sürücü görünsün
  add(G.stripe, M.gold, 0, 1.01, 0);
  add(G.spoiler, paint, 0, 1.45, -1.85);
  add(G.post, M.tire, -0.8, 1.15, -1.85);
  add(G.post, M.tire, 0.8, 1.15, -1.85);
  for (const s of [-0.75, 0.75]) {
    add(G.light, M.head, s, 0.65, 2.91);
    add(G.light, M.tail, s, 0.75, -2.01);
  }
  const wheels: THREE.Mesh[] = [];
  for (const [x, z] of [[-1.15, 1.35], [1.15, 1.35], [-1.15, -1.3], [1.15, -1.3]] as const) {
    wheels.push(add(G.wheel, M.tire, x, 0.5, z));
  }
  const flame = add(G.flame, M.flame, 0, 0.7, -3.2);
  flame.visible = false;
  const seat = new THREE.Group();
  seat.position.set(0, 0.85, -0.45);
  seat.scale.setScalar(0.62);
  group.add(seat);
  return { group, wheels, flame, seat };
}
