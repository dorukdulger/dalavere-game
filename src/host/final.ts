import * as THREE from 'three';
import type { PlayerInfo } from '../shared/protocol';
import type { HostApp } from './app';
import { Character, sharedResources } from '../shared/characters';
import { disposeTree, ground, nightScene } from '../shared/world';

/** Final: kürsü, şampiyonlar, konfeti. */
export class FinalScene {
  private scene = nightScene();
  private camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.5, 300);
  private chars: { c: Character; jump: number }[] = [];
  private confetti: THREE.Points;
  private vel: Float32Array;
  private t = 0;
  private stop: () => void;

  constructor(app: HostApp, rows: { info: PlayerInfo; place: number; total: number }[]) {
    this.scene.add(ground(200));
    const heights = [3.2, 2.2, 1.5];
    const colors = ['#ffd84a', '#d8e0f0', '#e0915a'];
    const slots = [0, -4.2, 4.2]; // 1. ortada, 2. solda, 3. sağda
    for (let k = 0; k < 3; k++) {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(4, heights[k]!, 4),
        new THREE.MeshStandardMaterial({ color: colors[k], metalness: 0.4, roughness: 0.4, emissive: colors[k], emissiveIntensity: 0.15 }),
      );
      box.position.set(slots[k]!, heights[k]! / 2, 0);
      this.scene.add(box);
    }
    // Beraberlikte aynı basamaktakiler basamağa eşit aralıkla yayılır (isimler üst üste binmesin);
    // basamağa sığmayan fazlası (4+) önde, yerdeki sıraya geçer
    const total = new Map<number, number>();
    for (const r of rows) if (r.place <= 3) total.set(r.place - 1, (total.get(r.place - 1) ?? 0) + 1);
    const countAt = new Map<number, number>();
    let rest = 0;
    for (const r of rows) {
      const c = new Character(r.info);
      const placeIdx = r.place - 1;
      const n = placeIdx <= 2 ? countAt.get(placeIdx) ?? 0 : 0;
      if (placeIdx <= 2 && n < 3) {
        countAt.set(placeIdx, n + 1);
        const k = Math.min(3, total.get(placeIdx) ?? 1);
        c.root.position.set(slots[placeIdx]! + (n - (k - 1) / 2) * 1.35, heights[placeIdx]!, (n % 2) * 0.6);
        if (k > 1) {
          c.root.scale.setScalar(0.85);
          c.setLabelHeight(3.3 + (n % 2) * 1.1);
        }
      } else {
        c.root.position.set(-10.5 + (rest % 8) * 3, 0, 8 + Math.floor(rest / 8) * 2.5);
        c.root.scale.setScalar(0.85);
        c.setLabelHeight(3.3 + (rest % 2) * 1.1);
        rest++;
      }
      if (r.place === 1) c.root.scale.setScalar((total.get(0) ?? 1) > 1 ? 1.05 : 1.25);
      this.scene.add(c.root);
      this.chars.push({ c, jump: r.place === 1 ? 1 : r.place <= 3 ? 0.5 : 0.15 });
    }
    // Konfeti
    const N = 900;
    const pos = new Float32Array(N * 3);
    const col = new Float32Array(N * 3);
    this.vel = new Float32Array(N);
    const palette = ['#ff3fa4', '#23d5ff', '#ffd84a', '#5dff8a', '#ffffff'].map((h) => new THREE.Color(h));
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 30;
      pos[i * 3 + 1] = Math.random() * 25;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 20;
      const c = palette[i % palette.length]!;
      col.set([c.r, c.g, c.b], i * 3);
      this.vel[i] = 2 + Math.random() * 3;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.confetti = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.35, vertexColors: true }));
    this.scene.add(this.confetti);
    const spot = new THREE.SpotLight('#fff2c0', 300, 40, 0.5, 0.5);
    spot.position.set(0, 18, 6);
    spot.target.position.set(0, 3, 0);
    this.scene.add(spot, spot.target);

    app.stage.show({ scene: this.scene, camera: this.camera });
    this.stop = app.stage.addTicker((dt) => this.update(dt));
  }

  private update(dt: number) {
    this.t += dt;
    this.camera.position.set(Math.sin(this.t * 0.15) * 16, 7, 17 + Math.cos(this.t * 0.15) * 3);
    this.camera.lookAt(0, 3, 0);
    for (const { c, jump } of this.chars) {
      const base = c.root.userData.baseY ?? (c.root.userData.baseY = c.root.position.y);
      c.root.position.y = base + Math.abs(Math.sin(this.t * 4 + base)) * jump;
      c.root.rotation.y = Math.sin(this.t * 1.5 + base) * 0.4;
      c.animate(dt, 0.4, jump > 0.5);
    }
    const p = (this.confetti.geometry.attributes.position as THREE.BufferAttribute);
    const arr = p.array as Float32Array;
    for (let i = 0; i < this.vel.length; i++) {
      arr[i * 3 + 1] = arr[i * 3 + 1]! - this.vel[i]! * dt;
      arr[i * 3] = arr[i * 3]! + Math.sin(this.t * 2 + i) * dt;
      if (arr[i * 3 + 1]! < 0) arr[i * 3 + 1] = 25;
    }
    p.needsUpdate = true;
  }

  dispose() {
    this.stop();
    this.chars.forEach(({ c }) => c.dispose());
    disposeTree(this.scene, sharedResources());
    this.scene.clear();
  }
}
