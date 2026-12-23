/** Haritaların ortak parçaları: ışıklar, zemin dokusu yardımcıları ve şalter (ışıkların sönmesi). */
import * as THREE from 'three';
import { withShadow } from '../../../shared/world';
import type { Obstacle } from './sim';

export interface Place {
  /** Işıklar sönünce hediyenin çevresi */
  glow: THREE.PointLight;
  /** 1: ışıklar açık, 0: zifiri. Pencere, ampul, tabela gibi kendinden ışıklı parçalar da söner */
  power(k: number): void;
  tick?(dt: number): void;
}

export type PlaceBuilder = (s: THREE.Scene, obstacles: Obstacle[], variant: number) => Place;

export interface Lights { sky: string; hemi: [string, string, number]; lamp: [string, number] }

export function addLights(s: THREE.Scene, l: Lights): Pick<Place, 'glow'> {
  s.background = new THREE.Color(l.sky);
  const hemi = new THREE.HemisphereLight(...l.hemi);
  const lamp = withShadow(new THREE.DirectionalLight(...l.lamp), 24);
  lamp.position.set(-14, 40, 20);
  const glow = new THREE.PointLight('#ff2a1a', 0, 9, 1.2);
  glow.position.y = 5;
  s.add(hemi, lamp, glow);
  return { glow };
}

/** Dekor kurulduktan sonra, karakterler eklenmeden çağrılır: o anki ışıkları ve parlak malzemeleri şaltere bağlar */
export function powerSwitch(s: THREE.Scene): Place['power'] {
  const lights: { light: THREE.Light; full: number }[] = [];
  const bright: { mat: THREE.MeshBasicMaterial | THREE.SpriteMaterial | THREE.PointsMaterial; full: THREE.Color }[] = [];
  s.traverse((o) => {
    if (o instanceof THREE.HemisphereLight || o instanceof THREE.DirectionalLight) lights.push({ light: o, full: o.intensity });
    const mat = (o as THREE.Mesh).material;
    if (mat instanceof THREE.MeshBasicMaterial || mat instanceof THREE.SpriteMaterial || mat instanceof THREE.PointsMaterial) bright.push({ mat, full: mat.color.clone() });
  });
  const sky = s.background as THREE.Color;
  const skyFull = sky.clone();
  return (k) => {
    for (const l of lights) l.light.intensity = l.full * k;
    for (const b of bright) b.mat.color.copy(b.full).multiplyScalar(k);
    sky.copy(skyFull).multiplyScalar(k);
  };
}

export function plane(w: number, d: number, y: number, mat: THREE.MeshLambertMaterialParameters, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshLambertMaterial(mat));
  m.rotation.x = -Math.PI / 2;
  m.position.set(0, y, z);
  m.receiveShadow = true;
  return m;
}

export function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

export function texture(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
