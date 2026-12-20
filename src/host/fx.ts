/** Ortak "his" efektleri: parçacık patlaması, kamera sarsıntısı, emoji sprite. */
import * as THREE from 'three';

export { Bursts } from '../shared/bursts';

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
