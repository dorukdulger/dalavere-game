import * as THREE from 'three';

/** Meydandaki basılan kare. Yönetici üstünde durunca ya da fareyle tıklayınca `pick` çalışır. */
export interface Tile {
  id: string;
  title: string;
  /** Başlığın altında ikinci satır */
  sub?: string;
  icon?: string;
  color: string;
  row: number;
  /** Sıradaki yeri ve genişliği (sıra TILE_COLS sütundur) */
  col: number;
  span: number;
  /** Seçili ayar: beyaz çerçeve */
  on?: boolean;
  /** Boş çerçeve: ikinci derecede işler (geri, vazgeç) */
  ghost?: boolean;
  disabled?: boolean;
  /** Üstünde durma süresi (sn) */
  hold?: number;
  pick: () => void;
}

export const TILE_COLS = 12;
/** Bir sıranın toplam genişliği: iki panelin arasına sığar */
const ROW_W = 25.4;
const TILE_D = 3.95;
const GAP = 0.4;
const Z0 = -6.4;
const HEIGHT = 0.42;
const PRESSED = 0.14;
const HOLD = 1.5;
const INK = '#17133a';
/** Yerdeki yazı kameradan basık görünür; tuvalde bu oranla çizilip karede düzelir */
const SQUASH = 0.66;
const PX = 92;

interface Pad {
  tile: Tile;
  x: number;
  z: number;
  w: number;
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material[]>;
  canvas: HTMLCanvasElement;
  tex: THREE.CanvasTexture;
  y: number;
  /** Çizilmiş doluluk: yalnız değişince yeniden çizilir */
  drawn: string;
}

function roundRect(w: number, d: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = w / 2;
  const y = d / 2;
  s.moveTo(-x + r, -y).lineTo(x - r, -y).quadraticCurveTo(x, -y, x, -y + r).lineTo(x, y - r).quadraticCurveTo(x, y, x - r, y)
    .lineTo(-x + r, y).quadraticCurveTo(-x, y, -x, y - r).lineTo(-x, -y + r).quadraticCurveTo(-x, -y, -x + r, -y);
  return s;
}

export class TileBoard {
  readonly group = new THREE.Group();
  private pads: Pad[] = [];
  private time = 0;
  private current: Pad | null = null;
  /** Kareler değişince yöneticinin ayağının altına denk gelen kare, oradan çıkana kadar çalışmaz */
  private blocked: string | null = null;
  private hovered: Pad | null = null;
  private ray = new THREE.Raycaster();

  set(tiles: Tile[], under: { x: number; z: number } | null) {
    this.clear();
    for (const tile of tiles) this.pads.push(this.build(tile));
    const at = under && this.at(under.x, under.z);
    this.blocked = at ? at.tile.id : null;
    this.current = null;
    this.time = 0;
    this.hovered = null;
  }

  clear() {
    for (const p of this.pads) {
      p.mesh.removeFromParent();
      p.mesh.geometry.dispose();
      p.mesh.material.forEach((m) => m.dispose());
      p.tex.dispose();
    }
    this.pads = [];
  }

