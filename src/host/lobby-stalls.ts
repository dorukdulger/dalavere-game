/** Meydandaki yılbaşı pazarı: seçenekler tezgâh ya da tabeladır, yönetici önündeki halıda durunca seçilir. */
import * as THREE from 'three';
import { Kit } from '../shared/kit';
import { disposeTree } from '../shared/world';

export interface Stall {
  id: string;
  title: string;
  /** Başlığın altında ikinci satır */
  sub?: string;
  /** Tezgâhın üstünde duran simgeler */
  icons?: string[];
  color: string;
  /** Önündeki halının ortası */
  x: number;
  z: number;
  w: number;
  /** tezgâh: tenteli dükkân (oyunlar) · tabela: iki direkli levha (ayarlar) */
  look: 'stall' | 'post';
  /** Seçili ayar: beyaz çerçeve */
  on?: boolean;
  /** Koyu levha: ikinci derecede işler (geri, vazgeç) */
  ghost?: boolean;
  disabled?: boolean;
  /** Halıda durma süresi (sn) */
  hold?: number;
  /** Üstünde durulunca ekranın tepesinde yazan başlık ve açıklama (oyunlarda kuralı yazar) */
  tell?: [string, string];
  pick: () => void;
}

const HOLD = 1.5;
const MAT_R = 2.2;
const INK = '#17133a';
const DARK = '#1c2455';
const SNOW = '#f4f7ff';
const BULBS = ['#ffd45e', '#ff5a6e', '#7fe0ff', '#8dff9a'];
/** Tuvalde bir dünya biriminin pikseli */
const PX = 84;
/** Levhalar kameraya doğru yatık */
const TILT = -0.26;

interface Place {
  stall: Stall;
  sign: THREE.Mesh;
  fill: THREE.Mesh;
  ring: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  hit: THREE.Mesh[];
}

const DISC = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2);
const RING = new THREE.RingGeometry(0.9, 1, 48).rotateX(-Math.PI / 2);
const KEEP = new Set<unknown>([DISC, RING]);

export class StallBoard {
  readonly group = new THREE.Group();
  private places: Place[] = [];
  private time = 0;
  private current: Place | null = null;
  /** Seçenekler değişince yöneticinin ayağının altına denk gelen halı, oradan çıkana kadar çalışmaz */
  private blocked: string | null = null;
  private waiting = 0;
  private hovered: Place | null = null;
  private ray = new THREE.Raycaster();

  set(stalls: Stall[], under: { x: number; z: number } | null) {
    disposeTree(this.group, KEEP);
    this.group.clear();
    // Bütün tezgâhlar tek parça seti: kaç tezgâh olursa olsun birkaç çizim çağrısı
    const kit = new Kit();
    this.places = stalls.map((s) => this.build(s, kit));
    this.group.add(kit.build());
    const at = under && this.at(under.x, under.z);
    this.blocked = at ? at.stall.id : null;
    this.current = null;
    this.time = 0;
    this.hovered = null;
  }

