import * as THREE from 'three';
import { withShadow } from '../shared/world';

const X = new THREE.Vector3();
const Y = new THREE.Vector3();
const Z = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const box = new THREE.Box3();

/** Parlak ya da saydam malzemeler gölge almaz, yere yapışık yüzeyler gölge düşürmez */
function lit(o: THREE.Mesh): boolean {
  const m = o.material as THREE.Material;
  return !Array.isArray(o.material) && !m.transparent && !(m instanceof THREE.MeshBasicMaterial);
}

export function markShadows(root: THREE.Object3D) {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !lit(o)) return;
    o.receiveShadow = true;
    o.geometry.computeBoundingBox();
    box.copy(o.geometry.boundingBox!);
    const flat = !(o instanceof THREE.InstancedMesh) && box.max.y - box.min.y < 0.3;
    o.castShadow = !flat;
  });
}

/**
 * Büyük haritada güneş gölgesi: gölge alanı kameranın baktığı yeri izler.
 * Hedef, gölge dokusunun pikseline yuvarlanır; yoksa kamera yürürken gölge kenarları titrer.
 */
export class SunShadow {
  private light: THREE.DirectionalLight | undefined;
  private dir = new THREE.Vector3();
  private texel: number;

  constructor(scene: THREE.Scene, private radius: number, size = 2048) {
    this.texel = (radius * 2) / size;
    // Sahnenin en güçlü yönlü ışığı güneştir
    scene.traverse((o) => {
      if (o instanceof THREE.DirectionalLight && (!this.light || o.intensity > this.light.intensity)) this.light = o;
    });
    if (!this.light) return;
    this.dir.copy(this.light.position).normalize();
    withShadow(this.light, radius, size);
    this.light.shadow.normalBias = 0.12;
    scene.add(this.light.target);
  }

  follow(p: THREE.Vector3) {
    if (!this.light) return;
    Z.copy(this.dir);
    X.crossVectors(UP, Z).normalize();
    Y.crossVectors(Z, X);
    const x = Math.round(p.dot(X) / this.texel) * this.texel;
    const y = Math.round(p.dot(Y) / this.texel) * this.texel;
    this.light.target.position.set(0, 0, 0).addScaledVector(X, x).addScaledVector(Y, y).addScaledVector(Z, p.dot(Z));
    this.light.position.copy(this.light.target.position).addScaledVector(Z, this.radius * 1.8);
  }
}
