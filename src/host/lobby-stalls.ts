/** Meydandaki yılbaşı pazarı: seçenekler tezgâh ya da tabeladır, yönetici önündeki halıda durunca ya da fareyle tıklanınca seçilir. */
import * as THREE from 'three';
import { Bursts } from '../shared/bursts';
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

/** Seçilince onay tiki bu kadar görünür, meydan sonra değişir */
const CONFIRM = 0.7;
/** Eski tezgâhın yere inmesi, yenisinin yerden çıkması (sn) */
const SINK = 0.4;
const RISE = 0.55;
/** Yerin altında tamamen kaybolduğu derinlik */
const DEEP = 7;

interface Place {
  stall: Stall;
  /** Görünüşü ve yeri: aynıysa yeniden kurulmaz */
  look: string;
  /** Tezgâh ya da tabela: yerden çıkar, yere iner */
  body: THREE.Group;
  /** Halı: yerinde açılır kapanır */
  mat: THREE.Group;
  sign: THREE.Mesh;
  fill: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  ring: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  /** Çıkış (ya da iniş) saati; eksi: sırasını bekliyor */
  t: number;
}

const DISC = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2);
const RING = new THREE.RingGeometry(0.9, 1, 48).rotateX(-Math.PI / 2);
const KEEP = new Set<unknown>([DISC, RING]);

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const easeOut = (k: number) => 1 - (1 - k) ** 3;
const spot = (s: Stall) => `${s.id}|${s.look}|${s.x.toFixed(2)}|${s.z.toFixed(2)}|${s.w.toFixed(2)}`;
const lookOf = (s: Stall) => [spot(s), s.title, s.sub, s.icons?.join(), s.color, s.on, s.ghost, s.disabled].join('|');

/** Meydandan gelen sesler */
export interface StallSounds {
  /** Halı dolarken, 0..1 */
  hold: (k: number) => void;
  chosen: () => void;
  /** Tezgâhlar değişiyor */
  move: () => void;
}

export class StallBoard {
  readonly group = new THREE.Group();
  private places: Place[] = [];
  /** Yere inen eski tezgâhlar */
  private leaving: Place[] = [];
  private bursts = new Bursts(0.7);
  private time = 0;
  private current: Place | null = null;
  /** Seçenekler değişince yöneticinin ayağının altına denk gelen halı, oradan çıkana kadar çalışmaz */
  private blocked: string | null = null;
  private bossId: string | null = null;
  private waiting = 0;
  private hovered: Place | null = null;
  /** Seçildi, onay tiki görünüyor; süre dolunca iş yapılır */
  private picked: { id: string; t: number } | null = null;
  /** Tezgâhların iniş çıkış hızı: fareyle seçilince iki kat, art arda tıklayan beklemesin */
  private pace = 1;
  private check = checkMark();
  private ray = new THREE.Raycaster();

  constructor(private sounds: StallSounds) {
    this.check.visible = false;
    this.group.add(this.check, this.bursts.points);
  }

  /** Lobi yeniden açılıyor: tezgâhlar baştan kurulsun */
  clear() {
    for (const p of [...this.places, ...this.leaving]) this.drop(p);
    this.places = [];
    this.leaving = [];
    this.picked = null;
  }

