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
  /** Devrenin rastgele nokta sayısı aralığı (çok = daha çok dönemeç) */
  points?: [number, number];
  /** En az bu kadar dönemeç (40 m'de ≥ 45°) */
  minBends?: number;
  /** Şekil: 'hull' dışbükey kabuk + girinti, 'star' içe-dışa zikzak yıldız */
  style?: 'hull' | 'star';
  /** Yıldız: girintilerin derinliği (yarıçapın kesri) aralığı */
  depth?: [number, number];
  /** Yıldız: girintinin derin U dönüşü olma olasılığı */
  deepChance?: number;
  /** En az toplam dönüş (derece; düz halka 360) */
  minTurning?: number;
}

function draft(rng: Rng, opt: LoopOptions): number[] {
  if (opt.style === 'star') return star(rng, opt.wiggle ?? 1, opt.aspect ?? [1.1, 1.4], opt.points ?? [12, 16], opt.depth ?? [0.3, 0.5], opt.deepChance ?? 0);
  return circuit(rng, opt.wiggle ?? 1, opt.aspect, opt.points);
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
  // Önce Mario Kart tarzı devre (keskin viraj, U dönüşü, sağ-sol S); tutmazsa eski yumuşak halka
  for (let attempt = 0; attempt < CIRCUIT_ATTEMPTS; attempt++) {
    const pts = relaxed(draft(rng, opt), n, opt.minRadius);
    if (valid(pts, n, opt) && lively(pts, n, opt.minBends ?? 0, opt.minTurning ?? 0)) return makeTrack(pts, n);
  }
  for (let attempt = 0; attempt < ATTEMPTS - 1; attempt++) {
    const pts = resample(shape(rng, opt.wiggle ?? 1, opt.aspect), n);
    if (valid(pts, n, opt)) return makeTrack(pts, n);
  }
  return makeTrack(resample(shape(rng, 0, opt.aspect), n), n);
}

const CIRCUIT_ATTEMPTS = 80;

/** Teşhis (testler/araçlar): devre denemesi neden tutmadı */
export function circuitStats(rng: Rng, length: number, opt: LoopOptions, tries: number) {
  const n = Math.max(16, Math.round(length / STEP));
  let radius = 0, gap = 0, dull = 0, ok = 0;
  for (let k = 0; k < tries; k++) {
    const pts = relaxed(draft(rng, opt), n, opt.minRadius);
    const r = validRadius(pts, n, opt);
    const g = validGap(pts, n, opt);
    const l = lively(pts, n, opt.minBends ?? 0, opt.minTurning ?? 0);
    if (!r) radius++;
    if (!g) gap++;
    if (!l) dull++;
    if (r && g && l) ok++;
  }
  return { radius, gap, dull, ok };
}

/** Teşhis: tek devrenin en küçük viraj yarıçapı ve en küçük karşı yol aralığı */
export function circuitProbe(rng: Rng, length: number, opt: LoopOptions) {
  const n = Math.max(16, Math.round(length / STEP));
  const pts = relaxed(draft(rng, opt), n, opt.minRadius);
  const h = headings(pts, n);
  let minR = Infinity;
  let at = 0;
  for (let i = 0; i < n; i++) {
    const turn = Math.abs(angDiff(h[(i + 3) % n]!, h[(i - 3 + n) % n]!));
    const r = turn > 1e-6 ? (6 * STEP) / turn : Infinity;
    if (r < minR) { minR = r; at = i; }
  }
  const far = Math.ceil((Math.PI * opt.minRadius) / STEP);
  let minG = Infinity;
  for (let i = 0; i < n; i++) for (let j = i + far; j < n && n - (j - i) >= far; j++) minG = Math.min(minG, Math.hypot(pts[i * 2]! - pts[j * 2]!, pts[i * 2 + 1]! - pts[j * 2 + 1]!));
  return { minR: Math.round(minR), at, minG: Math.round(minG), n };
}

/**
 * Devre (kullanıcı isteği, Aralık 20: "hepsi donut, hiç sağa sola gitmek gerekmiyor"): rastgele noktaların
 * dışbükey kabuğu → her kenarın ortasına içeri/dışarı itilmiş nokta (girintiler U dönüşü ve S olur) →
 * birbirine fazla yakın noktalar itilir → kapalı Catmull-Rom eğrisi. Çıktı: yoğun kapalı çizgi x,z,...
 */
