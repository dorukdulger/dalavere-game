import * as THREE from 'three';
import type { PlayerInfo } from '../shared/protocol';
import type { HostApp } from './app';
import { Bursts } from './fx';
import { Character, sharedResources, spreadLabels } from '../shared/characters';
import { sign } from '../shared/kit';
import { disposeTree, nightScene } from '../shared/world';
import { Mahalle } from './mahalle';

/** Final: kürsü, şampiyonlar, konfeti. */
export class FinalScene {
  private scene = nightScene(24);
  private mahalle = new Mahalle();
  private rockets: { p: THREE.Vector3; v: number; top: number; color: string }[] = [];
  private bursts = new Bursts(0.7, 7);
  private nextRocket = 0.6;
  private camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.5, 300);
  private chars: { c: Character; jump: number }[] = [];
  private confetti: THREE.Points;
  private vel: Float32Array;
  private t = 0;
  private stop: () => void;

  constructor(app: HostApp, rows: { info: PlayerInfo; place: number; total: number }[]) {
    this.scene.add(this.mahalle.group, this.bursts.points);
    const heights = [3.2, 2.2, 1.5];
    const colors = ['#d81e3a', '#1f7a5c', '#ff8a1f'];
    const slots = [0, -4.2, 4.2]; // 1. ortada, 2. solda, 3. sağda
    for (let k = 0; k < 3; k++) {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(4, heights[k]!, 4),
        new THREE.MeshLambertMaterial({ color: colors[k] }),
      );
      box.position.set(slots[k]!, heights[k]! / 2, 0);
      box.castShadow = box.receiveShadow = true;
      const lip = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.28, 4.3), new THREE.MeshLambertMaterial({ color: '#fff3d9' }));
      lip.position.set(slots[k]!, heights[k]! - 0.13, 0);
      lip.castShadow = lip.receiveShadow = true;
      this.scene.add(box, lip, sign(String(k + 1), colors[k]!, '#fff3d9', 1.9, 1.3, slots[k]!, heights[k]! / 2 - 0.15, 2.02));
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
        // Alkışlayanlar kürsünün iki yanında
        const side = rest % 2 ? 1 : -1;
        const k = rest >> 1;
        c.root.position.set(side * (7.6 + (k % 3) * 2.7), 0, 0.5 + Math.floor(k / 3) * 3.4 + (k % 3) * 0.7);
        c.root.rotation.y = -side * 0.4;
        c.root.scale.setScalar(0.85);
        rest++;
      }
      if (r.place > 3) c.hideLabel(); // yalnız kürsüdekilerin adı görünür, gerisi sağdaki listede
      if (r.place === 1) c.root.scale.setScalar((total.get(0) ?? 1) > 1 ? 1.05 : 1.25);
      c.cheer = r.place <= 3;
      this.scene.add(c.root);
      this.chars.push({ c, jump: r.place === 1 ? 1 : r.place <= 3 ? 0.5 : 0.15 });
    }
    // Konfeti
    const N = 900;
    const pos = new Float32Array(N * 3);
    const col = new Float32Array(N * 3);
    this.vel = new Float32Array(N);
    const palette = ['#d81e3a', '#ff8a1f', '#ffc93c', '#35c07f', '#fff3d9'].map((h) => new THREE.Color(h));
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
    const spot = new THREE.SpotLight('#fff2c0', 900, 50, 0.5, 0.6);
    spot.position.set(0, 18, 6);
    spot.target.position.set(0, 3, 0);
    this.scene.add(spot, spot.target);

    app.stage.show({ scene: this.scene, camera: this.camera });
    this.stop = app.stage.addTicker((dt) => this.update(dt));
  }

  private update(dt: number) {
    this.t += dt;
    // Sağdaki puan listesi sahneyi kapatmasın: kamera biraz sağa bakar
    this.camera.position.set(3 + Math.sin(this.t * 0.2) * 5, 6.6, 23 + Math.cos(this.t * 0.15) * 2);
    this.camera.lookAt(3, 5.2, 0);
    this.mahalle.update(dt);
    this.fireworks(dt);
    for (const { c, jump } of this.chars) {
      const base = c.root.userData.baseY ?? (c.root.userData.baseY = c.root.position.y);
      c.root.position.y = base + Math.abs(Math.sin(this.t * 4 + base)) * jump;
      c.root.rotation.y = Math.sin(this.t * 1.5 + base) * 0.4;
      c.animate(dt, 0.4, jump > 0.5);
    }
    spreadLabels(this.chars.filter((x) => x.jump >= 0.5).map(({ c }) => c), this.camera, dt);
    const p = (this.confetti.geometry.attributes.position as THREE.BufferAttribute);
    const arr = p.array as Float32Array;
    for (let i = 0; i < this.vel.length; i++) {
      arr[i * 3 + 1] = arr[i * 3 + 1]! - this.vel[i]! * dt;
      arr[i * 3] = arr[i * 3]! + Math.sin(this.t * 2 + i) * dt;
      if (arr[i * 3 + 1]! < 0) arr[i * 3 + 1] = 25;
    }
    p.needsUpdate = true;
  }

  /** Damların üstünde havai fişek */
  private fireworks(dt: number) {
    this.bursts.update(dt);
    this.nextRocket -= dt;
    if (this.nextRocket <= 0) {
      this.nextRocket = 0.35 + Math.random() * 0.7;
      const palette = ['#ffc93c', '#ff5a6e', '#7fe0ff', '#8dff9a', '#ff9ad8'];
      this.rockets.push({ p: new THREE.Vector3((Math.random() - 0.5) * 46, 8, -26 - Math.random() * 10), v: 16, top: 17 + Math.random() * 8, color: palette[Math.floor(Math.random() * palette.length)]! });
    }
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i]!;
      r.p.y += r.v * dt;
      if (r.p.y < r.top) continue;
      this.bursts.emit(r.p, r.color, 46, 11);
      this.rockets.splice(i, 1);
    }
  }

  dispose() {
    this.stop();
    this.mahalle.dispose();
    this.bursts.dispose();
    this.chars.forEach(({ c }) => c.dispose());
    disposeTree(this.scene, sharedResources());
    this.scene.clear();
  }
}
