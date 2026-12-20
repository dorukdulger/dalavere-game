import * as THREE from 'three';
import type { Rng } from '../rng';

export const STEP = 2;

/** Kapalı devre pist: n nokta, son noktadan ilk noktaya da yol devam eder. 0. nokta başlangıç/bitiş çizgisi. */
export interface Track {
  n: number;
  px: Float32Array;
  pz: Float32Array;
  tx: Float32Array;
  tz: Float32Array;
  /** Bir tur = n * STEP */
  length: number;
  /** Noktadaki yol yarı genişliği (Faz C: genişleyip daralır). Yoksa sabit (CAR_TUNING.roadHalfWidth). */
  hw?: Float32Array;
  /** s: tur içindeki mesafe (0 çizgide; dikişte -STEP/2..length+STEP/2 arası olabilir) */
  locate(x: number, z: number, hint: number): { i: number; s: number; lateral: number };
  /** Mesafe → en yakın nokta, tur içinde sarar */
  index(s: number): number;
}

export interface LoopOptions {
  /** En dar virajın yarıçapı: yol + kar şeridi iç kenarda katlanmasın */
  minRadius: number;
  /** Pistin uzak iki parçası arası en az mesafe: karşılıklı duvarlar çakışmasın */
  minGap: number;
  /** Tema (Faz C): harmonik genlik çarpanı (1 = ilk pist; büyük = daha dolambaçlı) */
  wiggle?: number;
  /** Tema: basıklık aralığı (ilk pist 1,1–1,4; büyük = uzun ince pist) */
  aspect?: [number, number];
}

const ATTEMPTS = 30;
/** 2., 3., 4., 5. harmoniklerin en büyük genliği: büyük = daha dolambaçlı, ama daha çok red */
const HARMONICS = [0.24, 0.15, 0.08, 0.05];
const SAMPLES = 720;

/**
 * Kutupsal şekil: r(θ) = 1 + Σ aₕ·cos(hθ + φₕ) (rastgele genlik/faz), biraz basık ve döndürülmüş.
 * Düşük frekanslı olduğu için köşe yapmaz; STEP aralıkla yeniden örneklenir. Fazla dar virajlı
 * ya da kendine fazla yaklaşan pist reddedilip yeniden denenir; hepsi tutmazsa düz elips.
 * Aynı tohum → aynı pist (telefon da aynı pisti kendi kurar).
 */
export function buildLoopTrack(rng: Rng, length: number, opt: LoopOptions): Track {
  const n = Math.max(16, Math.round(length / STEP));
  for (let attempt = 0; attempt < ATTEMPTS - 1; attempt++) {
    const pts = resample(shape(rng, opt.wiggle ?? 1, opt.aspect), n);
    if (valid(pts, n, opt)) return makeTrack(pts, n);
  }
  return makeTrack(resample(shape(rng, 0, opt.aspect), n), n);
}

/** wiggle 0: düzgün elips (hep geçerli yedek). Çıktı: yoğun kapalı çizgi x,z,... */
function shape(rng: Rng, wiggle: number, aspectRange: [number, number] = [1.1, 1.4]): number[] {
  const terms = HARMONICS.map((max, k) => ({ h: k + 2, a: rng.range(0, max) * wiggle, p: rng.range(0, Math.PI * 2) }));
  const aspect = aspectRange[0] + rng.range(0, aspectRange[1] - aspectRange[0]);
  const rot = rng.range(0, Math.PI * 2);
  const out: number[] = [];
  for (let i = 0; i < SAMPLES; i++) {
    const th = (i / SAMPLES) * Math.PI * 2;
    let r = 1;
    for (const t of terms) r += t.a * Math.cos(t.h * th + t.p);
    const x = Math.cos(th) * r * aspect;
    const z = (Math.sin(th) * r) / aspect;
    out.push(x * Math.cos(rot) - z * Math.sin(rot), x * Math.sin(rot) + z * Math.cos(rot));
  }
  return out;
}