function circuit(rng: Rng, wiggle: number, aspectRange: [number, number] = [1.1, 1.4], points: [number, number] = [10, 16]): number[] {
  const aspect = aspectRange[0] + rng.range(0, aspectRange[1] - aspectRange[0]);
  const count = rng.int(points[0], points[1]);
  const raw: [number, number][] = [];
  for (let k = 0; k < count; k++) raw.push([rng.range(-1, 1) * aspect, rng.range(-1, 1) / aspect]);
  const hull = convexHull(raw);
  // kenar ortalarına girinti/çıkıntı
  const pts: [number, number][] = [];
  for (let k = 0; k < hull.length; k++) {
    const a = hull[k]!;
    const b = hull[(k + 1) % hull.length]!;
    pts.push(a);
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len < 0.35) continue;
    // kabuk saat yönünün tersine: içe normal (-dz, dx)
    const push = rng.range(-0.2, 0.85) * wiggle * len * (rng.next() < 0.7 ? 1 : 0.4);
    const t = rng.range(0.35, 0.65);
    pts.push([a[0] + dx * t + (-dz / len) * push, a[1] + dz * t + (dx / len) * push]);
  }
  // birbirine çok yakın noktaları ayır
  for (let it = 0; it < 6; it++) {
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        const dx = pts[j]![0] - pts[i]![0];
        const dz = pts[j]![1] - pts[i]![1];
        const d = Math.hypot(dx, dz);
        const min = 0.32;
        if (d < min && d > 1e-6) {
          const f = (min - d) / 2 / d;
          pts[i]![0] -= dx * f;
          pts[i]![1] -= dz * f;
          pts[j]![0] += dx * f;
          pts[j]![1] += dz * f;
        }
      }
    }
  }
  const rot = rng.range(0, Math.PI * 2);
  const out: number[] = [];
  const m = pts.length;
  const PER = 48;
  for (let k = 0; k < m; k++) {
    const p0 = pts[(k - 1 + m) % m]!;
    const p1 = pts[k]!;
    const p2 = pts[(k + 1) % m]!;
    const p3 = pts[(k + 2) % m]!;
    for (let q = 0; q < PER; q++) {
      const [x, z] = bspline(p0, p1, p2, p3, q / PER);
      out.push(x * Math.cos(rot) - z * Math.sin(rot), x * Math.sin(rot) + z * Math.cos(rot));
    }
  }
  return out;
}

/**
 * Yıldız devre (kullanıcı isteği, Aralık 20: "daha uzun ve daha çok dönemeçli"): merkez çevresinde açıya göre
 * sıralı noktalar, yarıçapları içe/dışa zikzak (girinti = U dönüşü, ardışık girinti-çıkıntı = S). Kabuk yönteminden
 * daha çok dönemeç verir. Çıktı: yoğun kapalı çizgi x,z,...
 */
function star(rng: Rng, wiggle: number, aspectRange: [number, number], points: [number, number], depthRange: [number, number], deepChance: number): number[] {
  const aspect = aspectRange[0] + rng.range(0, aspectRange[1] - aspectRange[0]);
  const count = rng.int(points[0], points[1]);
  const pts: [number, number][] = [];
  let out = rng.next() < 0.5;
  for (let k = 0; k < count; k++) {
    const th = ((k + rng.range(-0.3, 0.3)) / count) * Math.PI * 2;
    // çoğunlukla içe-dışa sırayla, arada aynı yönde iki nokta (uzun düzlük ya da geniş viraj)
    if (rng.next() < 0.75) out = !out;
    // bazı girintiler derin: pist kendi üstüne katlanır (U dönüşü), diğerleri zikzak
    const deep = !out && rng.next() < deepChance;
    const depth = Math.min(0.85, deep ? rng.range(0.6, 0.78) : rng.range(depthRange[0], depthRange[1]) * wiggle);
    const r = out ? rng.range(0.85, 1.05) : 1 - depth;
    pts.push([Math.cos(th) * r * aspect, (Math.sin(th) * r) / aspect]);
  }
  const rot = rng.range(0, Math.PI * 2);
  const res: number[] = [];
  const m = pts.length;
  const PER = 48;
  for (let k = 0; k < m; k++) {
    const p0 = pts[(k - 1 + m) % m]!;
    const p1 = pts[k]!;
    const p2 = pts[(k + 1) % m]!;
    const p3 = pts[(k + 2) % m]!;
    for (let q = 0; q < PER; q++) {
      const [x, z] = bspline(p0, p1, p2, p3, q / PER);
      res.push(x * Math.cos(rot) - z * Math.sin(rot), x * Math.sin(rot) + z * Math.cos(rot));
    }
  }
  return res;
}

