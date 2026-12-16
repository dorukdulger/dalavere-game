import * as THREE from 'three';
import { PLAYER_COLORS } from '../shared/constants';
import type { PlayerInfo } from '../shared/protocol';

// Paylaşılan geometri ve malzemeler: karakter silinince bunlar silinmez.
const G = {
  body: new THREE.IcosahedronGeometry(0.8, 2),
  eyeWhite: new THREE.SphereGeometry(0.17, 12, 8),
  pupil: new THREE.SphereGeometry(0.09, 10, 6),
  cheek: new THREE.SphereGeometry(0.1, 8, 6),
  foot: new THREE.SphereGeometry(0.24, 10, 6),
  hand: new THREE.SphereGeometry(0.17, 10, 6),
  cone: new THREE.ConeGeometry(0.5, 1, 12),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 16),
  ball: new THREE.SphereGeometry(0.5, 12, 8),
  torus: new THREE.TorusGeometry(0.5, 0.12, 8, 24),
  box: new THREE.BoxGeometry(1, 1, 1),
  halfBall: new THREE.SphereGeometry(0.5, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2),
};
const mat = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.05, ...extra });
const M = {
  white: mat('#ffffff'),
  black: mat('#111118'),
  red: mat('#e0203a'),
  gold: mat('#ffcc33', { metalness: 0.6, roughness: 0.3, emissive: '#5a3a00' }),
  brown: mat('#6b3d1c'),
  cheek: mat('#ff7fa8'),
  foot: mat('#2a2238'),
  pink: mat('#ff5fb8'),
  blue: mat('#3a6bff'),
  halo: new THREE.MeshBasicMaterial({ color: '#fff3a0' }),
  party: mat('#22e0ff', { emissive: '#004455' }),
};
const bodyMats = new Map<number, THREE.MeshStandardMaterial>();
export function bodyMaterial(colorIndex: number): THREE.MeshStandardMaterial {
  let m = bodyMats.get(colorIndex);
  if (!m) {
    const hex = PLAYER_COLORS[colorIndex]?.hex ?? '#888888';
    m = mat(hex, { emissive: new THREE.Color(hex).multiplyScalar(0.12), roughness: 0.45 });
    bodyMats.set(colorIndex, m);
  }
  return m;
}

function mesh(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx) {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.scale.set(sx, sy, sz);
  o.castShadow = true;
  return o;
}

/** 12 farklı şapka: renge güvenmeden ayırt edilebilsin diye. */
export function makeHat(index: number): THREE.Group {
  const h = new THREE.Group();
  switch (index % 12) {
    case 0: // Noel Baba
      h.add(mesh(G.torus, M.white, 0, 0.02, 0, 0.95, 0.95, 0.95));
      h.children[0]!.rotation.x = Math.PI / 2;
      h.add(mesh(G.cone, M.red, 0, 0.45, 0, 1, 0.9, 1));
      h.add(mesh(G.ball, M.white, 0.15, 0.92, 0, 0.32));
      h.rotation.z = -0.25;
      break;
    case 1: // Silindir
      h.add(mesh(G.cyl, M.black, 0, 0.02, 0, 1.6, 0.06, 1.6));
      h.add(mesh(G.cyl, M.black, 0, 0.45, 0, 0.95, 0.85, 0.95));
      h.add(mesh(G.cyl, M.red, 0, 0.12, 0, 0.98, 0.14, 0.98));
      break;
    case 2: // Taç
      h.add(mesh(G.cyl, M.gold, 0, 0.12, 0, 0.95, 0.3, 0.95));
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        h.add(mesh(G.cone, M.gold, Math.sin(a) * 0.4, 0.42, Math.cos(a) * 0.4, 0.22, 0.35, 0.22));
      }
      break;
    case 3: // Bere
      h.add(mesh(G.halfBall, M.blue, 0, -0.05, 0, 1.25, 1.0, 1.25));
      h.add(mesh(G.torus, M.white, 0, -0.02, 0, 1.1, 1.1, 0.8));
      h.children[1]!.rotation.x = Math.PI / 2;
      h.add(mesh(G.ball, M.white, 0, 0.62, 0, 0.36));
      break;
    case 4: { // Pervaneli
      h.add(mesh(G.halfBall, M.red, 0, -0.05, 0, 1.2, 0.8, 1.2));
      h.add(mesh(G.cyl, M.black, 0, 0.45, 0, 0.06, 0.3, 0.06));
      const prop = new THREE.Group();
      prop.name = 'propeller';
      prop.position.y = 0.6;
      prop.add(mesh(G.box, M.party, 0, 0, 0, 1.4, 0.04, 0.18));
      prop.add(mesh(G.box, M.gold, 0, 0, 0, 0.18, 0.04, 1.4));
      h.add(prop);
      break;
    }
    case 5: // Geyik boynuzu
      for (const s of [-1, 1]) {
        const a = mesh(G.cyl, M.brown, s * 0.35, 0.35, 0, 0.12, 0.8, 0.12);
        a.rotation.z = -s * 0.35;
        const b = mesh(G.cyl, M.brown, s * 0.55, 0.55, 0, 0.1, 0.45, 0.1);
        b.rotation.z = -s * 1.1;
        h.add(a, b);
      }
      h.add(mesh(G.ball, M.red, 0, -0.55, 0.78, 0.28)); // kırmızı burun
      break;
    case 6: // Parti şapkası
      h.add(mesh(G.cone, M.party, 0, 0.5, 0, 0.8, 1.2, 0.8));
      h.add(mesh(G.ball, M.pink, 0, 1.12, 0, 0.3));
      h.rotation.z = 0.2;
      break;
    case 7: // Aşçı
      h.add(mesh(G.cyl, M.white, 0, 0.2, 0, 0.9, 0.45, 0.9));
      h.add(mesh(G.ball, M.white, 0, 0.62, 0, 1.25, 0.75, 1.25));
      break;
    case 8: { // Hale
      const t = mesh(G.torus, M.halo, 0, 0.55, 0, 0.75, 0.75, 0.75);
      t.rotation.x = Math.PI / 2;
      t.name = 'halo';
      h.add(t);
      break;
    }
    case 9: // Viking
      h.add(mesh(G.halfBall, mat('#9aa4b8', { metalness: 0.7, roughness: 0.3 }), 0, -0.05, 0, 1.2, 0.95, 1.2));
      for (const s of [-1, 1]) {
        const c = mesh(G.cone, M.white, s * 0.62, 0.32, 0, 0.22, 0.7, 0.22);
        c.rotation.z = -s * 0.9;
        h.add(c);
      }
      break;
    case 10: // Kovboy
      h.add(mesh(G.cyl, M.brown, 0, 0.02, 0, 2.0, 0.07, 1.6));
      h.add(mesh(G.cyl, M.brown, 0, 0.32, 0, 0.9, 0.6, 0.9));
      break;
    default: // Fiyonk
      for (const s of [-1, 1]) {
        const c = mesh(G.cone, M.pink, s * 0.28, 0.1, 0, 0.35, 0.5, 0.35);
        c.rotation.z = s * Math.PI / 2;
        h.add(c);
      }
      h.add(mesh(G.ball, M.pink, 0, 0.1, 0, 0.22));
      h.position.x = 0.35;
      break;
  }
  return h;
}

