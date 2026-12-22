import * as THREE from 'three';
import type { Rng } from './rng';

/** Karlı, neonlu gece şehri için ortak parçalar. Her fonksiyon dispose edilebilir nesne döndürür. */

export interface Disposable { dispose(): void }

/** Gece göğü: ufukta sıcak ışık, tepede lacivert, yıldızlar ve hilal. Tek doku, bütün sahneler paylaşır. */
let skyTex: THREE.CanvasTexture | null = null;
export function nightSky(): THREE.Texture {
  if (skyTex) return skyTex;
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 1024;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 1024);
  [[0, '#0a1238'], [0.3, '#152458'], [0.43, '#3a3a7c'], [0.5, '#8a5580'], [0.53, '#5b4a78'], [1, '#2a2a55']].forEach(([k, col]) => grad.addColorStop(k as number, col as string));
  g.fillStyle = grad;
  g.fillRect(0, 0, 2048, 1024);
  for (let i = 0; i < 700; i++) {
    const y = Math.random() ** 1.4 * 430;
    g.globalAlpha = (0.35 + Math.random() * 0.65) * (1 - y / 470);
    g.fillStyle = Math.random() < 0.2 ? '#ffe9b8' : '#fff';
    g.beginPath();
    g.arc(Math.random() * 2048, y, Math.random() < 0.08 ? 2.4 : 1.1, 0, 7);
    g.fill();
  }
  g.globalAlpha = 1;
  // Hilal (sahnenin -z yönüne, ağacın sağ üstüne düşer)
  g.fillStyle = '#fff3cf';
  g.beginPath();
  g.arc(655, 330, 24, 0, 7);
  g.fill();
  g.fillStyle = '#1b2a62';
  g.beginPath();
  g.arc(665, 324, 20, 0, 7);
  g.fill();
  skyTex = new THREE.CanvasTexture(c);
  skyTex.colorSpace = THREE.SRGBColorSpace;
  skyTex.mapping = THREE.EquirectangularReflectionMapping;
  return skyTex;
}

/** Yönlü ışığa gölge ekler. radius: gölge düşecek alanın yarıçapı */
export function withShadow(light: THREE.DirectionalLight, radius: number, size = 2048): THREE.DirectionalLight {
  light.castShadow = true;
  light.shadow.mapSize.set(size, size);
  const cam = light.shadow.camera;
  cam.left = cam.bottom = -radius;
  cam.right = cam.top = radius;
  cam.near = 1;
  cam.far = 260;
  light.shadow.bias = -0.0006;
  light.shadow.normalBias = 0.04;
  light.shadow.radius = 3;
  return light;
}

export function nightScene(shadowRadius = 34): THREE.Scene {
  const scene = new THREE.Scene();
  scene.background = nightSky();
  scene.fog = new THREE.Fog('#4a4377', 55, 230);
  const hemi = new THREE.HemisphereLight('#a9bcff', '#6a5a80', 1.5);
  const moon = withShadow(new THREE.DirectionalLight('#dbe6ff', 1.9), shadowRadius);
  moon.position.set(-34, 62, 30);
  const warm = new THREE.DirectionalLight('#ffb37a', 1.1);
  warm.position.set(40, 18, 30);
  scene.add(hemi, moon, warm);
  return scene;
}

let windowTex: THREE.Texture | null = null;
function windowTexture(): THREE.Texture {
  if (windowTex) return windowTex;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, 64, 128);
  const colors = ['#ffd27a', '#7ae8ff', '#ff8ad8', '#fff0c0'];
  for (let y = 6; y < 128; y += 14) {
    for (let x = 6; x < 64; x += 14) {
      if (Math.random() < 0.55) {
        g.fillStyle = colors[Math.floor(Math.random() * colors.length)]!;
        g.fillRect(x, y, 8, 8);
      }
    }
  }
  windowTex = new THREE.CanvasTexture(c);
  windowTex.colorSpace = THREE.SRGBColorSpace;
  windowTex.magFilter = THREE.NearestFilter;
  return windowTex;
}

export interface BuildingSpec { x: number; z: number; w: number; d: number; h: number; rot?: number }

const NEON = ['#ff3fa4', '#23d5ff', '#ffd84a', '#8a4dff', '#5dff8a'];

export function buildings(specs: BuildingSpec[], rng: Rng): THREE.Group & Disposable {
  const group = new THREE.Group() as THREE.Group & Disposable;
  const box = new THREE.BoxGeometry(1, 1, 1);
  box.translate(0, 0.5, 0);
  const bodyMat = new THREE.MeshLambertMaterial({ color: '#1a2050', emissive: '#ffffff', emissiveMap: windowTexture(), emissiveIntensity: 0.9 });
  const capMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const snowMat = new THREE.MeshLambertMaterial({ color: '#eef4ff' });
  const bodies = new THREE.InstancedMesh(box, bodyMat, specs.length);
  const caps = new THREE.InstancedMesh(box, capMat, specs.length);
  const snow = new THREE.InstancedMesh(box, snowMat, specs.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const col = new THREE.Color();
  specs.forEach((s, i) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.rot ?? 0);
    m.compose(new THREE.Vector3(s.x, 0, s.z), q, new THREE.Vector3(s.w, s.h, s.d));
    bodies.setMatrixAt(i, m);
    m.compose(new THREE.Vector3(s.x, s.h, s.z), q, new THREE.Vector3(s.w + 0.4, 0.5, s.d + 0.4));
    caps.setMatrixAt(i, m);
    caps.setColorAt(i, col.set(rng.pick(NEON)));
    m.compose(new THREE.Vector3(s.x, s.h + 0.5, s.z), q, new THREE.Vector3(s.w, 0.6, s.d));
    snow.setMatrixAt(i, m);
  });
  group.add(bodies, caps, snow);
  group.dispose = () => {
    box.dispose();
    bodyMat.dispose();
    capMat.dispose();
    snowMat.dispose();
    bodies.dispose();
    caps.dispose();
    snow.dispose();
  };
  return group;
}

