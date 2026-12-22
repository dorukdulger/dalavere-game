/** Parçacık patlaması (TV ve telefon ortak). */
import * as THREE from 'three';
import { flake } from './world';

const MAX = 600;

/** Tek bir Points nesnesiyle çok sayıda küçük patlama. */
export class Bursts {
  /** Telefon yavaşsa (FPS düşük) yeni parçacık üretme */
  enabled = true;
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
    this.points = new THREE.Points(g, new THREE.PointsMaterial({ size: size * 1.3, map: flake(), vertexColors: true, transparent: true, depthWrite: false }));
    this.points.frustumCulled = false;
    this.pos.fill(-9999);
  }

  emit(at: THREE.Vector3, color: string, count = 24, speed = 9) {
    if (!this.enabled) return;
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