export function makeLabel(name: string, color: string): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.font = '900 64px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 14;
  g.strokeStyle = '#0b1030';
  g.strokeText(name, 256, 64);
  g.fillStyle = color;
  g.fillText(name, 256, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(4.2, 1.05, 1);
  s.renderOrder = 10;
  return s;
}

/** Tombul oyuncu karakteri. root ayak hizasındadır, +z yönüne bakar. */
export class Character {
  readonly root = new THREE.Group();
  readonly body = new THREE.Group();
  private label: THREE.Sprite | null = null;
  private hat: THREE.Group | null = null;
  private skin: THREE.Mesh;
  private feet: THREE.Mesh[] = [];
  private t = Math.random() * 10;
  private key = '';

  constructor(info: PlayerInfo, private showLabel = true) {
    this.root.add(this.body);
    this.skin = mesh(G.body, bodyMaterial(info.colorIndex), 0, 0.85, 0, 1, 0.95, 1);
    this.body.add(this.skin);
    for (const s of [-1, 1]) {
      this.body.add(mesh(G.eyeWhite, M.white, s * 0.26, 1.05, 0.66));
      this.body.add(mesh(G.pupil, M.black, s * 0.26, 1.05, 0.8));
      this.body.add(mesh(G.cheek, M.cheek, s * 0.45, 0.85, 0.6, 1, 0.6, 0.6));
      this.body.add(mesh(G.hand, bodyMaterial(info.colorIndex), s * 0.82, 0.7, 0.1));
      const f = mesh(G.foot, M.foot, s * 0.3, 0.12, 0.1, 1, 0.7, 1.3);
      this.feet.push(f);
      this.root.add(f);
    }
    this.setInfo(info);
  }

  setInfo(info: PlayerInfo) {
    const key = `${info.name}|${info.colorIndex}|${info.hat}`;
    if (key === this.key) return;
    this.key = key;
    this.skin.material = bodyMaterial(info.colorIndex);
    this.body.children.forEach((c) => {
      if (c instanceof THREE.Mesh && c.geometry === G.hand) c.material = bodyMaterial(info.colorIndex);
    });
    if (this.hat) this.body.remove(this.hat);
    this.hat = makeHat(info.hat);
    this.hat.position.y += 1.55;
    this.body.add(this.hat);
    if (this.showLabel) {
      if (this.label) {
        this.root.remove(this.label);
        this.label.material.map?.dispose();
        this.label.material.dispose();
      }
      this.label = makeLabel(info.name, PLAYER_COLORS[info.colorIndex]?.hex ?? '#fff');
      this.label.position.y = 3.3;
      this.root.add(this.label);
    }
  }

  setConnected(connected: boolean) {
    if (this.label) this.label.material.opacity = connected ? 1 : 0.35;
  }

  /** speed: 0..1 yürüme şiddeti */
  animate(dt: number, speed: number, airborne = false) {
    this.t += dt * (4 + speed * 10);
    const bob = airborne ? 0 : Math.abs(Math.sin(this.t)) * 0.12 * (0.3 + speed);
    this.body.position.y = bob;
    const squash = airborne ? 1.08 : 1 - Math.sin(this.t * 2) * 0.03;
    this.body.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));
    this.feet.forEach((f, i) => {
      f.position.z = 0.1 + (airborne ? 0 : Math.sin(this.t + i * Math.PI) * 0.25 * speed);
    });
    const prop = this.hat?.getObjectByName('propeller');
    if (prop) prop.rotation.y += dt * (6 + speed * 20);
    const halo = this.hat?.getObjectByName('halo');
    if (halo) halo.position.y = 0.55 + Math.sin(this.t * 0.5) * 0.08;
  }

  dispose() {
    if (this.label) {
      this.label.material.map?.dispose();
      this.label.material.dispose();
    }
    this.root.removeFromParent();
  }
}

/** Paylaşılan kaynaklar: sahne temizlenirken bunlar silinmemeli. */
export function sharedResources(): Set<unknown> {
  return new Set<unknown>([...Object.values(G), ...Object.values(M), ...bodyMats.values()]);
}