/** Yoğun kapalı çizgiyi tam n eşit parçaya böler (toplam = n * STEP olacak şekilde ölçekler) */
function resample(dense: number[], n: number): Float32Array {
  const m = dense.length / 2;
  const cum = new Float64Array(m + 1);
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    cum[i + 1] = cum[i]! + Math.hypot(dense[j * 2]! - dense[i * 2]!, dense[j * 2 + 1]! - dense[i * 2 + 1]!);
  }
  const total = cum[m]!;
  const scale = (n * STEP) / total;
  const out = new Float32Array(n * 2);
  let seg = 0;
  for (let k = 0; k < n; k++) {
    const want = (k / n) * total;
    while (cum[seg + 1]! < want) seg++;
    const f = (want - cum[seg]!) / Math.max(1e-9, cum[seg + 1]! - cum[seg]!);
    const j = (seg + 1) % m;
    out[k * 2] = (dense[seg * 2]! + (dense[j * 2]! - dense[seg * 2]!) * f) * scale;
    out[k * 2 + 1] = (dense[seg * 2 + 1]! + (dense[j * 2 + 1]! - dense[seg * 2 + 1]!) * f) * scale;
  }
  return out;
}

function headings(pts: Float32Array, n: number): Float64Array {
  const h = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = (i - 1 + n) % n;
    const b = (i + 1) % n;
    h[i] = Math.atan2(pts[b * 2]! - pts[a * 2]!, pts[b * 2 + 1]! - pts[a * 2 + 1]!);
  }
  return h;
}

const angDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

function valid(pts: Float32Array, n: number, opt: LoopOptions): boolean {
  const h = headings(pts, n);
  const w = 3;
  for (let i = 0; i < n; i++) {
    const turn = Math.abs(angDiff(h[(i + w) % n]!, h[(i - w + n) % n]!));
    if (turn > 1e-6 && (2 * w * STEP) / turn < opt.minRadius) return false;
  }
  const far = Math.ceil((Math.PI * opt.minRadius) / STEP);
  const gap2 = opt.minGap * opt.minGap;
  for (let i = 0; i < n; i++) {
    for (let j = i + far; j < n; j++) {
      if (n - (j - i) < far) break;
      const dx = pts[i * 2]! - pts[j * 2]!;
      const dz = pts[i * 2 + 1]! - pts[j * 2 + 1]!;
      if (dx * dx + dz * dz < gap2) return false;
    }
  }
  return true;
}

function makeTrack(raw: Float32Array, n: number): Track {
  // Başlangıç çizgisi en düz yere: dizilen arabalar virajda başlamasın
  const h = headings(raw, n);
  let start = 0;
  let best = Infinity;
  for (let i = 0; i < n; i++) {
    let bend = 0;
    for (let k = -20; k <= 20; k++) bend += Math.abs(angDiff(h[(i + k + 1 + n) % n]!, h[(i + k + n) % n]!));
    if (bend < best) {
      best = bend;
      start = i;
    }
  }
  const px = new Float32Array(n);
  const pz = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const j = (i + start) % n;
    px[i] = raw[j * 2]!;
    pz[i] = raw[j * 2 + 1]!;
  }
  const tx = new Float32Array(n);
  const tz = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = (i - 1 + n) % n;
    const b = (i + 1) % n;
    const dx = px[b]! - px[a]!;
    const dz = pz[b]! - pz[a]!;
    const l = Math.hypot(dx, dz) || 1;
    tx[i] = dx / l;
    tz[i] = dz / l;
  }
  const wrap = (i: number) => ((i % n) + n) % n;
  return {
    n, px, pz, tx, tz,
    length: n * STEP,
    index: (s) => wrap(Math.round(s / STEP)),
    locate(x0, z0, hint) {
      let bestI = wrap(hint);
      let bestD = Infinity;
      for (let k = -25; k <= 60; k++) {
        const i = wrap(hint + k);
        const dx = x0 - px[i]!;
        const dz = z0 - pz[i]!;
        const d = dx * dx + dz * dz;
        if (d < bestD) {
          bestD = d;
          bestI = i;
        }
      }
      const dx = x0 - px[bestI]!;
      const dz = z0 - pz[bestI]!;
      // sağ normal: (-tz, tx)
      const lateral = dx * -tz[bestI]! + dz * tx[bestI]!;
      const along = dx * tx[bestI]! + dz * tz[bestI]!;
      return { i: bestI, s: bestI * STEP + along, lateral };
    },
  };
}