  /** Yerinde kalan tezgâh kıpırdamaz (yazısı değiştiyse yenilenir); gidenler yere iner, yeniler yerden çıkar */
  set(stalls: Stall[], under: { x: number; z: number } | null) {
    const old = new Map(this.places.map((p) => [spot(p.stall), p]));
    let fresh = 0;
    const kept = stalls.filter((s) => old.has(spot(s))).length;
    const wait = this.places.length > kept ? SINK + 0.1 : 0;
    this.places = stalls.map((s) => {
      const was = old.get(spot(s));
      old.delete(spot(s));
      if (was?.look === lookOf(s)) {
        was.stall = s;
        return was;
      }
      const p = this.build(s);
      if (was) {
        this.drop(was);
        p.t = was.t;
        p.sign.scale.setScalar(1.2);
      } else p.t = -wait - 0.07 * fresh++;
      this.pose(p, p.t / RISE);
      return p;
    });
    let i = 0;
    for (const p of old.values()) {
      // Seçilen en son iner: neyin seçildiği görünsün
      p.t = p.stall.id === this.blocked ? -0.12 : -0.03 * i++;
      this.leaving.push(p);
    }
    if (old.size || fresh) this.sounds.move();
    const at = under && this.at(under.x, under.z);
    this.blocked = at ? at.stall.id : null;
    this.current = null;
    this.time = 0;
    this.hovered = null;
    if (this.picked && !this.places.some((p) => p.stall.id === this.picked!.id && !p.stall.disabled)) this.picked = null;
  }

  private drop(p: Place) {
    for (const g of [p.body, p.mat]) {
      g.removeFromParent();
      disposeTree(g, KEEP);
    }
  }

  /** k: 0 yerin altında, 1 yerinde */
  private pose(p: Place, k: number) {
    const up = clamp01(k);
    p.body.visible = p.mat.visible = up > 0;
    p.body.position.y = -DEEP * (1 - easeOut(up));
    // Yerine otururken hafif esner
    p.body.scale.y = 1 + 0.12 * Math.sin(Math.PI * clamp01((up - 0.55) / 0.45));
    p.mat.scale.setScalar(Math.max(0.001, easeOut(up)));
  }

  private puff(p: Place, count: number) {
    for (const k of [-0.35, 0, 0.35]) this.bursts.emit(new THREE.Vector3(p.stall.x + k * p.stall.w, 0.3, p.stall.z - 1.4), SNOW, count, 6);
  }