/**
 * Sivri yerleri yerel olarak yumuşat: yarıçapı minRadius'un altındaki noktalar komşularının ortasına çekilir
 * (yalnız oralar; düzlükler ve geniş virajlar olduğu gibi kalır). Her turda pist yeniden STEP aralığa ölçeklenir.
 */
function relaxed(dense: number[], n: number, minRadius: number): Float32Array {
  let pts = resample(dense, n);
  const target = minRadius * 1.15;
  for (let round = 0; round < 12; round++) {
    let tight = 0;
    for (let it = 0; it < 25; it++) {
      const h = headings(pts, n);
      const next = new Float32Array(pts);
      tight = 0;
      for (let i = 0; i < n; i++) {
        const turn = Math.abs(angDiff(h[(i + 3) % n]!, h[(i - 3 + n) % n]!));
        if (turn < 1e-6 || (6 * STEP) / turn >= target) continue;
        tight++;
        // bu nokta ve çevresi komşu ortalamasına
        for (let k = -2; k <= 2; k++) {
          const j = (i + k + n) % n;
          const a = (j - 1 + n) % n;
          const b = (j + 1) % n;
          next[j * 2] = (pts[a * 2]! + pts[j * 2]! * 2 + pts[b * 2]!) / 4;
          next[j * 2 + 1] = (pts[a * 2 + 1]! + pts[j * 2 + 1]! * 2 + pts[b * 2 + 1]!) / 4;
        }
      }
      pts = next;
      if (!tight) break;
    }
    pts = resample(Array.from(pts), n);
    if (!tight) break;
  }
  return pts;
}

/** Düzgün kübik B-spline: noktalara yaklaşır ama içinden geçmez, köşeleri yuvarlar (viraj yarıçapı büyür) */
function bspline(p0: [number, number], p1: [number, number], p2: [number, number], p3: [number, number], t: number): [number, number] {
  const t2 = t * t;
  const t3 = t2 * t;
  const b0 = (1 - 3 * t + 3 * t2 - t3) / 6;
  const b1 = (4 - 6 * t2 + 3 * t3) / 6;
  const b2 = (1 + 3 * t + 3 * t2 - 3 * t3) / 6;
  const b3 = t3 / 6;
  return [b0 * p0[0] + b1 * p1[0] + b2 * p2[0] + b3 * p3[0], b0 * p0[1] + b1 * p1[1] + b2 * p2[1] + b3 * p3[1]];
}

/** Merkezcil Catmull-Rom (alpha 0,5): sivri ilmek ve taşma yapmaz */
function catmull(p0: [number, number], p1: [number, number], p2: [number, number], p3: [number, number], t: number): [number, number] {
  const tj = (a: [number, number], b: [number, number]) => Math.max(1e-4, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])));
  const t0 = 0;
  const t1 = t0 + tj(p0, p1);
  const t2 = t1 + tj(p1, p2);
  const t3 = t2 + tj(p2, p3);
  const u = t1 + (t2 - t1) * t;
  const lerp = (a: [number, number], b: [number, number], ta: number, tb: number): [number, number] => {
    const w = (u - ta) / (tb - ta);
    return [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w];
  };
  const a1 = lerp(p0, p1, t0, t1);
  const a2 = lerp(p1, p2, t1, t2);
  const a3 = lerp(p2, p3, t2, t3);
  const b1 = lerp(a1, a2, t0, t2);
  const b2 = lerp(a2, a3, t1, t3);
  return lerp(b1, b2, t1, t2);
}

/** Andrew'un monoton zinciri: saat yönünün tersine dışbükey kabuk */
function convexHull(points: [number, number][]): [number, number][] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: [number, number][] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: [number, number][] = [];
  for (const q of [...p].reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, q) <= 0) upper.pop();
    upper.push(q);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)].map((q) => [q[0], q[1]] as [number, number]);
}