  private build(s: Stall, kit: Kit): Place {
    const flat = s.ghost || s.disabled;
    const color = s.disabled ? '#5a659c' : s.color;
    kit.at(s.x, 0, s.z);
    if (s.look === 'stall') stallModel(kit, s.w, color);
    else postModel(kit, s.w);

    const y = s.look === 'stall' ? 4 : 3.4;
    const h = s.look === 'stall' ? 2.4 : 2;
    const sign = plane(signCanvas(s, s.w - 0.1, h), s.w - 0.1, h);
    sign.position.set(s.x, y, s.z - 1.5);
    sign.rotation.x = TILT;
    sign.renderOrder = 11; // isim etiketleri (10) levhanın yazısını kapatmasın
    this.group.add(sign);
    const hit = [sign];
    if (s.icons?.length) {
      const iw = Math.min(s.w - 1, s.icons.length * 1.6);
      const icons = plane(iconCanvas(s.icons, iw, 1.5), iw, 1.5);
      icons.position.set(s.x, 2.02, s.z - 2);
      icons.rotation.x = TILT;
      this.group.add(icons);
    }

    // Halı: koyu zemin, renkli halka; seçilirken içi ortadan dolar
    const disc = (geo: THREE.BufferGeometry, c: string, up: number, opacity: number) => {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity, depthWrite: false }));
      m.position.set(s.x, up, s.z);
      m.scale.setScalar(MAT_R);
      m.renderOrder = 1;
      this.group.add(m);
      return m;
    };
    const base = disc(DISC, flat ? DARK : new THREE.Color(color).multiplyScalar(0.55).getStyle(), 0.03, 0.85);
    const fill = disc(DISC, '#ffffff', 0.04, 0.8);
    const ring = disc(RING, color, 0.05, 1);
    fill.scale.setScalar(0.001);
    hit.push(base);
    return { stall: s, sign, fill, ring, hit };
  }

  private at(x: number, z: number): Place | null {
    return this.places.find((p) => Math.hypot(x - p.stall.x, z - p.stall.z) < MAT_R) ?? null;
  }

  /** Tezgâhın içine girilmez: arkaya geçen karakter tezgâhın önünde kalır */
  block(x: number, z: number): number {
    for (const { stall: s } of this.places) if (s.look === 'stall' && Math.abs(x - s.x) < s.w / 2 + 0.6 && z < s.z - 0.9) return s.z - 0.9;
    return z;
  }

  /** Yöneticinin önünde durduğu ya da farenin gösterdiği seçenek */
  get focus(): Stall | null {
    return (this.current ?? this.hovered)?.stall ?? null;
  }

  /** Kilitli halıda bekliyor: çıkıp yeniden girmesi gerek */
  get stuck(): boolean {
    return this.waiting > 1.2;
  }

  /** boss: yöneticinin yeri. Halıda yeterince durunca seçilir. */
  update(dt: number, boss: { x: number; z: number; grounded: boolean } | null) {
    const under = boss ? this.at(boss.x, boss.z) : null;
    if (!under || under.stall.id !== this.blocked) this.blocked = null;
    this.waiting = under && this.blocked && !under.stall.on ? this.waiting + dt : 0;
    const next = under && !this.blocked ? under : null;
    if (next !== this.current) {
      this.current = next;
      this.time = 0;
    } else if (next && boss!.grounded && !next.stall.disabled) this.time += dt;
    for (const p of this.places) {
      const focus = p === this.current || p === this.hovered;
      const k = p === this.current ? Math.min(1, this.time / (p.stall.hold ?? HOLD)) : 0;
      p.fill.scale.setScalar(Math.max(0.001, k * MAT_R));
      p.sign.scale.setScalar(p.sign.scale.x + ((focus && !p.stall.disabled ? 1.09 : 1) - p.sign.scale.x) * Math.min(1, dt * 12));
    }
    const c = this.current;
    if (c && this.time >= (c.stall.hold ?? HOLD)) {
      this.time = 0;
      this.blocked = c.stall.id; // seçim meydanı değiştirmezse bile art arda çalışmasın
      this.current = null;
      c.stall.pick();
    }
  }

  /** ndc: farenin ekrandaki yeri (-1..1). Üstündeki seçeneği döndürür. */
  hover(ndc: THREE.Vector2 | null, camera: THREE.Camera): Stall | null {
    let hit: Place | null = null;
    if (ndc) {
      this.ray.setFromCamera(ndc, camera);
      const o = this.ray.intersectObjects(this.places.flatMap((p) => p.hit), false)[0]?.object;
      hit = this.places.find((p) => p.hit.includes(o as THREE.Mesh)) ?? null;
    }
    this.hovered = hit?.stall.disabled ? null : hit;
    return this.hovered?.stall ?? null;
  }
}

