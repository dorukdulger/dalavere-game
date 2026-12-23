/** Yarışma programının 3B stüdyosu: perde, ışıklar, sunucu ve sütunlarında yarışmacılar (Game Show). */
import * as THREE from 'three';
import { Character, sharedResources, spreadLabels } from '../shared/characters';
import { PLAYER_COLORS } from '../shared/constants';
import { halo, sign } from '../shared/kit';
import type { PlayerInfo } from '../shared/protocol';
import { disposeTree, withShadow } from '../shared/world';
import { Bursts } from './fx';
import type { Stage } from './stage';

const PINK = '#ff6fb5';
const CYAN = '#5cd6f7';
const GOLD = '#ffdc85';
/** Yarışmacı sütununun boyu: puansızken ve liderde */
const LOW = 0.7;
const HIGH = 4.2;
const DROP = 9;
/** Sıra hafif yay çizer: uçlar bu kadar öne gelir */
const EDGE = 1.6;

interface Contestant {
  id: string;
  c: Character;
  column: THREE.Group;
  x: number;
  z: number;
  h: number;
  goal: number;
  /** Ayağının sütundan yüksekliği ve hızı */
  y: number;
  v: number;
  on: boolean;
  named: boolean;
}

export class ShowStage {
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.5, 120);
  private list = new Map<string, Contestant>();
  private host: Character;
  private talk = 0;
  /** Ampullü tabela */
  private marquee = new THREE.Group();
  private bulbs: THREE.Mesh[] = [];
  private bulbMats = [new THREE.MeshBasicMaterial({ color: GOLD }), new THREE.MeshBasicMaterial({ color: '#7a5a30' })];
  private beams: THREE.Mesh[] = [];
  private spot = new THREE.SpotLight('#fff2d8', 500, 40, 0.34, 0.6);
  private bursts = new Bursts(0.4, 7);
  private pos = new THREE.Vector3(0, 5.4, 21);
  private look = new THREE.Vector3(0, 3, 0);
  private toPos = this.pos.clone();
  private toLook = this.look.clone();
  private t = 0;
  private scale: number;
  /** Yarışmacı sırasının yarı genişliği */
  private half: number;

  constructor(private stage: Stage, players: PlayerInfo[], onStage: boolean) {
    const s = this.scene;
    s.background = new THREE.Color('#0a0f2a');
    s.fog = new THREE.Fog('#0a0f2a', 36, 80);
    const key = withShadow(new THREE.DirectionalLight('#fff4e4', 1.5), 14, 1024);
    key.position.set(-8, 16, 14);
    s.add(new THREE.HemisphereLight('#c4ccff', '#4a2f66', 1.35), key, this.spot, this.spot.target, this.bursts.points);
    this.spot.position.set(0, 15, 10);

    const floor = new THREE.Mesh(new THREE.CylinderGeometry(15, 15.4, 0.5, 64), new THREE.MeshStandardMaterial({ color: '#27306f', roughness: 0.45 }));
    floor.position.y = -0.25;
    floor.receiveShadow = true;
    s.add(floor);
    for (const [r, color] of [[14.6, PINK], [9.4, CYAN]] as const) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.12, r, 96).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color }));
      ring.position.y = 0.02;
      s.add(ring);
    }
    s.add(this.curtain());
    this.marquee.add(sign('Yılbaşı Partisi', '#17133a', GOLD, 11, 2.1, 0, 9.4, -6.6));
    s.add(this.marquee);
    const bulb = new THREE.SphereGeometry(0.13, 10, 8);
    for (let i = 0; i < 40; i++) {
      const side = i < 16 ? 0 : i < 20 ? 1 : i < 36 ? 2 : 3;
      const k = side === 0 ? i / 16 : side === 1 ? (i - 16) / 4 : side === 2 ? (i - 20) / 16 : (i - 36) / 4;
      const b = new THREE.Mesh(bulb, this.bulbMats[i % 2]);
      b.position.set(side === 0 ? -5.7 + k * 11.4 : side === 1 ? 5.7 : side === 2 ? 5.7 - k * 11.4 : -5.7, side === 0 ? 10.65 : side === 1 ? 10.65 - k * 2.5 : side === 2 ? 8.15 : 8.15 + k * 2.5, -6.5);
      this.bulbs.push(b);
      this.marquee.add(b);
    }
    for (const [x, color] of [[-9, PINK], [9, CYAN], [-3.5, CYAN], [3.5, PINK]] as const) {
      const beam = new THREE.Mesh(
        new THREE.ConeGeometry(1.7, 15, 24, 1, true).translate(0, -7.5, 0),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }),
      );
      beam.position.set(x, 14, -4.5);
      const lamp = halo(color, 2.2, 0.8);
      lamp.position.copy(beam.position);
      this.beams.push(beam);
      s.add(beam, lamp);
    }

    const n = players.length;
    const gap = Math.min(2.7, 19 / n);
    this.half = ((n - 1) / 2) * gap;

    // Sunucu: silindir şapkalı, elinde mikrofon, sıranın solunda (kimsenin önünü kapatmaz)
    this.host = new Character({ id: 'sunucu', name: 'Sunucu', colorIndex: 9, hat: 1, ready: true, connected: true, fake: true, admin: false } as PlayerInfo, false);
    this.host.root.position.set(-this.half - 2.4, 0, 2.6);
    this.host.root.rotation.y = 0.35;
    const mic = new THREE.Group();
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.5, 10), new THREE.MeshLambertMaterial({ color: '#2a2238' }));
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), new THREE.MeshStandardMaterial({ color: PINK, roughness: 0.4 }));
    head.position.y = 0.3;
    mic.add(stick, head);
    mic.position.set(-0.05, 0.12, 0.1);
    this.host.hands[1]!.add(mic);
    const tie = new THREE.MeshLambertMaterial({ color: PINK });
    for (const k of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.24, 12), tie);
      wing.rotation.z = (k * Math.PI) / 2;
      wing.position.set(k * 0.13, 0.42, 0.72);
      this.host.body.add(wing);
    }
    s.add(this.host.root);

    this.scale = Math.min(1, gap / 2.1);
    players.forEach((p, i) => {
      const k = i - (n - 1) / 2;
      const x = k * gap;
      const z = 0.6 + (k / Math.max(1, n / 2)) ** 2 * EDGE;
      const column = new THREE.Group();
      const color = PLAYER_COLORS[p.colorIndex]?.hex ?? '#fff';
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.92, 1, 32).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: '#3a4590', roughness: 0.6 }));
      const lip = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.02, 0.18, 32), new THREE.MeshStandardMaterial({ color, roughness: 0.4, emissive: color, emissiveIntensity: 0.35 }));
      shaft.castShadow = shaft.receiveShadow = lip.receiveShadow = true;
      column.add(shaft, lip);
      column.scale.set(this.scale, 1, this.scale);
      column.position.set(x, 0, z);
      const c = new Character(p);
      c.root.scale.setScalar(this.scale);
      c.setLabelScale(0.9);
      c.root.visible = onStage;
      s.add(column, c.root);
      this.list.set(p.id, { id: p.id, c, column, x, z, h: LOW, goal: LOW, y: onStage ? 0 : DROP, v: 0, on: onStage, named: true });
    });
    this.place();
    stage.show({ scene: s, camera: this.camera });
  }

  /** Kıvrımlı perde */
  private curtain(): THREE.Mesh {
    const g = new THREE.CylinderGeometry(17, 17, 24, 260, 1, true, Math.PI * 0.62, Math.PI * 0.76);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getX(i), p.getZ(i));
      const r = 17 + Math.sin(a * 60) * 0.4;
      p.setXYZ(i, Math.sin(a) * r, p.getY(i), Math.cos(a) * r);
    }
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#7d2c6c', roughness: 0.9, side: THREE.BackSide }));
    m.position.set(0, 11.5, 7.5);
    return m;
  }

  // ------------------------------------------------------------ kamera
  /** Bütün sahne. names: ad etiketleri görünsün (üstte büyük yazı varken kapalı) */
  wide(names = true) {
    this.aim(0, 5.2, 21, 0, 3.6, 0);
    this.backdrop(true);
    this.spot.intensity = 0;
    this.names(() => names);
  }

  /** Yarışmacıların tamamı ekranın solundaki part (0-1) kadar yere sığar; sağda tablo durur */
  left(part: number) {
    // Sıranın uçları kameraya daha yakın (EDGE); en yüksek sütun ve adı da kadraja girsin
    const spread = 2 * Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.aspect;
    const far = Math.max(18, (2 * this.half + 3.4) / part / spread);
    const x = far * spread * (0.5 - part / 2);
    this.aim(x, 5.6, far + EDGE, x, 4, 0);
    this.backdrop(false);
    this.spot.intensity = 0;
    this.names(() => true);
  }

  /** Puan tablosunda tabela adların arkasına düşer, sunucu yarım görünür; ikisi de çekilir */
  private backdrop(on: boolean) {
    this.marquee.visible = this.host.root.visible = on;
  }

  /** Hangi ad etiketleri görünsün; hiçbiri: names() */
  names(show: (id: string) => boolean = () => false) {
    for (const p of this.list.values()) p.c.setLabelVisible((p.named = show(p.id)));
  }

  /** Bir yarışmacı. side: kişi ekranın solunda durur (sağda oyun kartları var), yalnız onun adı görünür */
  focus(id: string, side = false) {
    const p = this.list.get(id);
    if (!p) return this.wide();
    const dx = side ? 3.1 : 0;
    this.aim(p.x + dx, p.goal + 2.4, p.z + 9.5, p.x + dx, p.goal + (side ? 1.3 : 0.2), p.z);
    this.backdrop(true);
    this.names((other) => side && other === id);
    this.spot.intensity = 500;
    this.spot.target.position.set(p.x, p.goal, p.z);
  }

  private aim(x: number, y: number, z: number, lx: number, ly: number, lz: number) {
    this.toPos.set(x, y, z);
    this.toLook.set(lx, ly, lz);
  }

  /** Kamera yumuşak geçmeden doğrudan yerine */
  cut() {
    this.pos.copy(this.toPos);
    this.look.copy(this.toLook);
  }

  // ------------------------------------------------------------ yarışmacılar
  has(id: string) {
    return this.list.has(id);
  }

  /** Yukarıdan sütununa düşer */
  enter(id: string) {
    const p = this.list.get(id);
    if (!p || p.on) return;
    p.on = p.c.root.visible = true;
    p.y = DROP;
    p.v = 0;
  }

  enterAll() {
    for (const p of this.list.values()) {
      if (!p.on) this.enter(p.id);
    }
  }

  jump(id: string) {
    const p = this.list.get(id);
    if (p?.on && p.y <= 0.01) p.v = 8;
  }

  cheer(id: string, on = true) {
    const p = this.list.get(id);
    if (p) p.c.cheer = on;
  }

  /** Sütun puana göre yükselir. k: liderin puanına oranı (0-1) */
  raise(id: string, k: number, now = false) {
    const p = this.list.get(id);
    if (!p) return;
    p.goal = LOW + (HIGH - LOW) * Math.max(0, Math.min(1, k));
    if (now) p.h = p.goal;
  }

  confetti(id: string) {
    const p = this.list.get(id);
    if (!p) return;
    const at = new THREE.Vector3(p.x, p.goal + 2.4, p.z + 0.6);
    for (const color of [PINK, CYAN, GOLD]) this.bursts.emit(at, color, 40, 8);
  }

  /** Sunucu konuşuyor: bu kadar saniye kıpırdanır */
  speak(seconds: number) {
    this.talk = seconds;
  }

  update(dt: number) {
    this.t += dt;
    const k = 1 - Math.exp(-dt * 3.2);
    this.pos.lerp(this.toPos, k);
    this.look.lerp(this.toLook, k);
    this.camera.position.set(this.pos.x + Math.sin(this.t * 0.35) * 0.35, this.pos.y + Math.sin(this.t * 0.27) * 0.15, this.pos.z);
    this.camera.lookAt(this.look);
    const blink = Math.floor(this.t * 2.5) % 2;
    this.bulbs.forEach((b, i) => (b.material = this.bulbMats[(i + blink) % 2]!));
    this.beams.forEach((b, i) => {
      b.rotation.z = Math.sin(this.t * 0.6 + i * 1.7) * 0.4;
      b.rotation.x = -0.25 + Math.sin(this.t * 0.45 + i) * 0.12;
    });
    this.talk -= dt;
    const talking = this.talk > 0;
    this.host.animate(dt, talking ? 0.55 : 0.05);
    this.host.hands[1]!.position.set(0.5, talking ? 0.78 : 0.62, 0.72);
    for (const p of this.list.values()) {
      p.h += (p.goal - p.h) * (1 - Math.exp(-dt * 4.5));
      if (p.on && (p.y > 0 || p.v > 0)) {
        p.v -= 26 * dt;
        p.y += p.v * dt;
        if (p.y <= 0) {
          p.y = 0;
          p.v = p.v < -8 ? -p.v * 0.3 : 0;
        }
      }
      p.c.animate(dt, p.c.cheer ? 0.5 : 0.08, p.y > 0.05);
    }
    this.place();
    this.bursts.update(dt);
    spreadLabels([...this.list.values()].filter((p) => p.on && p.named).map((p) => p.c), this.camera, dt);
  }

  private place() {
    for (const p of this.list.values()) {
      p.column.children[0]!.scale.y = p.h;
      p.column.children[1]!.position.y = p.h;
      p.c.root.position.set(p.x, p.h + 0.09 + p.y, p.z);
    }
  }

  dispose() {
    this.stage.show(null);
    this.bursts.dispose();
    this.host.dispose();
    for (const p of this.list.values()) p.c.dispose();
    disposeTree(this.scene, sharedResources());
    this.bulbMats.forEach((m) => m.dispose());
    this.scene.clear();
  }
}
