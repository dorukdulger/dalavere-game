import * as THREE from 'three';
import type { Rng } from '../../rng';

export const STEP = 2;

export interface Track {
  n: number;
  px: Float32Array;
  pz: Float32Array;
  tx: Float32Array;
  tz: Float32Array;
  length: number;
  /** i. noktanın yol üzerindeki mesafesi = i * STEP */
  locate(x: number, z: number, hint: number): { i: number; s: number; lateral: number };
  index(s: number): number;
}

/**
 * Hazır parçalardan (düz, viraj, S) rastgele tohumla pist kurar.
 * Yön hep ileri yarım düzlemde kalır, böylece pist kendini kesmez.
 */
export function buildTrack(rng: Rng, length: number): Track {
  const xs: number[] = [0];
  const zs: number[] = [0];
  let h = 0;
  let x = 0;
  let z = 0;
  const LIMIT = 1.3;
  const segment = (len: number, turn: number) => {
    const steps = Math.max(1, Math.round(len / STEP));
    for (let k = 0; k < steps; k++) {
      h = Math.max(-LIMIT, Math.min(LIMIT, h + turn / steps));
      x += Math.sin(h) * STEP;
      z += Math.cos(h) * STEP;
      xs.push(x);
      zs.push(z);
    }
  };
  const sign = () => (h > 0.5 ? -1 : h < -0.5 ? 1 : rng.next() < 0.5 ? -1 : 1);
  segment(90, 0); // başlangıç düzlüğü
  while (xs.length * STEP < length) {
    const r = rng.next();
    if (r < 0.25) segment(rng.range(40, 110), 0);
    else if (r < 0.75) segment(rng.range(60, 120), rng.range(0.6, 1.4) * sign());
    else {
      const a = rng.range(0.5, 0.9) * sign();
      segment(55, a);
      segment(55, -a);
    }
  }
  segment(130, -h * 0.8); // bitiş sonrası düzleşme

  const n = xs.length;
  const px = Float32Array.from(xs);
  const pz = Float32Array.from(zs);
  const tx = new Float32Array(n);
  const tz = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1);
    const b = Math.min(n - 1, i + 1);
    const dx = px[b]! - px[a]!;
    const dz = pz[b]! - pz[a]!;
    const l = Math.hypot(dx, dz) || 1;
    tx[i] = dx / l;
    tz[i] = dz / l;
  }
  const index = (s: number) => Math.max(0, Math.min(n - 1, Math.round(s / STEP)));
  return {
    n, px, pz, tx, tz,
    length: (n - 1) * STEP,
    index,
    locate(x0, z0, hint) {
      let best = hint;
      let bestD = Infinity;
      const from = Math.max(0, hint - 25);
      const to = Math.min(n - 1, hint + 60);
      for (let i = from; i <= to; i++) {
        const dx = x0 - px[i]!;
        const dz = z0 - pz[i]!;
        const d = dx * dx + dz * dz;
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
      const dx = x0 - px[best]!;
      const dz = z0 - pz[best]!;
      // sağ normal: (-tz, tx)
      const lateral = dx * -tz[best]! + dz * tx[best]!;
      const along = dx * tx[best]! + dz * tz[best]!;
      return { i: best, s: best * STEP + along, lateral };
    },
  };
}

/** Pist boyunca, merkezden a..b yanal aralığında şerit geometrisi. keep(i) false ise o parça atlanır. */
export function ribbon(t: Track, a: number, b: number, y: number, from = 0, to = t.n - 1, keep?: (i: number) => boolean): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let v = 0;
  for (let i = from; i <= to; i++) {
    const nx = -t.tz[i]!;
    const nz = t.tx[i]!;
    pos.push(t.px[i]! + nx * a, y, t.pz[i]! + nz * a, t.px[i]! + nx * b, y, t.pz[i]! + nz * b);
    uv.push(0, i * STEP * 0.05, 1, i * STEP * 0.05);
    if (i > from && (!keep || keep(i))) {
      const k = v - 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); // yukarı bakan yüzler
    }
    v += 2;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
