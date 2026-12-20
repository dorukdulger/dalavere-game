/**
 * Drift kayma izleri (TV ve telefon ortak): arka tekerleklerin altına yere koyu şeritler.
 * Tek InstancedMesh, halka tampon: en eskisi yenisiyle değişir (havuzlu, çöp üretmez).
 */
import * as THREE from 'three';

const N = 360;
const GEO = new THREE.PlaneGeometry(0.42, 1.05).rotateX(-Math.PI / 2);
/** Arka tekerleklerin arabaya göre yeri (TV/telefon modeliyle aynı) */
const REAR_Z = -1.55;
const REAR_X = 1.1;

export class SkidMarks {
  readonly mesh: THREE.InstancedMesh;
  /** Telefon yavaşsa (FPS düşük) iz bırakma */
  enabled = true;
  private next = 0;
  private last = new Map<string, { x: number; z: number }>();
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3(1, 1, 1);
  private up = new THREE.Vector3(0, 1, 0);

  constructor(color = '#15131c', opacity = 0.42) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    this.mesh = new THREE.InstancedMesh(GEO, mat, N);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < N; i++) this.mesh.setMatrixAt(i, zero);
  }

  /** Driftteki araba için çağrılır; key arabanın kimliği. Araba yeterince ilerlediyse iki iz bırakır. */
  mark(key: string, x: number, z: number, heading: number) {
    if (!this.enabled) return;
    const prev = this.last.get(key);
    if (prev && Math.hypot(x - prev.x, z - prev.z) < 0.9) return;
    this.last.set(key, { x, z });
    const fx = Math.sin(heading);
    const fz = Math.cos(heading);
    this.q.setFromAxisAngle(this.up, heading);
    for (const side of [-1, 1]) {
      // sol vektör (+x yerel): (cos h, -sin h)
      this.p.set(x + fx * REAR_Z + fz * REAR_X * side, 0.035, z + fz * REAR_Z - fx * REAR_X * side);
      this.m4.compose(this.p, this.q, this.s);
      this.mesh.setMatrixAt(this.next, this.m4);
      this.next = (this.next + 1) % N;
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  /** Drift bitti: bir sonraki iz baştan başlasın */
  lift(key: string) {
    this.last.delete(key);
  }

  dispose() {
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}

export const SKID_GEO = GEO;
