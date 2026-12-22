/**
 * Parça seti: sahne dekoru basit şekillerden kurulur, her şekil türü TEK çizim çağrısı olur (InstancedMesh).
 * Yüzlerce kutuluk mahalle ~10 çizim: orta halli dizüstü rahat çizer.
 */
import * as THREE from 'three';

type Shape = 'box' | 'cyl' | 'cone' | 'ball' | 'dome' | 'roof' | 'ring';
/** mat: ışık alan yüzey · glow: kendinden ışıklı (lamba, pencere, neon) */
type Finish = 'mat' | 'glow';

/** Birim ölçülü şekiller: merkezde, en/boy/yükseklik 1 (roof ve dome tabanı y=0) */
function geometry(shape: Shape): THREE.BufferGeometry {
  switch (shape) {
    case 'box': return new THREE.BoxGeometry(1, 1, 1);
    case 'cyl': return new THREE.CylinderGeometry(0.5, 0.5, 1, 20);
    case 'cone': return new THREE.ConeGeometry(0.5, 1, 12);
    case 'ball': return new THREE.SphereGeometry(0.5, 16, 12);
    case 'dome': return new THREE.SphereGeometry(0.5, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    case 'ring': return new THREE.TorusGeometry(0.5, 0.06, 8, 28);
    case 'roof': {
      // Beşik çatı: üçgen kesitli prizma, mahya x ekseni boyunca
      const s = new THREE.Shape([new THREE.Vector2(-0.5, 0), new THREE.Vector2(0.5, 0), new THREE.Vector2(0, 1)]);
      const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false });
      g.translate(0, 0, -0.5);
      g.rotateY(Math.PI / 2);
      return g;
    }
  }
}

interface Part { m: THREE.Matrix4; c: THREE.Color }
export interface PartOptions { rx?: number; ry?: number; rz?: number }

export class Kit {
  private parts = new Map<string, Part[]>();
  private frame = new THREE.Matrix4();

  /** Bundan sonra eklenen parçaların yerel ekseni (ör. bir evin kapısı önü) */
  at(x = 0, y = 0, z = 0, ry = 0, s = 1): this {
    this.frame.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(s, s, s));
    return this;
  }

  add(shape: Shape, finish: Finish, color: string, x: number, y: number, z: number, sx: number, sy = sx, sz = sx, o: PartOptions = {}): this {
    const key = `${shape}|${finish}`;
    const list = this.parts.get(key) ?? [];
    if (!list.length) this.parts.set(key, list);
    const local = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0)), new THREE.Vector3(sx, sy, sz));
    list.push({ m: local.premultiply(this.frame), c: new THREE.Color(color) });
    return this;
  }

  mat(shape: Shape, color: string, x: number, y: number, z: number, sx: number, sy?: number, sz?: number, o?: PartOptions): this {
    return this.add(shape, 'mat', color, x, y, z, sx, sy, sz, o);
  }

  glow(shape: Shape, color: string, x: number, y: number, z: number, sx: number, sy?: number, sz?: number, o?: PartOptions): this {
    return this.add(shape, 'glow', color, x, y, z, sx, sy, sz, o);
  }

  /** Grubu kurar. disposeTree sahneyle birlikte temizler. */
  build(shadow = true): THREE.Group {
    const group = new THREE.Group();
    for (const [key, list] of this.parts) {
      const [shape, finish] = key.split('|') as [Shape, Finish];
      const material = finish === 'glow' ? new THREE.MeshBasicMaterial({ color: '#fff' }) : new THREE.MeshLambertMaterial({ color: '#fff', side: shape === 'roof' ? THREE.DoubleSide : THREE.FrontSide });
      const mesh = new THREE.InstancedMesh(geometry(shape), material, list.length);
      list.forEach((p, i) => {
        mesh.setMatrixAt(i, p.m);
        mesh.setColorAt(i, p.c);
      });
      mesh.castShadow = shadow && finish === 'mat';
      mesh.receiveShadow = shadow && finish === 'mat';
      group.add(mesh);
    }
    return group;
  }
}

/** Yazılı tabela dokusu. Font: gömülü Shrikhand. */
export function signTexture(text: string, bg: string, fg: string, w: number, h: number, border?: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = Math.max(32, Math.round((512 * h) / w));
  const g = c.getContext('2d')!;
  g.fillStyle = bg;
  g.fillRect(0, 0, c.width, c.height);
  if (border) {
    g.strokeStyle = border;
    g.lineWidth = 10;
    g.strokeRect(9, 9, c.width - 18, c.height - 18);
  }
  let size = Math.round(c.height * 0.62);
  const font = () => `${size}px Shrikhand, "Segoe UI Emoji", "Apple Color Emoji", system-ui, sans-serif`;
  g.font = font();
  const tw = g.measureText(text).width;
  if (tw > c.width - 50) size = Math.floor((size * (c.width - 50)) / tw);
  g.font = font();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = fg;
  g.fillText(text, c.width / 2, c.height / 2 + size * 0.06);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** +z'ye bakan tabela */
export function sign(text: string, bg: string, fg: string, w: number, h: number, x: number, y: number, z: number, ry = 0, border?: string): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: signTexture(text, bg, fg, w, h, border) }));
  m.position.set(x, y, z);
  m.rotation.y = ry;
  return m;
}

/** Yumuşak ışık halesi (lamba, ampul). Toplamalı karışır, gölgeye girmez. */
let haloTex: THREE.CanvasTexture | null = null;
export function halo(color: string, size: number, opacity = 0.55): THREE.Sprite {
  if (!haloTex) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, '#fff');
    r.addColorStop(0.35, '#ffffff66');
    r.addColorStop(1, '#ffffff00');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
    haloTex = new THREE.CanvasTexture(c);
  }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, color, blending: THREE.AdditiveBlending, transparent: true, opacity, depthWrite: false }));
  s.scale.setScalar(size);
  return s;
}
