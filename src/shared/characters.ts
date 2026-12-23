import * as THREE from 'three';
import { PLAYER_COLORS } from './constants';
import { bodyMaterial, bodyMaterials } from './player-material';
import type { PlayerInfo } from './protocol';

// Paylaşılan geometri ve malzemeler: karakter silinince bunlar silinmez.
const G = {
  body: new THREE.SphereGeometry(0.8, 28, 20),
  eyeWhite: new THREE.SphereGeometry(0.17, 16, 12),
  pupil: new THREE.SphereGeometry(0.09, 12, 8),
  cheek: new THREE.SphereGeometry(0.1, 8, 6),
  foot: new THREE.SphereGeometry(0.24, 10, 6),
  hand: new THREE.SphereGeometry(0.17, 10, 6),
  cone: new THREE.ConeGeometry(0.5, 1, 12),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 16),
  ball: new THREE.SphereGeometry(0.5, 12, 8),
  torus: new THREE.TorusGeometry(0.5, 0.12, 8, 24),
  box: new THREE.BoxGeometry(1, 1, 1),
  halfBall: new THREE.SphereGeometry(0.5, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2),
  glint: new THREE.SphereGeometry(0.03, 6, 4),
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
  shine: new THREE.MeshBasicMaterial({ color: '#ffffff' }),
  foot: mat('#2a2238'),
  pink: mat('#ff5fb8'),
  blue: mat('#3a6bff'),
  halo: new THREE.MeshBasicMaterial({ color: '#fff3a0' }),
  party: mat('#22e0ff', { emissive: '#004455' }),
};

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
  g.font = '900 64px Nunito, system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 16;
  g.lineJoin = 'round';
  g.strokeStyle = '#17133a';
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
  /** Gövde + ayaklar (isim etiketi hariç): taklalar ve yatmalar buradan döner */
  readonly rig = new THREE.Group();
  readonly body = new THREE.Group();
  private label: THREE.Sprite | null = null;
  private hat: THREE.Group | null = null;
  private skin: THREE.Mesh;
  /** 0 sol, 1 sağ (karakterin baktığı yöne göre değil, ekrandaki -x / +x) */
  readonly feet: THREE.Mesh[] = [];
  readonly hands: THREE.Mesh[] = [];
  private eyes: THREE.Group[] = [];
  /** Gözleri kocaman aç (düşerken, valiz çarpınca) */
  shocked = false;
  private blink = 1 + Math.random() * 3;
  /** Kollar havada, sevinçli (tur kazanan, final) */
  cheer = false;
  private t = Math.random() * 10;
  private key = '';
  private labelY = 3.3;

  constructor(info: PlayerInfo, private showLabel = true) {
    this.root.add(this.rig);
    this.rig.add(this.body);
    this.skin = mesh(G.body, bodyMaterial(info.colorIndex), 0, 0.85, 0, 1, 0.95, 1);
    this.body.add(this.skin);
    for (const s of [-1, 1]) {
      const eye = new THREE.Group();
      eye.position.set(s * 0.26, 1.05, 0.66);
      eye.add(mesh(G.eyeWhite, M.white), mesh(G.pupil, M.black, 0, 0, 0.14), mesh(G.glint, M.shine, 0.035, 0.04, 0.215));
      this.eyes.push(eye);
      this.body.add(eye);
      this.body.add(mesh(G.cheek, M.cheek, s * 0.45, 0.85, 0.6, 1, 0.6, 0.6));
      const hand = mesh(G.hand, bodyMaterial(info.colorIndex), s * 0.82, 0.7, 0.1);
      this.hands.push(hand);
      this.body.add(hand);
      const f = mesh(G.foot, M.foot, s * 0.3, 0.12, 0.1, 1, 0.7, 1.3);
      this.feet.push(f);
      this.rig.add(f);
    }
    this.setInfo(info);
  }

  setInfo(info: PlayerInfo) {
    const key = `${info.name}|${info.colorIndex}|${info.hat}`;
    if (key === this.key) return;
    this.key = key;
    this.skin.material = bodyMaterial(info.colorIndex);
    this.hands.forEach((h) => (h.material = bodyMaterial(info.colorIndex)));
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
      this.label.position.y = this.labelY;
      this.labelWidth = Math.max(1, info.name.length * 0.39);
      this.setLabelScale(this.labelScale);
      this.root.add(this.label);
    }
  }

  /** İsim etiketinin yüksekliği (yan yana duranların isimleri üst üste binmesin diye) */
  setLabelHeight(y: number) {
    this.labelY = y;
    if (this.label) this.label.position.y = y;
  }

  hideLabel() {
    this.setLabelVisible(false);
  }

  setLabelVisible(on: boolean) {
    if (this.label) this.label.visible = on;
  }

  setLabelScale(k: number) {
    this.labelScale = k;
    this.label?.scale.set(4.2 * k, 1.05 * k, 1);
  }

  /** Etiketin büyütme oranı (isim değişince de korunur) */
  labelScale = 1;

  /** Etiketteki yazının yaklaşık genişliği (dünya birimi) */
  labelWidth = 2;

  /** spreadLabels: hedef yüksekliğe yumuşakça git */
  liftLabel(y: number, dt: number) {
    if (this.label) this.label.position.y += (y - this.label.position.y) * Math.min(1, dt * 10);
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
    // Kollar: yürürken sallanır, havada ve sevinçte yukarı
    const up = airborne || this.cheer;
    this.hands.forEach((h, i) => {
      const s = i ? 1 : -1;
      const swing = Math.sin(this.t + i * Math.PI) * speed;
      const ty = up ? 1.35 + (this.cheer ? Math.sin(this.t * 1.6 + i) * 0.12 : 0) : 0.7 - Math.abs(swing) * 0.08;
      h.position.y += (ty - h.position.y) * Math.min(1, dt * 14);
      h.position.z = 0.1 - swing * 0.32;
      h.position.x = s * (up ? 0.9 : 0.82);
    });
    this.face(dt, speed);
  }

  /** Göz kırpma ve şapkanın kendi hareketi; kendi pozunu veren oyunlar da her karede çağırır */
  face(dt: number, speed = 0) {
    this.blink -= dt;
    if (this.blink < -0.12) this.blink = 1.5 + Math.random() * 4;
    const open = this.shocked ? 1.3 : 1;
    this.eyes.forEach((e) => e.scale.set(open, this.blink < 0 && !this.shocked ? 0.1 : open, open));
    const prop = this.hat?.getObjectByName('propeller');
    if (prop) prop.rotation.y += dt * (6 + speed * 20);
    const halo = this.hat?.getObjectByName('halo');
    if (halo) halo.position.y = 0.55 + Math.sin(performance.now() / 500) * 0.08;
  }

  dispose() {
    if (this.label) {
      this.label.material.map?.dispose();
      this.label.material.dispose();
    }
    this.root.removeFromParent();
  }
}

