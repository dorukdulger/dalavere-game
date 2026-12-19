/**
 * Zoomies simülasyonu (saf, DOM/Three yok → test edilebilir).
 * Işık motorları hep ileri gider, 90° döner, arkalarında kalıcı duvar bırakır.
 * Duvara ya da herhangi bir ize çarpan elenir; son kalan turu kazanır.
 */
import { DIRS, turnDir } from '../../../shared/zoomies';

export const Z = {
  /** birim/sn */
  speed: 13,
  boostMul: 1.85,
  boostTime: 1.0,
  /** başın ize/ duvara çarpma yarıçapı (iz yarı kalınlığı + pay) */
  hitR: 0.4,
  /** iki baş bu kadar yaklaşırsa kafa kafaya */
  headR: 0.8,
  /** alt adım (tünelleme olmasın) */
  step: 0.25,
  /** dönüşten sonra en az bu kadar gitmeden yeni dönüş yok: hızlı çift dokunuşla U dönüşü kendine çarpmasın */
  minSeg: 0.95,
  ghostTime: 1.1,
  /** Kısa İz: iz bu uzunluktan sonra arkadan silinir (seviye 2: daha kısa) */
  shortTrail: [0, 80, 50, 32],
  turboPerLevel: 0.12,
  /** Ölünce izi bu kadar sn sonra kalkar */
  clearAfter: 1.2,
  shrinkFrom: 20,
  shrinkRate: 1.2,
  minHalf: 12,
  /**
   * İz dibi (kullanıcı isteği, Aralık 20): başkasının izine bu kadar yakın (baştan ize uzaklık) giden,
   * grindAfter sn sonra hızlanır ve yakın kaldığı sürece hızlı gider. Köşelerde kısa kopukluk (grindGrace) bozmaz.
   */
  grindR: 1.6,
  grindAfter: 1.0,
  grindMul: 1.45,
  grindGrace: 0.2,
};

export type PerkId = 'turbo' | 'dash' | 'shield' | 'short' | 'phase';
export type Perks = Record<PerkId, number>;
export const noPerks = (): Perks => ({ turbo: 0, dash: 0, shield: 0, short: 0, phase: 0 });

export interface SimRider {
  id: string;
  x: number;
  z: number;
  d: number;
  alive: boolean;
  /** köşeler: x0,z0,x1,z1,... (son köşeden başa giden çizgi "şimdiki" parça) */
  pts: number[];
  /** sırada bekleyen dönüşler (−1 / +1) */
  queue: number[];
  turns: number;
  boostT: number;
  charges: number;
  shields: number;
  ghostT: number;
  perks: Perks;
  diedAt: number;
  /** kimin izine çarptı (duvar: null) */
  killer: string | null;
  /** başkasının izinin dibinde geçen süre (sn) */
  grindT: number;
  /** izden uzak kalınan süre (sn): grindGrace'i aşınca iz dibi biter */
  grindOff: number;
  /** iz dibi hızlanması açık */
  grinding: boolean;
}

export interface CrashEvent {
  id: string;
  /** izin sahibi; duvar/daralma: null */
  by: string | null;
  x: number;
  z: number;
  /** kalkan kurtardı */
  saved: boolean;
}

export interface SpawnRng {
  shuffle<T>(a: T[]): T[];
}

export class ZoomSim {
  riders: SimRider[] = [];
  time = 0;
  half: number;
  private frame = 0;

  constructor(readonly H: number) {
    this.half = H;
  }

