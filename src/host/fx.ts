/** Ortak "his" efektleri: parçacık patlaması, kamera sarsıntısı, emoji sprite. */
import * as THREE from 'three';

const MAX = 600;

/** Tek bir Points nesnesiyle çok sayıda küçük patlama. */
export class Bursts {
  readonly points: THREE.Points;
  private pos = new Float32Array(MAX * 3);
  private col = new Float32Array(MAX * 3);
  private vel = new Float32Array(MAX * 3);
  private life = new Float32Array(MAX);
  private next = 0;
  private c = new THREE.Color();

  constructor(size = 0.5, private gravity = 14) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.points = new THREE.Points(g, new THREE.PointsMaterial({ size, vertexColors: true, transparent: true, depthWrite: false }));
    this.points.frustumCulled = false;
    this.pos.fill(-9999);
  }

  emit(at: THREE.Vector3, color: string, count = 24, speed = 9) {
    this.c.set(color);
    for (let k = 0; k < count; k++) {
      const i = this.next;
      this.next = (this.next + 1) % MAX;
      this.pos.set([at.x, at.y, at.z], i * 3);
      const a = Math.random() * Math.PI * 2;
      const up = Math.random();
      const sp = speed * (0.4 + Math.random() * 0.6);
      this.vel.set([Math.cos(a) * sp * (1 - up * 0.5), up * sp * 1.2, Math.sin(a) * sp * (1 - up * 0.5)], i * 3);
      this.col.set([this.c.r, this.c.g, this.c.b], i * 3);
      this.life[i] = 0.5 + Math.random() * 0.5;
    }
  }

  update(dt: number) {
    for (let i = 0; i < MAX; i++) {
      if (this.life[i]! <= 0) continue;
      this.life[i] = this.life[i]! - dt;
      const k = i * 3;
      this.vel[k + 1] = this.vel[k + 1]! - this.gravity * dt;
      this.pos[k] = this.pos[k]! + this.vel[k]! * dt;
      this.pos[k + 1] = this.pos[k + 1]! + this.vel[k + 1]! * dt;
      this.pos[k + 2] = this.pos[k + 2]! + this.vel[k + 2]! * dt;
      if (this.life[i]! <= 0) this.pos[k + 1] = -9999;
    }
    (this.points.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.points.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose() {
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}

/** Kamera sarsıntısı: shake(şiddet) ile tetiklenir, apply() ile kameraya eklenir. */
export class Shake {
  private amount = 0;
  shake(power: number) {
    this.amount = Math.min(1.5, this.amount + power);
  }
  apply(camera: THREE.Camera, dt: number) {
    if (this.amount <= 0.001) return;
    camera.position.x += (Math.random() - 0.5) * this.amount;
    camera.position.y += (Math.random() - 0.5) * this.amount;
    this.amount *= Math.exp(-8 * dt);
  }
}

/** Emoji'den sprite dokusu (önbellekli). dispose gerekmez: oyun boyunca az sayıda. */
const emojiCache = new Map<string, THREE.CanvasTexture>();
export function emojiSprite(emoji: string, scale = 2): THREE.Sprite {
  let tex = emojiCache.get(emoji);
  if (!tex) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    g.font = '100px system-ui, "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(emoji, 64, 72);
    tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    emojiCache.set(emoji, tex);
  }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
  s.scale.set(scale, scale, 1);
  return s;
}

/** Telefona canlı durum yazarken ağı boğmamak için: değiştiyse ve en az gap sn geçtiyse gönder. */
export class HintThrottle {
  private last = new Map<string, { text: string; at: number }>();
  constructor(private gap = 0.6) {}
  maybe(pid: string, text: string, send: (t: string) => void, urgent = false) {
    const now = performance.now() / 1000;
    const l = this.last.get(pid);
    if (l?.text === text) return;
    if (!urgent && l && now - l.at < this.gap) return;
    this.last.set(pid, { text, at: now });
    send(text);
  }
}