export function trees(points: { x: number; z: number; s: number }[]): THREE.Group & Disposable {
  const group = new THREE.Group() as THREE.Group & Disposable;
  const cone = new THREE.ConeGeometry(1.6, 3.2, 7);
  cone.translate(0, 2.4, 0);
  const cap = new THREE.ConeGeometry(0.9, 1.4, 7);
  cap.translate(0, 3.7, 0);
  const trunk = new THREE.CylinderGeometry(0.25, 0.3, 1, 6);
  trunk.translate(0, 0.5, 0);
  const green = new THREE.MeshLambertMaterial({ color: '#1f6b4a', flatShading: true });
  const white = new THREE.MeshLambertMaterial({ color: '#f2f7ff', flatShading: true });
  const brown = new THREE.MeshLambertMaterial({ color: '#5a3820' });
  const a = new THREE.InstancedMesh(cone, green, points.length);
  const b = new THREE.InstancedMesh(cap, white, points.length);
  const c = new THREE.InstancedMesh(trunk, brown, points.length);
  const m = new THREE.Matrix4();
  points.forEach((p, i) => {
    m.makeScale(p.s, p.s, p.s).setPosition(p.x, 0, p.z);
    a.setMatrixAt(i, m);
    b.setMatrixAt(i, m);
    c.setMatrixAt(i, m);
  });
  group.add(a, b, c);
  group.dispose = () => {
    [cone, cap, trunk, green, white, brown].forEach((d) => d.dispose());
    [a, b, c].forEach((d) => d.dispose());
  };
  return group;
}

export function ground(size: number, color = '#dfe8ff'): THREE.Mesh & Disposable {
  const geo = new THREE.PlaneGeometry(size, size, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const m = new THREE.MeshLambertMaterial({ color });
  const mesh = new THREE.Mesh(geo, m) as THREE.Mesh & Disposable;
  mesh.receiveShadow = true;
  mesh.dispose = () => {
    geo.dispose();
    m.dispose();
  };
  return mesh;
}

let flakeTex: THREE.CanvasTexture | null = null;
/** Yumuşak yuvarlak kar tanesi */
export function flake(): THREE.Texture {
  if (flakeTex) return flakeTex;
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(16, 16, 2, 16, 16, 15);
  r.addColorStop(0, '#fff');
  r.addColorStop(0.5, '#ffffffd0');
  r.addColorStop(1, '#ffffff00');
  g.fillStyle = r;
  g.fillRect(0, 0, 32, 32);
  flakeTex = new THREE.CanvasTexture(c);
  return flakeTex;
}

/** Kamerayı izleyen yağan kar. */
export class Snowfall implements Disposable {
  readonly points: THREE.Points;
  private pos: Float32Array;
  private speed: Float32Array;
  constructor(private count = 1800, private radius = 60, private height = 40) {
    this.pos = new Float32Array(count * 3);
    this.speed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      this.pos[i * 3] = (Math.random() - 0.5) * radius * 2;
      this.pos[i * 3 + 1] = Math.random() * height;
      this.pos[i * 3 + 2] = (Math.random() - 0.5) * radius * 2;
      this.speed[i] = 2 + Math.random() * 3;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    const mat = new THREE.PointsMaterial({ color: '#ffffff', map: flake(), size: 0.45, transparent: true, opacity: 0.85, depthWrite: false });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
  }
  update(dt: number, center: THREE.Vector3) {
    const p = this.pos;
    const r = this.radius;
    for (let i = 0; i < this.count; i++) {
      const k = i * 3;
      p[k + 1] -= this.speed[i] * dt;
      p[k] += Math.sin((p[k + 1] + i) * 0.3) * dt * 0.6;
      if (p[k + 1] < 0) p[k + 1] = this.height;
      // kamerayı takip eden sarmal alan
      if (p[k] - center.x > r) p[k] -= 2 * r;
      if (p[k] - center.x < -r) p[k] += 2 * r;
      if (p[k + 2] - center.z > r) p[k + 2] -= 2 * r;
      if (p[k + 2] - center.z < -r) p[k + 2] += 2 * r;
    }
    (this.points.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }
  dispose() {
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose(); // doku (flake) paylaşılır, silinmez
  }
}

/** Sahnedeki tüm geometri/malzemeleri temizler (paylaşılanları hariç tutarak). */
export function disposeTree(root: THREE.Object3D, keep: Set<unknown> = new Set()) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry && !keep.has(m.geometry)) m.geometry.dispose();
    const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
    for (const mt of mats) {
      if (keep.has(mt)) continue;
      for (const v of Object.values(mt)) if (v instanceof THREE.Texture && !keep.has(v)) v.dispose();
      mt.dispose();
    }
  });
}