  /** Oyuncuları dört kenara dağıt, içeri baksınlar. Karşılıklı kenarlar kaydırılır (kafa kafaya şerit olmasın). */
  spawn(ids: string[], perks: Map<string, Perks>, rng: SpawnRng) {
    this.time = 0;
    this.half = this.H;
    const order = rng.shuffle([...ids]);
    const sides: string[][] = [[], [], [], []];
    order.forEach((id, i) => sides[i % 4]!.push(id));
    const e = this.H * 0.82;
    this.riders = [];
    sides.forEach((list, side) => {
      list.forEach((id, i) => {
        const shift = side === 1 || side === 3 ? 0.17 : 0;
        const o = Math.max(-0.8, Math.min(0.8, -0.7 + (1.4 * (i + 0.5)) / list.length + shift)) * this.H;
        // 0: alt kenar → kuzeye, 1: üst → güneye, 2: sol → doğuya, 3: sağ → batıya
        const [x, z, d] = side === 0 ? [o, e, 0] : side === 1 ? [o, -e, 2] : side === 2 ? [-e, o, 1] : [e, o, 3];
        const p = perks.get(id) ?? noPerks();
        this.riders.push({
          id, x, z, d, alive: true, pts: [x, z], queue: [], turns: 0, boostT: 0,
          charges: 1 + p.dash, shields: p.shield, ghostT: 0, perks: { ...p }, diedAt: -1, killer: null,
          grindT: 0, grindOff: 0, grinding: false,
        });
      });
    });
  }

  get(id: string) {
    return this.riders.find((r) => r.id === id);
  }

  turn(id: string, delta: number) {
    const r = this.get(id);
    if (r?.alive && r.queue.length < 3) r.queue.push(delta < 0 ? -1 : 1);
  }

  boost(id: string): boolean {
    const r = this.get(id);
    if (!r?.alive || r.charges <= 0 || r.boostT > 0) return false;
    r.charges--;
    r.boostT = Z.boostTime;
    return true;
  }

  speedOf(r: SimRider) {
    return Z.speed * (1 + Z.turboPerLevel * r.perks.turbo) * (r.boostT > 0 ? Z.boostMul : 1) * (r.grinding ? Z.grindMul : 1);
  }

  isGhost(r: SimRider) {
    return r.ghostT > 0 || (r.boostT > 0 && r.perks.phase > 0);
  }

  /** İzi hâlâ duvar mı (ölünce bir süre sonra kalkar) */
  trailSolid(r: SimRider) {
    return r.alive || this.time - r.diedAt < Z.clearAfter;
  }

  private curLen(r: SimRider) {
    const n = r.pts.length;
    return Math.abs(r.x - r.pts[n - 2]!) + Math.abs(r.z - r.pts[n - 1]!);
  }

  step(dt: number): CrashEvent[] {
    const events: CrashEvent[] = [];
    this.time += dt;
    this.frame++;
    if (this.time > Z.shrinkFrom) this.half = Math.max(Z.minHalf, this.H - (this.time - Z.shrinkFrom) * Z.shrinkRate);
    const n = this.riders.length;
    // Sıra her karede kayar: kimse hep önce hareket etme avantajı almasın
    for (let k = 0; k < n; k++) {
      const r = this.riders[(k + this.frame) % n]!;
      if (!r.alive) continue;
      const dist = this.speedOf(r) * dt;
      const steps = Math.max(1, Math.ceil(dist / Z.step));
      const sub = dist / steps;
      for (let s = 0; s < steps && r.alive; s++) {
        if (r.queue.length && this.curLen(r) >= Z.minSeg) {
          r.pts.push(r.x, r.z);
          r.d = turnDir(r.d, r.queue.shift()!);
          r.turns++;
        }
        const [dx, dz] = DIRS[r.d]!;
        const nx = r.x + dx * sub;
        const nz = r.z + dz * sub;
        const wall = Math.abs(nx) > this.half || Math.abs(nz) > this.half;
        const by = wall ? null : this.isGhost(r) ? undefined : this.hitTrail(nx, nz, r);
        if (wall || by !== undefined) {
          const ev = this.crash(r, wall ? null : by!, nx, nz, wall);
          events.push(ev);
          if (!ev.saved) break;
          continue;
        }
        r.x = nx;
        r.z = nz;
      }
      r.boostT = Math.max(0, r.boostT - dt);
      r.ghostT = Math.max(0, r.ghostT - dt);
      if (r.alive) this.updateGrind(r, dt);
      if (r.perks.short > 0) this.trim(r, Z.shortTrail[Math.min(3, r.perks.short)]!);
    }
    // Kafa kafaya
    const alive = this.riders.filter((r) => r.alive && !this.isGhost(r));
    for (let i = 0; i < alive.length; i++) {
      for (let j = i + 1; j < alive.length; j++) {
        const a = alive[i]!;
        const b = alive[j]!;
        if (!a.alive || !b.alive) continue;
        if (Math.hypot(a.x - b.x, a.z - b.z) < Z.headR) {
          events.push(this.crash(a, b.id, a.x, a.z, false));
          events.push(this.crash(b, a.id, b.x, b.z, false));
        }
      }
    }
    // Daralan duvar yakaladıysa
    for (const r of this.riders) {
      if (r.alive && (Math.abs(r.x) > this.half || Math.abs(r.z) > this.half)) events.push(this.crash(r, null, r.x, r.z, true));
    }
    return events;
  }