/** Tenteli ahşap tezgâh. Yerel merkez önündeki halının ortası, önü +z. */
function stallModel(kit: Kit, w: number, color: string) {
  const x = w / 2 - 0.25;
  for (const sx of [-x, x]) {
    kit.mat('box', '#6b4526', sx, 2.7, -1.75, 0.26, 5.4, 0.26);
    kit.mat('box', '#6b4526', sx, 2.4, -4, 0.26, 4.8, 0.26);
  }
  kit.mat('box', '#4a2f22', 0, 2.3, -4.05, w - 0.5, 4.6, 0.16);
  kit.glow('box', '#ffd894', 0, 2.9, -3.92, w - 1, 2.6, 0.06);
  // Tezgâhın önü: renkli kumaş, üstü kremalı tahta
  kit.mat('box', '#8a5a33', 0, 0.6, -2.4, w - 0.5, 1.2, 1.2);
  kit.mat('box', color, 0, 0.7, -1.76, w - 0.5, 0.8, 0.08);
  kit.mat('box', '#fff1dc', 0, 1.25, -2.35, w - 0.2, 0.14, 1.5);
  // Çizgili tente ve kenarındaki kar
  const n = Math.max(5, Math.round(w / 0.9)) | 1;
  for (let i = 0; i < n; i++) kit.mat('box', i % 2 ? '#fff6e6' : color, -w / 2 - 0.2 + (i + 0.5) * ((w + 0.4) / n), 5.65, -2.9, (w + 0.4) / n, 0.14, 3.1, { rx: 0.3 });
  kit.mat('box', SNOW, 0, 6.2, -4.05, w + 0.6, 0.45, 0.9, { rx: 0.3 });
  const b = Math.round(w / 0.75);
  for (let i = 0; i <= b; i++) kit.glow('ball', BULBS[i % BULBS.length]!, -w / 2 + (i * w) / b, 5.22, -1.32, 0.24);
}

/** İki direkli tabela, dibinde kar */
function postModel(kit: Kit, w: number) {
  for (const s of [-1, 1]) {
    const x = s * (w / 2 - 0.5);
    kit.mat('box', '#6b4526', x, 1.7, -1.72, 0.24, 3.4, 0.24);
    kit.mat('ball', SNOW, x, 0, -1.72, 1.1, 0.5, 0.9);
  }
}

function plane(canvas: HTMLCanvasElement, w: number, h: number): THREE.Mesh {
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, transparent: true, fog: false }));
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = Math.round(w * PX);
  c.height = Math.round(h * PX);
  const g = c.getContext('2d')!;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  return [c, g];
}

function signCanvas(s: Stall, w: number, h: number): HTMLCanvasElement {
  const [c, g] = makeCanvas(w, h);
  const flat = s.ghost || s.disabled;
  const W = c.width;
  const H = c.height;
  const lw = s.on ? 18 : 9;
  g.beginPath();
  g.roundRect(lw / 2, lw / 2, W - lw, H - lw, 34);
  g.fillStyle = flat ? DARK : s.color;
  g.fill();
  g.strokeStyle = s.on || !flat ? '#ffffff' : s.disabled ? '#5a659c' : s.color;
  g.lineWidth = lw;
  g.stroke();
  g.fillStyle = flat ? (s.disabled ? '#aab4e6' : '#ffffff') : INK;
  const room = W - 54;
  const { lines, size } = fitText(g, s.title, room, H * (s.sub ? 0.56 : 0.8), H * 0.5);
  const subSize = H * 0.27;
  const block = lines.length * size * 1.02 + (s.sub ? subSize * 1.05 : 0);
  let y = (H - block) / 2 + size * 0.54;
  for (const line of lines) {
    g.font = `900 ${size}px Nunito, system-ui, sans-serif`;
    g.fillText(line, W / 2, y);
    y += size * 1.02;
  }
  if (s.sub) {
    let k = subSize;
    do g.font = `800 ${k}px Nunito, system-ui, sans-serif`;
    while (g.measureText(s.sub).width > room && (k -= 2) > 16);
    g.fillText(s.sub, W / 2, y - size * 0.5 + subSize * 0.6);
  }
  return c;
}

function iconCanvas(icons: string[], w: number, h: number): HTMLCanvasElement {
  const [c, g] = makeCanvas(w, h);
  const step = c.width / icons.length;
  g.font = `${Math.min(step, c.height) * 0.76}px "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
  icons.forEach((e, i) => g.fillText(e, step * (i + 0.5), c.height * 0.55));
  return c;
}

/** Yazıyı en fazla iki satıra, sığan en büyük boyla böler */
function fitText(g: CanvasRenderingContext2D, text: string, width: number, height: number, max: number): { lines: string[]; size: number } {
  const words = text.split(' ');
  const options = [[text]];
  for (let i = 1; i < words.length; i++) options.push([words.slice(0, i).join(' '), words.slice(i).join(' ')]);
  let best = { lines: [text], size: 10 };
  for (const lines of options) {
    g.font = '900 100px Nunito, system-ui, sans-serif';
    const widest = Math.max(...lines.map((l) => g.measureText(l).width));
    const size = Math.min(max, (width / widest) * 100, height / (lines.length * 1.02));
    if (size > best.size * 1.02) best = { lines, size };
  }
  return best;
}