  private build(s: Stall): Place {
    const flat = s.ghost || s.disabled;
    const color = s.disabled ? '#5a659c' : s.color;
    const body = new THREE.Group();
    const mat = new THREE.Group();
    body.position.set(s.x, 0, s.z);
    mat.position.set(s.x, 0, s.z);
    this.group.add(body, mat);
    const kit = new Kit();
    if (s.look === 'stall') stallModel(kit, s.w, color);
    else postModel(kit, s.w);
    body.add(kit.build());

    const y = s.look === 'stall' ? 4 : 3.4;
    const h = s.look === 'stall' ? 2.4 : 2;
    const sign = plane(signCanvas(s, s.w - 0.1, h), s.w - 0.1, h);
    sign.position.set(0, y, -1.5);
    sign.rotation.x = TILT;
    sign.renderOrder = 11; // isim etiketleri (10) levhanın yazısını kapatmasın
    body.add(sign);
    if (s.icons?.length) {
      const iw = Math.min(s.w - 1, s.icons.length * 1.6);
      const icons = plane(iconCanvas(s.icons, iw, 1.5), iw, 1.5);
      icons.position.set(0, 2.02, -2);
      icons.rotation.x = TILT;
      body.add(icons);
    }

    // Halı: koyu zemin, renkli halka; seçilirken içi ortadan dolar
    const disc = (geo: THREE.BufferGeometry, c: string, up: number, opacity: number) => {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity, depthWrite: false }));
      m.position.y = up;
      m.scale.setScalar(MAT_R);
      m.renderOrder = 1;
      mat.add(m);
      return m;
    };
    disc(DISC, flat ? DARK : new THREE.Color(color).multiplyScalar(0.55).getStyle(), 0.03, 0.85);
    const fill = disc(DISC, '#ffffff', 0.04, 0.8);
    const ring = disc(RING, color, 0.05, 1);
    fill.scale.setScalar(0.001);
    return { stall: s, look: lookOf(s), body, mat, sign, fill, ring, t: 0 };
  }

  private at(x: number, z: number): Place | null {
    return this.places.find((p) => Math.hypot(x - p.stall.x, z - p.stall.z) < MAT_R) ?? null;
  }

  /** Tezgâhın içine girilmez: arkaya geçen karakterin durması gereken z */
  block(x: number, z: number): number {
    for (const { stall: s } of this.places) if (s.look === 'stall' && Math.abs(x - s.x) < s.w / 2 + 0.6 && z < s.z - 0.9) return s.z - 0.9;
    return z;
  }

  /** Yöneticinin önünde durduğu ya da farenin gösterdiği seçenek */
  get focus(): Stall | null {
    return (this.current ?? this.hovered)?.stall ?? null;
  }

  /** Az önce seçilen (onay tiki görünürken) */
  get chosen(): Stall | null {
    return this.picked && (this.places.find((p) => p.stall.id === this.picked!.id)?.stall ?? null);
  }

  /** Kilitli halıda bekliyor: çıkıp yeniden girmesi gerek */
  get stuck(): boolean {
    return this.waiting > 1.2;
  }

  /** Halıda durarak: önce onay görünür, sonra iş yapılır */
  choose(id: string) {
    const p = this.places.find((q) => q.stall.id === id);
    if (!p || this.picked || p.stall.disabled || p.t < RISE) return;
    this.picked = { id, t: 0 };
    this.pace = 1;
    this.blocked = id; // seçim meydanı değiştirmezse bile art arda çalışmasın
    this.current = null;
    this.time = 0;
    this.bursts.emit(new THREE.Vector3(p.stall.x, 1, p.stall.z), p.stall.color, 40, 9);
    this.sounds.chosen();
  }

  /** Fareyle: beklemeden, onay göstermeden. Az önceki seçimin onayı sürüyorsa onun yerine geçer. */
  click(id: string) {
    const p = this.places.find((q) => q.stall.id === id);
    if (!p || p.stall.disabled || p.t <= 0) return;
    this.picked = null;
    this.pace = 2;
    this.check.visible = false;
    this.blocked = id;
    this.current = null;
    this.time = 0;
    this.bursts.emit(new THREE.Vector3(p.stall.x, 1, p.stall.z), p.stall.color, 40, 9);
    this.sounds.chosen();
    p.stall.pick();
  }

  /** boss: yöneticinin yeri. Halıda yeterince durunca seçilir. */
  update(dt: number, boss: { id: string; x: number; z: number; grounded: boolean } | null) {
    this.bursts.update(dt);
    this.move(dt * this.pace);
    const under = boss ? this.at(boss.x, boss.z) : null;
    // Yeni yönetici halının üstüne indiyse ya da orada dururken yetki aldıysa seçmiş sayılmaz: çıkıp girmesi gerek
    if ((boss?.id ?? null) !== this.bossId) {
      this.bossId = boss?.id ?? null;
      if (!this.picked) this.blocked = under?.stall.id ?? null;
    }
    if (!this.picked && (!under || under.stall.id !== this.blocked)) this.blocked = null;
    this.waiting = under && this.blocked && !this.picked && !under.stall.on ? this.waiting + dt : 0;
    const next = under && !this.blocked && !this.picked && under.t >= RISE ? under : null;
    if (next !== this.current) {
      this.current = next;
      this.time = 0;
    } else if (next && boss!.grounded && !next.stall.disabled) {
      const need = next.stall.hold ?? HOLD;
      const step = Math.floor((this.time / need) * 5);
      this.time += dt;
      const now = Math.floor((this.time / need) * 5);
      if (now !== step && now < 5) this.sounds.hold(now / 5);
    }
    for (const p of this.places) {
      const done = this.picked?.id === p.stall.id;
      const focus = p === this.current || p === this.hovered;
      const k = done ? 1 : p === this.current ? Math.min(1, this.time / (p.stall.hold ?? HOLD)) : 0;
      p.fill.scale.setScalar(Math.max(0.001, k * MAT_R));
      const size = done ? 1.16 : focus && !p.stall.disabled ? 1.06 + k * 0.06 : 1;
      p.sign.scale.setScalar(p.sign.scale.x + (size - p.sign.scale.x) * Math.min(1, dt * 12));
      // Seçilince halının halkası dışarı yayılır
      const wave = done ? clamp01(this.picked!.t / 0.5) : 0;
      p.ring.scale.setScalar(MAT_R * (1 + easeOut(wave) * 0.7));
      p.ring.material.opacity = 1 - wave;
    }
    this.confirm(dt);
    const c = this.current;
    if (c && this.time >= (c.stall.hold ?? HOLD)) this.choose(c.stall.id);
  }

  private move(dt: number) {
    for (const p of this.places) {
      if (p.t >= RISE) continue;
      const before = p.t;
      p.t = Math.min(RISE, p.t + dt);
      if (before <= 0 && p.t > 0) this.puff(p, 9);
      this.pose(p, p.t / RISE);
    }
    this.leaving = this.leaving.filter((p) => {
      const before = p.t;
      p.t += dt;
      if (before <= 0 && p.t > 0) this.puff(p, 5);
      // İniş ağır başlar, hızlanır
      const k = clamp01(p.t / SINK);
      p.body.position.y = -DEEP * k * k;
      p.mat.scale.setScalar(Math.max(0.001, 1 - k * k));
      if (k < 1) return true;
      this.drop(p);
      return false;
    });
  }

  /** Levhanın üstünde beliren yeşil tik; süresi dolunca seçim uygulanır */
  private confirm(dt: number) {
    const place = this.picked && this.places.find((p) => p.stall.id === this.picked!.id);
    this.check.visible = !!place;
    if (!this.picked || !place) return;
    this.picked.t += dt;
    const k = clamp01(this.picked.t / 0.28);
    this.check.position.set(place.stall.x, place.stall.look === 'stall' ? 7.6 : 6.2, place.stall.z - 1);
    // Biraz büyüyüp yerine oturur
    this.check.scale.setScalar(Math.max(0.001, easeOut(k) * (1 + 0.35 * Math.sin(Math.PI * k))));
    if (this.picked.t < CONFIRM) return;
    this.picked = null;
    this.check.visible = false;
    place.stall.pick();
  }

  /** ndc: farenin ekrandaki yeri (-1..1). Üstündeki seçeneği döndürür. */
  hover(ndc: THREE.Vector2 | null, camera: THREE.Camera): Stall | null {
    let hit: Place | null = null;
    if (ndc) {
      this.ray.setFromCamera(ndc, camera);
      // Tezgâhın her yeri tıklanır: levha, tente, tezgâh, halı
      let near = Infinity;
      for (const p of this.places) {
        if (p.t <= 0) continue;
        const d = this.ray.intersectObjects([p.body, p.mat], true)[0]?.distance ?? Infinity;
        if (d < near) [near, hit] = [d, p];
      }
    }
    this.hovered = hit?.stall.disabled ? null : hit;
    return this.hovered?.stall ?? null;
  }
}

/** Seçildi işareti: yeşil yuvarlakta beyaz tik */
function checkMark(): THREE.Mesh {
  const [c, g] = makeCanvas(3, 3);
  const r = c.width / 2;
  g.beginPath();
  g.arc(r, r, r - 8, 0, Math.PI * 2);
  g.fillStyle = '#2fc77f';
  g.fill();
  g.lineWidth = 14;
  g.strokeStyle = '#ffffff';
  g.stroke();
  g.lineWidth = 34;
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(r * 0.56, r * 1.04);
  g.lineTo(r * 0.88, r * 1.36);
  g.lineTo(r * 1.46, r * 0.7);
  g.stroke();
  const m = plane(c, 3, 3);
  m.rotation.x = TILT;
  m.renderOrder = 12;
  return m;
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