  /** İz dibi: başkasının izine yakın kalan 1 sn sonra hızlanır, uzaklaşınca (kısa pay ile) biter */
  private updateGrind(r: SimRider, dt: number) {
    if (this.otherTrailDistance(r) < Z.grindR) {
      r.grindOff = 0;
      r.grindT += dt;
      if (r.grindT >= Z.grindAfter) r.grinding = true;
      return;
    }
    r.grindOff += dt;
    if (r.grindOff > Z.grindGrace) {
      r.grindT = 0;
      r.grinding = false;
    }
  }

  /** Başın, BAŞKA motorların (duvar sayılan) izlerine en kısa uzaklığı */
  otherTrailDistance(r: SimRider): number {
    let best = Infinity;
    for (const o of this.riders) {
      if (o === r || !this.trailSolid(o)) continue;
      const p = o.pts;
      const corners = p.length / 2;
      for (let i = 0; i < corners; i++) {
        const ax = p[i * 2]!;
        const az = p[i * 2 + 1]!;
        const bx = i + 1 < corners ? p[i * 2 + 2]! : o.x;
        const bz = i + 1 < corners ? p[i * 2 + 3]! : o.z;
        // Kaba eleme: parçanın kutusu uzaksa hesaplama
        if (r.x < Math.min(ax, bx) - Z.grindR || r.x > Math.max(ax, bx) + Z.grindR || r.z < Math.min(az, bz) - Z.grindR || r.z > Math.max(az, bz) + Z.grindR) continue;
        best = Math.min(best, segDist(r.x, r.z, ax, az, bx, bz));
      }
    }
    return best;
  }

  private crash(r: SimRider, by: string | null, x: number, z: number, wall: boolean): CrashEvent {
    if (r.shields > 0) {
      r.shields--;
      r.ghostT = Z.ghostTime;
      if (wall) {
        // Duvardan sek: içeri al, boş olan yana dön
        const lim = this.half - 0.6;
        r.x = Math.max(-lim, Math.min(lim, r.x));
        r.z = Math.max(-lim, Math.min(lim, r.z));
        r.pts.push(r.x, r.z);
        const left = this.freeAhead(r, turnDir(r.d, -1));
        const right = this.freeAhead(r, turnDir(r.d, 1));
        r.d = turnDir(r.d, left > right ? -1 : 1);
        r.turns++;
      }
      return { id: r.id, by, x, z, saved: true };
    }
    r.alive = false;
    r.diedAt = this.time;
    r.killer = by;
    r.boostT = 0;
    r.grinding = false;
    r.grindT = 0;
    return { id: r.id, by, x, z, saved: false };
  }

  /** (px,pz) bir ize değiyor mu: değiyorsa izin sahibi, değmiyorsa undefined */
  hitTrail(px: number, pz: number, self: SimRider): string | undefined {
    for (const o of this.riders) {
      if (!this.trailSolid(o)) continue;
      const p = o.pts;
      const corners = p.length / 2;
      // Kendi izinde: şimdiki parça ve bir öncekine (köşeyi paylaşır) bakılmaz
      const lastSeg = o === self ? corners - 2 : corners;
      for (let i = 0; i < lastSeg; i++) {
        const ax = p[i * 2]!;
        const az = p[i * 2 + 1]!;
        const bx = i + 1 < corners ? p[i * 2 + 2]! : o.x;
        const bz = i + 1 < corners ? p[i * 2 + 3]! : o.z;
        if (segDist(px, pz, ax, az, bx, bz) < Z.hitR) return o.id;
      }
    }
    return undefined;
  }

