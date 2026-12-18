/**
 * Araba hareketi: TV'nin yetkili simülasyonu ve telefondaki tahmin AYNI kodu çalıştırır.
 * Eşya, çarpışma, kestirme ve bitiş gibi kurallar yalnızca TV'de (host) işlenir.
 */
import type { Track } from './track';
import { CAR_TUNING as T } from './tuning';

export interface Motion {
  x: number;
  z: number;
  heading: number;
  vx: number;
  vz: number;
  speed: number;
  /** pistte en yakın nokta (konum aramasının başlangıcı) */
  hint: number;
  /** tur içindeki mesafe; toplam ilerleme = lap * pist.length + s */
  s: number;
  /** çizgiyi kaç kez geçti − 1 (başlangıçta çizginin arkasında: −1) */
  lap: number;
  lateral: number;
  offroad: boolean;
  boostT: number;
  slowT: number;
  spinT: number;
  spinDir: number;
  iceT: number;
}

export interface MotionEnv {
  track: Track;
  pads: readonly { x: number; z: number }[];
  /** 0..1: liderin ne kadar gerisinde (lastik bant) */
  behind: number;
  /** bitirdi ya da bağlantısı koptu: durur, direksiyon yok */
  stopped: boolean;
}

export const progressOf = (c: Pick<Motion, 'lap' | 's'>, track: Track) => c.lap * track.length + c.s;

/** Düğmeler + yön çubuğu → −1 (sol) .. 1 (sağ) */
export function steerOf(input: { buttons: Record<string, boolean>; stick: { x: number } }): number {
  const s = (input.buttons.right ? 1 : 0) - (input.buttons.left ? 1 : 0) + input.stick.x;
  return Math.max(-1, Math.min(1, s));
}

/** Bir adım ilerlet. Hız şeridine girip hızlandıysa true (TV ses/efekt çalsın). */
export function stepMotion(c: Motion, steerIn: number, dt: number, env: MotionEnv): boolean {
  const { track } = env;
  c.boostT = Math.max(0, c.boostT - dt);
  c.slowT = Math.max(0, c.slowT - dt);
  c.spinT = Math.max(0, c.spinT - dt);
  c.iceT = Math.max(0, c.iceT - dt);

  let fx = Math.sin(c.heading);
  let fz = Math.cos(c.heading);
  let forward = c.vx * fx + c.vz * fz;

  // Lastik bant: liderden uzaklaştıkça en yüksek hız biraz artar (ışınlama yerine)
  let target: number = c.boostT > 0 ? T.boostSpeed : T.maxSpeed * (1 + T.rubberBand * env.behind);
  if (c.offroad && c.boostT <= 0) target = Math.min(target, T.snowMaxSpeed);
  // Hız şeridi
  let padHit = false;
  if (!env.stopped) {
    for (const pad of env.pads) {
      if (Math.hypot(c.x - pad.x, c.z - pad.z) < T.padRadius && c.boostT < T.padBoostTime * 0.5) {
        c.boostT = T.padBoostTime;
        padHit = true;
      }
    }
  }
  if (c.slowT > 0) target *= T.snowballSpeedFactor;
  if (env.stopped) target = 0;
  const accel = c.boostT > 0 ? T.boostAccel : T.accel;
  if (forward < target) forward = Math.min(target, forward + accel * dt);
  else forward = Math.max(target, forward - (c.offroad ? T.drag * 2 : T.drag) * dt);

  const steer = env.stopped ? 0 : steerIn;
  if (c.spinT > 0) {
    c.heading += c.spinDir * 11 * dt;
  } else {
    const sf = Math.max(T.lowSpeedTurn, Math.min(1, Math.abs(forward) / T.maxSpeed));
    c.heading -= steer * T.turnRate * sf * dt; // sağ = saat yönü (kamera arkadan bakar)
  }
  fx = Math.sin(c.heading);
  fz = Math.cos(c.heading);
  // yanal hız (sağ vektör: -cos h, sin h)
  const rx = -fz;
  const rz = fx;
  let lat = c.vx * rx + c.vz * rz;
  const grip = c.iceT > 0 ? T.iceGrip : Math.abs(steer) > 0.3 && forward > T.driftSpeed ? T.driftGrip : T.grip;
  lat *= Math.exp(-grip * dt);
  c.vx = fx * forward + rx * lat;
  c.vz = fz * forward + rz * lat;
  c.x += c.vx * dt;
  c.z += c.vz * dt;
  c.speed = Math.hypot(c.vx, c.vz);

  // pist konumu, kar ve duvar
  const loc = track.locate(c.x, c.z, c.hint);
  c.hint = loc.i;
  const limit = T.roadHalfWidth + T.snowWidth;
  if (Math.abs(loc.lateral) > limit) {
    const nx = -track.tz[loc.i]!;
    const nz = track.tx[loc.i]!;
    const over = loc.lateral - Math.sign(loc.lateral) * limit;
    c.x -= nx * over;
    c.z -= nz * over;
    const vn = c.vx * nx + c.vz * nz;
    if (Math.sign(vn) === Math.sign(loc.lateral)) {
      c.vx -= nx * vn * 1.4;
      c.vz -= nz * vn * 1.4;
    }
    c.vx *= Math.exp(-T.wallFriction * dt);
    c.vz *= Math.exp(-T.wallFriction * dt);
    loc.lateral = Math.sign(loc.lateral) * limit;
  }
  // Çizgiyi ileri geçince s sondan başa sarar → tur arttı (geri geçerse azalır)
  const ds = loc.s - c.s;
  if (ds < -track.length / 2) c.lap++;
  else if (ds > track.length / 2) c.lap--;
  c.s = loc.s;
  c.lateral = loc.lateral;
  c.offroad = Math.abs(loc.lateral) > T.roadHalfWidth;
  return padHit;
}