  private build(tile: Tile): Pad {
    const unit = (ROW_W + GAP) / TILE_COLS;
    const w = tile.span * unit - GAP;
    const x = (tile.col + tile.span / 2 - TILE_COLS / 2) * unit;
    const z = Z0 + tile.row * (TILE_D + GAP);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * PX);
    canvas.height = Math.round(TILE_D * PX * SQUASH);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 16;
    const geo = new THREE.ExtrudeGeometry(roundRect(w, TILE_D, 0.75), { depth: HEIGHT, bevelEnabled: false, curveSegments: 8 });
    // Üst yüzün dokusu kareye tam otursun
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / w + 0.5, pos.getY(i) / TILE_D + 0.5);
    geo.rotateX(-Math.PI / 2);
    const side = new THREE.Color(tile.disabled || tile.ghost ? '#2a3266' : tile.color).multiplyScalar(0.62);
    // Kendi ışığı var (gece de okunsun) ama karakterin gölgesi de üstüne düşsün
    const top = new THREE.MeshLambertMaterial({ map: tex, color: '#6a6a6a', emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.72 });
    const mesh = new THREE.Mesh(geo, [top, new THREE.MeshLambertMaterial({ color: side, emissive: side, emissiveIntensity: 0.5 })]);
    mesh.receiveShadow = true;
    mesh.position.set(x, 0, z);
    this.group.add(mesh);
    const pad: Pad = { tile, x, z, w, mesh, canvas, tex, y: 0, drawn: '' };
    this.draw(pad, 0);
    return pad;
  }

  private draw(p: Pad, fill: number) {
    const { tile: t, canvas: c } = p;
    const key = `${Math.round(fill * 60)}|${this.hovered === p}`;
    if (key === p.drawn) return;
    p.drawn = key;
    const g = c.getContext('2d')!;
    const W = c.width;
    const H = c.height;
    const flat = t.ghost || t.disabled;
    g.fillStyle = flat ? '#1c2455' : t.color;
    g.fillRect(0, 0, W, H);
    if (fill > 0) {
      g.fillStyle = flat ? '#4b5aa8' : '#ffffffb0';
      g.fillRect(0, 0, W * fill, H);
    }
    if (t.on || this.hovered === p || t.ghost) {
      const lw = t.on || this.hovered === p ? 20 : 9;
      g.strokeStyle = t.on || this.hovered === p ? '#ffffff' : t.color;
      g.lineWidth = lw;
      g.beginPath();
      g.roundRect(lw / 2, lw / 2, W - lw, H - lw, [0.75 * PX * 0.92]);
      g.stroke();
    }
    g.fillStyle = flat ? (t.disabled ? '#8b95cc' : '#ffffff') : INK;
    g.textBaseline = 'middle';
    // Simge solda, başlık yanında en çok iki satır
    const pad = 46;
    let left = pad;
    if (t.icon) {
      g.font = `${H * 0.42}px "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
      g.textAlign = 'left';
      g.fillText(t.icon, left - 6, H * 0.53);
      left += H * 0.42 * 1.32;
    }
    const room = W - left - pad * 0.7;
    const center = !t.icon;
    g.textAlign = center ? 'center' : 'left';
    const tx = center ? W / 2 : left;
    const { lines, size } = fitText(g, t.title, room, H * (t.sub ? 0.56 : 0.74), 112);
    const subSize = Math.min(58, H * 0.21);
    const block = lines.length * size * 1.02 + (t.sub ? subSize * 1.25 : 0);
    let y = (H - block) / 2 + size * 0.54;
    for (const line of lines) {
      g.font = `900 ${size}px Nunito, system-ui, sans-serif`;
      g.fillText(line, tx, y);
      y += size * 1.02;
    }
    if (t.sub) {
      let s = subSize;
      do g.font = `800 ${s}px Nunito, system-ui, sans-serif`;
      while (g.measureText(t.sub).width > room && (s -= 2) > 20);
      g.fillText(t.sub, tx, y - size * 0.5 + subSize * 0.62);
    }
    p.tex.needsUpdate = true;
  }

  private at(x: number, z: number): Pad | null {
    return this.pads.find((p) => Math.abs(x - p.x) < p.w / 2 && Math.abs(z - p.z) < TILE_D / 2) ?? null;
  }

  /** Karakterin basacağı yükseklik (kare ya da meydan) */
  floor(x: number, z: number): number {
    return this.at(x, z)?.y ?? 0;
  }

  /** Yöneticinin üstünde durduğu ya da farenin gösterdiği kare */
  get focus(): Tile | null {
    return (this.current ?? this.hovered)?.tile ?? null;
  }

  /** boss: yöneticinin yeri (yerdeyken). Üstünde yeterince durulan kare seçilir. */
  update(dt: number, boss: { x: number; z: number; grounded: boolean } | null) {
    const under = boss ? this.at(boss.x, boss.z) : null;
    if (!under || under.tile.id !== this.blocked) this.blocked = null;
    const next = under && !this.blocked ? under : null;
    if (next !== this.current) {
      this.current = next;
      this.time = 0;
    } else if (next && boss!.grounded && !next.tile.disabled) this.time += dt;
    for (const p of this.pads) {
      const press = p === under;
      p.y += ((press ? PRESSED : HEIGHT) + (p === this.hovered && !press ? 0.12 : 0) - p.y) * Math.min(1, dt * 14);
      p.mesh.position.y = p.y - HEIGHT;
      this.draw(p, p === this.current ? Math.min(1, this.time / (p.tile.hold ?? HOLD)) : 0);
    }
    const c = this.current;
    if (c && this.time >= (c.tile.hold ?? HOLD)) {
      this.time = 0;
      this.blocked = c.tile.id; // seçim kareleri değiştirmezse bile art arda çalışmasın
      this.current = null;
      c.tile.pick();
    }
  }

  /** ndc: farenin ekrandaki yeri (-1..1). Üstündeki kareyi döndürür. */
  hover(ndc: THREE.Vector2 | null, camera: THREE.Camera): Tile | null {
    let hit: Pad | null = null;
    if (ndc) {
      this.ray.setFromCamera(ndc, camera);
      const o = this.ray.intersectObjects(this.pads.map((p) => p.mesh), false)[0]?.object;
      hit = this.pads.find((p) => p.mesh === o) ?? null;
    }
    this.hovered = hit?.tile.disabled ? null : hit;
    return this.hovered?.tile ?? null;
  }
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