  /** d yönünde engele kadar boş mesafe (botlar ve kalkanla sekme için) */
  freeAhead(r: SimRider, d: number, max = 80): number {
    const [dx, dz] = DIRS[d]!;
    let best = max;
    // Duvar
    const wallD = dx > 0 ? this.half - r.x : dx < 0 ? r.x + this.half : dz > 0 ? this.half - r.z : r.z + this.half;
    best = Math.min(best, wallD);
    for (const o of this.riders) {
      if (!this.trailSolid(o)) continue;
      const p = o.pts;
      const corners = p.length / 2;
      const lastSeg = o === r ? corners - 2 : corners;
      for (let i = 0; i < lastSeg; i++) {
        const ax = p[i * 2]!;
        const az = p[i * 2 + 1]!;
        const bx = i + 1 < corners ? p[i * 2 + 2]! : o.x;
        const bz = i + 1 < corners ? p[i * 2 + 3]! : o.z;
        // ışın yerel eksenleri: f = ileri, l = yan
        const f1 = (ax - r.x) * dx + (az - r.z) * dz;
        const f2 = (bx - r.x) * dx + (bz - r.z) * dz;
        const l1 = (ax - r.x) * -dz + (az - r.z) * dx;
        const l2 = (bx - r.x) * -dz + (bz - r.z) * dx;
        if (Math.min(l1, l2) - Z.hitR > 0 || Math.max(l1, l2) + Z.hitR < 0) continue;
        const near = Math.min(f1, f2);
        const far = Math.max(f1, f2);
        if (far <= 0.01) continue;
        best = Math.min(best, Math.max(0, near - Z.hitR));
      }
    }
    return best;
  }

  /** İzi arkadan kırp: toplam uzunluk en fazla max */
  trim(r: SimRider, max: number) {
    let total = this.curLen(r);
    for (let i = 0; i + 3 < r.pts.length; i += 2) total += Math.abs(r.pts[i + 2]! - r.pts[i]!) + Math.abs(r.pts[i + 3]! - r.pts[i + 1]!);
    let extra = total - max;
    while (extra > 0.001) {
      const p = r.pts;
      const bx = p.length > 2 ? p[2]! : r.x;
      const bz = p.length > 2 ? p[3]! : r.z;
      const len = Math.abs(bx - p[0]!) + Math.abs(bz - p[1]!);
      if (len <= extra && p.length > 2) {
        p.splice(0, 2);
        extra -= len;
        continue;
      }
      const k = Math.min(1, extra / Math.max(1e-6, len));
      p[0] = p[0]! + (bx - p[0]!) * k;
      p[1] = p[1]! + (bz - p[1]!) * k;
      break;
    }
  }

  aliveCount() {
    return this.riders.filter((r) => r.alive).length;
  }
}

/** Nokta – doğru parçası uzaklığı */
export function segDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax;
  const vz = bz - az;
  const len2 = vx * vx + vz * vz;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / len2)) : 0;
  return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
}

/**
 * Tur puanı: senden önce elenen herkes için 1 puan; tek kalan +1 bonus.
 * Aynı anda elenenler aynı puanı alır.
 */
export function roundPoints(riders: Pick<SimRider, 'id' | 'alive' | 'diedAt'>[]): Map<string, number> {
  const pts = new Map<string, number>();
  const dead = riders.filter((r) => !r.alive);
  const alive = riders.filter((r) => r.alive);
  for (const r of dead) pts.set(r.id, dead.filter((o) => o.diedAt < r.diedAt - 1e-9).length);
  for (const r of alive) pts.set(r.id, dead.length + (alive.length === 1 && riders.length > 1 ? 1 : 0));
  return pts;
}