/** Pistin viraj özeti: en keskin virajın açısı (rad, 40 m içinde) ve ters yöne toplam dönüş (rad) */
export function trackCharacter(px: ArrayLike<number>, pz: ArrayLike<number>, n: number): { sharpest: number; counter: number; bends: number; turning: number } {
  const h = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = (i - 1 + n) % n;
    const b = (i + 1) % n;
    h[i] = Math.atan2(px[b]! - px[a]!, pz[b]! - pz[a]!);
  }
  let total = 0;
  const d = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    d[i] = angDiff(h[(i + 1) % n]!, h[i]!);
    total += d[i]!;
  }
  const dir = Math.sign(total) || 1;
  // ters yöne dönüş: S virajları ve girintiler (donut pistte ~0)
  let counter = 0;
  const W = 6;
  for (let i = 0; i < n; i += W) {
    let seg = 0;
    for (let k = 0; k < W; k++) seg += d[(i + k) % n]!;
    if (Math.sign(seg) === -dir) counter += Math.abs(seg);
  }
  const win = Math.round(40 / STEP);
  let sharpest = 0;
  const turn40 = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let k = 0; k < win; k++) sum += d[(i + k) % n]!;
    turn40[i] = sum;
    sharpest = Math.max(sharpest, Math.abs(sum));
  }
  // dönemeç: 40 m'de ≥ 45° dönen yer; bitişik pencereler tek dönemeç sayılır (yön değişince yeni dönemeç)
  const BEND = (45 * Math.PI) / 180;
  let start = 0;
  while (start < n && Math.abs(turn40[start]!) >= BEND) start++;
  let bends = 0;
  let inBend = 0;
  for (let k = 0; k < n; k++) {
    const v = turn40[(start + k) % n]!;
    const sgn = Math.abs(v) >= BEND ? Math.sign(v) : 0;
    if (sgn && sgn !== inBend) bends++;
    inBend = sgn;
  }
  let turning = 0;
  for (let i = 0; i < n; i++) turning += Math.abs(d[i]!);
  return { sharpest, counter, bends, turning };
}

/** Sıkıcı (donut) pistleri ele: en az bir sert viraj (40 m'de ≥ 95°) ve ters yöne en az ~80° dönüş */
function lively(pts: Float32Array, n: number, minBends: number, minTurning: number): boolean {
  const px = new Float32Array(n);
  const pz = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    px[i] = pts[i * 2]!;
    pz[i] = pts[i * 2 + 1]!;
  }
  const c = trackCharacter(px, pz, n);
  return c.sharpest >= (95 * Math.PI) / 180 && c.counter >= (80 * Math.PI) / 180 && c.bends >= minBends && c.turning >= (minTurning * Math.PI) / 180;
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
  return validRadius(pts, n, opt) && validGap(pts, n, opt);
}

function validRadius(pts: Float32Array, n: number, opt: LoopOptions): boolean {
  const h = headings(pts, n);
  const w = 3;
  for (let i = 0; i < n; i++) {
    const turn = Math.abs(angDiff(h[(i + w) % n]!, h[(i - w + n) % n]!));
    if (turn > 1e-6 && (2 * w * STEP) / turn < opt.minRadius) return false;
  }
  return true;
}

function validGap(pts: Float32Array, n: number, opt: LoopOptions): boolean {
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
  // Pistin uzak bir parçası yakından geçiyorsa yol orada daralır: iki duvar çakışmasın
  const near = new Float32Array(n).fill(Infinity);
  const far = Math.ceil((Math.PI * 30) / STEP);
  for (let i = 0; i < n; i++) {
    for (let j = i + far; j < n && n - (j - i) >= far; j++) {
      const d = Math.hypot(t.px[i]! - t.px[j]!, t.pz[i]! - t.pz[j]!);
      if (d < near[i]!) near[i] = d;
      if (d < near[j]!) near[j] = d;
    }
  }
  const raw = new Float32Array(n);
  const w = 3;
  for (let i = 0; i < n; i++) {
    const th = (i / n) * Math.PI * 2;
    let v = o.base;
    for (const wv of waves) v += wv.a * Math.sin(wv.k * th + wv.p);
    const turn = Math.abs(angDiff(h[(i + w) % n]!, h[(i - w + n) % n]!));
    const radius = turn > 1e-6 ? (2 * w * STEP) / turn : Infinity;
    v = Math.min(v, radius - o.verge - 2, (near[i]! - 2 * o.verge - 1) / 2 - 1);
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