export interface WidthOptions {
  base: number;
  min: number;
  max: number;
  /** Yol kenarından duvara kadar (viraj içinde duvar katlanmasın diye genişlik sınırı) */
  verge: number;
  /** Başlangıç çizgisinin iki yanında bu kadar mesafe (m) sabit base genişlik: arabalar dizilir */
  startFlat: number;
}

/**
 * Faz C: yolun yarı genişliği pist boyunca yavaşça genişleyip daralır (iki düşük frekanslı dalga).
 * Dar virajda iç duvar katlanmasın diye virajın yarıçapıyla sınırlanır; çizgi çevresi sabit kalır.
 */
export function roadWidths(t: Track, rng: Rng, o: WidthOptions): Float32Array {
  const n = t.n;
  const waves = [
    { k: 2 + Math.floor(rng.next() * 2), a: rng.range(1.6, 2.6), p: rng.range(0, Math.PI * 2) },
    { k: 5 + Math.floor(rng.next() * 3), a: rng.range(0.6, 1.3), p: rng.range(0, Math.PI * 2) },
  ];
  const h = new Float64Array(n);
  for (let i = 0; i < n; i++) h[i] = Math.atan2(t.tx[i]!, t.tz[i]!);
  const raw = new Float32Array(n);
  const w = 3;
  for (let i = 0; i < n; i++) {
    const th = (i / n) * Math.PI * 2;
    let v = o.base;
    for (const wv of waves) v += wv.a * Math.sin(wv.k * th + wv.p);
    const turn = Math.abs(angDiff(h[(i + w) % n]!, h[(i - w + n) % n]!));
    const radius = turn > 1e-6 ? (2 * w * STEP) / turn : Infinity;
    v = Math.min(v, radius - o.verge - 2);
    // başlangıç çizgisi çevresi sabit
    const d = Math.min(i, n - i) * STEP;
    const f = Math.min(1, Math.max(0, (d - o.startFlat) / 40));
    v = o.base + (v - o.base) * f;
    raw[i] = Math.max(o.min, Math.min(o.max, v));
  }
  // yumuşat: viraj sınırının ani adımları kaybolsun
  const out = new Float32Array(n);
  const R = 8;
  for (let i = 0; i < n; i++) {
    let m = Infinity;
    let sum = 0;
    for (let k = -R; k <= R; k++) {
      const v = raw[(i + k + n) % n]!;
      sum += v;
      m = Math.min(m, v);
    }
    out[i] = Math.min(sum / (2 * R + 1), m + 0.6);
  }
  return out;
}

/** Yanal sınır: sabit sayı ya da noktaya göre (değişken genişlikli yol) */
type Lat = number | ((i: number) => number);
const latAt = (v: Lat, i: number) => (typeof v === 'number' ? v : v(i));

/** Pistin tamamı boyunca, merkezden a..b yanal aralığında kapalı şerit. keep(i) false ise o parça atlanır. */
export function ribbon(t: Track, a0: Lat, b0: Lat, y: number, keep?: (i: number) => boolean): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let k = 0; k <= t.n; k++) {
    const i = k % t.n;
    const nx = -t.tz[i]!;
    const nz = t.tx[i]!;
    const a = latAt(a0, i);
    const b = latAt(b0, i);
    pos.push(t.px[i]! + nx * a, y, t.pz[i]! + nz * a, t.px[i]! + nx * b, y, t.pz[i]! + nz * b);
    uv.push(0, k * STEP * 0.05, 1, k * STEP * 0.05);
    if (k > 0 && (!keep || keep(i))) {
      const v = (k - 1) * 2;
      idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); // yukarı bakan yüzler
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Bir noktanın piste (merkez çizgisine) en kısa uzaklığı; dekor pistin üstüne düşmesin diye */
export function distanceToTrack(t: Track, x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i < t.n; i++) {
    const dx = x - t.px[i]!;
    const dz = z - t.pz[i]!;
    best = Math.min(best, dx * dx + dz * dz);
  }
  return Math.sqrt(best);
}