const PV = new THREE.Vector3();
/**
 * Kalabalıkta isimler üst üste binmesin: ekranda çakışan etiketler kademe kademe yükselir.
 * Her karede çağrılır; 12 oyuncuda maliyeti yok denecek kadar az.
 */
export function spreadLabels(chars: Iterable<Character>, camera: THREE.PerspectiveCamera, dt: number, height: number | ((c: Character) => number) = 3.3) {
  const list = [...chars].filter((c) => c.root.visible).map((c) => {
    const base = typeof height === 'number' ? height : height(c);
    PV.copy(c.root.position);
    PV.y += base * c.root.scale.y;
    const depth = PV.distanceTo(camera.position);
    PV.project(camera);
    // Dünya biriminin ekrandaki karşılığı (yükseklik = 2)
    const unit = 1 / (depth * Math.tan((camera.fov * Math.PI) / 360));
    return { c, base, x: PV.x * camera.aspect, y: PV.y, w: c.labelWidth * c.labelScale * unit * c.root.scale.x, h: 0.85 * c.labelScale * unit * c.root.scale.y, unit: unit * c.root.scale.y };
  });
  list.sort((a, b) => a.y - b.y);
  const placed: typeof list = [];
  for (const l of list) {
    const y0 = l.y;
    for (let guard = 0; guard < 12; guard++) {
      const hit = placed.find((o) => Math.abs(o.x - l.x) < (o.w + l.w) / 2 && Math.abs(o.y - l.y) < (o.h + l.h) / 2);
      if (!hit) break;
      l.y = hit.y + (hit.h + l.h) / 2 + 1e-4;
    }
    placed.push(l);
    l.c.liftLabel(l.base + (l.y - y0) / l.unit, dt);
  }
}

/** Paylaşılan kaynaklar: sahne temizlenirken bunlar silinmemeli. */
export function sharedResources(): Set<unknown> {
  return new Set<unknown>([...Object.values(G), ...Object.values(M), ...bodyMaterials()]);
}
