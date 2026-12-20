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
  /** Otomatik drift: −1 sol, 1 sağ, 0 yok */
  drift: number;
  /** Bu drift ne zamandır sürüyor (mini-turbo seviyesi) */
  driftT: number;
  /** Aynı yöne ne zamandır basılı (drift başlatır) ve hangi yöne */
  holdT: number;
  holdDir: number;
  /** Drift sırasında karşı yöne ne zamandır basılı */
  counterT: number;
  /** Eşya etkileri: Nazar Boncuğu, Metrobüs (otomatik pilot), Elektrik Kesintisi (küçülme) kalan süreleri */
  starT: number;
  autoT: number;
  shrinkT: number;
  /** Toplanan bozukluk: her biri en yüksek hızı coinBonus kadar artırır */
  coins: number;
  /** Rampadan zıpladı: havada kalan süre */
  airT: number;
}

/** Rampa: tur içindeki kalkış mesafesi s, yanal merkez ve yarı genişlik */
export interface Ramp {
  s: number;
  lat: number;
  half: number;
}

export interface MotionEnv {
  track: Track;
  pads: readonly { x: number; z: number }[];
  /** 0..1: liderin ne kadar gerisinde (lastik bant) */
  behind: number;
  /** bitirdi ya da bağlantısı koptu: durur, direksiyon yok */
  stopped: boolean;
  /** Faz C rampaları (yoksa yok) */
  ramps?: readonly Ramp[];
}

/** Bir adımda olanlar (TV ses/efekt/meme için) */
export interface StepEvents {
  /** hız şeridine girdi */
  pad: boolean;
  /** drift bitti ve mini-turbo verdi: 1 mavi, 2 turuncu, 3 mor (0 yok) */
  turbo: number;
  /** rampadan zıpladı / yere indi */
  jump: boolean;
  land: boolean;
}

/** Drift / mini-turbo seviye renkleri: 1 mavi, 2 turuncu, 3 mor (TV ve telefon) */
export const DRIFT_COLORS = ['#3fa8ff', '#ff9a1a', '#c04dff'];

export const NO_DRIFT = { drift: 0, driftT: 0, holdT: 0, holdDir: 0, counterT: 0 };
export const NO_ITEM_FX = { starT: 0, autoT: 0, shrinkT: 0, coins: 0, airT: 0 };

/** Noktadaki yol yarı genişliği (pist genişlik vermiyorsa sabit) */
export const roadHalfAt = (track: Track, i: number) => track.hw?.[i] ?? T.roadHalfWidth;

/** Zıplayan arabanın yerden yüksekliği (görsel) */
export const airHeight = (c: Pick<Motion, 'airT'>) =>
  c.airT > 0 ? Math.sin(Math.PI * (1 - c.airT / T.rampAirTime)) * T.rampJump : 0;

/** Nazar ya da metrobüs: isabet almaz, kar ve yavaşlatma işlemez */
export const isImmune = (c: Pick<Motion, 'starT' | 'autoT'>) => c.starT > 0 || c.autoT > 0;

/** Metrobüs otomatik pilotu: biraz ilerideki yol ortasına yönelen direksiyon (−1..1) */
export function autoSteer(c: Pick<Motion, 'x' | 'z' | 'heading' | 'hint'>, track: Track): number {
  const j = (c.hint + T.metroLook) % track.n;
  const want = Math.atan2(track.px[j]! - c.x, track.pz[j]! - c.z);
  let diff = want - c.heading;
  diff = Math.atan2(Math.sin(diff), Math.cos(diff));
  return Math.max(-1, Math.min(1, -diff * 3));
}

export const progressOf = (c: Pick<Motion, 'lap' | 's'>, track: Track) => c.lap * track.length + c.s;

/** Düğmeler + yön çubuğu → −1 (sol) .. 1 (sağ) */
export function steerOf(input: { buttons: Record<string, boolean>; stick: { x: number } }): number {
  const s = (input.buttons.right ? 1 : 0) - (input.buttons.left ? 1 : 0) + input.stick.x;
  return Math.max(-1, Math.min(1, s));
}

/** Drift süresine göre mini-turbo seviyesi: 0 yok, 1 mavi, 2 turuncu, 3 mor */
export function driftLevel(driftT: number): number {
  let level = 0;
  T.driftLevels.forEach((t, i) => {
    if (driftT >= t) level = i + 1;
  });
  return level;
}

/** Hızlanma ekle (üst üste birikir, en fazla boostMax) */
export function addBoost(c: Pick<Motion, 'boostT'>, t: number) {
  c.boostT = Math.min(T.boostMax, c.boostT + t);
}

/**
 * Savrulma yalnızca görseldir (Mario Kart gibi): fizikteki yön değişmez, gövde döner ve
 * süre bitince tam olarak eski yönde durur. Çizimde gövdenin yönüne eklenir.
 */
export const spinAngle = (c: Pick<Motion, 'spinT' | 'spinDir'>) => c.spinT * 11 * c.spinDir;

/** Gidiş yönü pistin tersine mi (yavaşken ve savrulurken sayılmaz) */
export function isWrongWay(c: Pick<Motion, 'vx' | 'vz' | 'speed' | 'hint' | 'spinT'>, track: Track): boolean {
  if (c.speed < 4 || c.spinT > 0) return false;
  return (c.vx * track.tx[c.hint]! + c.vz * track.tz[c.hint]!) / c.speed < -0.3;
}

function endDrift(c: Motion, reward: boolean): number {
  const level = reward ? driftLevel(c.driftT) : 0;
  if (level) addBoost(c, T.miniTurbo[level - 1]!);
  c.drift = 0;
  c.driftT = 0;
  c.counterT = 0;
  // Yeniden drift için tuşu bırakıp tekrar basılı tutmak gerekir
  c.holdT = 0;
  c.holdDir = 0;
  return level;
}

/** Bir adım ilerlet. */
export function stepMotion(c: Motion, steerIn: number, dt: number, env: MotionEnv): StepEvents {
  const { track } = env;
  const ev: StepEvents = { pad: false, turbo: 0, jump: false, land: false };
  c.boostT = Math.max(0, c.boostT - dt);
  c.slowT = Math.max(0, c.slowT - dt);
  c.spinT = Math.max(0, c.spinT - dt);
  c.iceT = Math.max(0, c.iceT - dt);
  c.starT = Math.max(0, c.starT - dt);
  c.autoT = Math.max(0, c.autoT - dt);
  c.shrinkT = Math.max(0, c.shrinkT - dt);
  if (c.airT > 0) {
    c.airT = Math.max(0, c.airT - dt);
    if (c.airT === 0) {
      addBoost(c, T.rampBoost);
      ev.land = true;
    }
  }
  const air = c.airT > 0;
  const immune = isImmune(c);

  let fx = Math.sin(c.heading);
  let fz = Math.cos(c.heading);
  let forward = c.vx * fx + c.vz * fz;

  // Lastik bant: liderden uzaklaştıkça en yüksek hız biraz artar (ışınlama yerine)
  let target: number = c.boostT > 0 ? T.boostSpeed : T.maxSpeed * (1 + T.rubberBand * env.behind);
  target *= 1 + T.coinBonus * Math.min(T.coinMax, c.coins);
  if (c.starT > 0) target = Math.max(target, T.starSpeed);
  if (c.autoT > 0) target = Math.max(target, T.metroSpeed);
  if (c.offroad && c.boostT <= 0 && !immune && !air) target = Math.min(target, T.snowMaxSpeed);
  // Hız şeridi
  if (!env.stopped) {
    for (const pad of env.pads) {
      if (Math.hypot(c.x - pad.x, c.z - pad.z) < T.padRadius && c.boostT < T.padBoostTime * 0.5) {
        c.boostT = Math.max(c.boostT, T.padBoostTime);
        ev.pad = true;
      }
    }
  }
  if (!immune) {
    if (c.slowT > 0) target *= T.snowballSpeedFactor;
    if (c.spinT > 0) target *= T.spinSpeedFactor;
    if (c.shrinkT > 0) target *= T.shrinkSpeedFactor;
  }
  if (env.stopped) target = 0;
  const accel = c.boostT > 0 || immune ? T.boostAccel : T.accel;
  // havada hız korunur
  if (air) {
    /* yerde değil */
  } else if (forward < target) forward = Math.min(target, forward + accel * dt);
  else forward = Math.max(target, forward - (c.offroad ? T.drag * 2 : T.drag) * dt);

  const steer = env.stopped ? 0 : c.autoT > 0 ? autoSteer(c, track) : steerIn;

  // Otomatik drift: hızlıyken aynı yöne basılı tut → drift; tuttukça mini-turbo seviyesi artar, bırakınca hızlanma
  const dir = Math.abs(steer) > 0.6 ? Math.sign(steer) : 0;
  if (c.autoT > 0) {
    // metrobüste drift yok
    if (c.drift) endDrift(c, false);
    c.holdT = 0;
    c.holdDir = 0;
  } else if (!c.drift) {
    if (dir && dir === c.holdDir) c.holdT += dt;
    else {
      c.holdDir = dir;
      c.holdT = dir ? dt : 0;
    }
    if (dir && c.holdT >= T.driftStartHold && forward > T.driftMinSpeed && !c.offroad && c.spinT <= 0 && !air) {
      c.drift = dir;
      c.driftT = 0;
      c.counterT = 0;
    }
  } else if (c.spinT > 0 || c.offroad || forward < T.driftMinSpeed * 0.7) {
    endDrift(c, false);
  } else if (dir === c.drift) {
    c.driftT += dt;
    c.counterT = 0;
  } else if (dir === -c.drift) {
    c.driftT += dt * 0.5;
    c.counterT += dt;
    if (c.counterT > T.driftCounterRelease) ev.turbo = endDrift(c, true);
  } else {
    ev.turbo = endDrift(c, true);
  }

  if (c.spinT <= 0) {
    const sf = Math.max(T.lowSpeedTurn, Math.min(1, Math.abs(forward) / T.maxSpeed));
    // Driftte araba hep drift yönüne döner: aynı yöne basınca keskin, karşı yöne basınca geniş
    const turn = c.drift ? c.drift * (dir === -c.drift ? T.driftCounterTurn : T.driftTurn) : steer;
    c.heading -= turn * T.turnRate * sf * (air ? T.rampAirSteer : 1) * dt; // sağ = saat yönü (kamera arkadan bakar)
  }
  fx = Math.sin(c.heading);
  fz = Math.cos(c.heading);
  // yanal hız (sağ vektör: -cos h, sin h)
  const rx = -fz;
  const rz = fx;
  let lat = c.vx * rx + c.vz * rz;
  // Savrulurken tutuş az: çarpmanın itmesi arabayı kaydırır (tos yoldan çıkarır)
  const grip = c.autoT > 0 ? T.grip * 1.5 : c.iceT > 0 ? T.iceGrip : c.spinT > 0 ? T.spinGrip : c.drift || (Math.abs(steer) > 0.3 && forward > T.driftSpeed) ? T.driftGrip : T.grip;
  lat *= Math.exp(-grip * dt);
  c.vx = fx * forward + rx * lat;
  c.vz = fz * forward + rz * lat;
  c.x += c.vx * dt;
  c.z += c.vz * dt;
  c.speed = Math.hypot(c.vx, c.vz);

  // pist konumu, kar ve duvar
  const loc = track.locate(c.x, c.z, c.hint);
  c.hint = loc.i;
  const half = roadHalfAt(track, loc.i);
  const limit = half + T.snowWidth;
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
    // Duvara sürtünen drift ödülsüz biter
    if (c.drift) endDrift(c, false);
  }
  // Çizgiyi ileri geçince s sondan başa sarar → tur arttı (geri geçerse azalır)
  // Rampa: kalkış kenarını yerdeyken ve yeterince hızlı ileri geçen zıplar
  if (!air && env.ramps && forward > T.rampMinSpeed && !env.stopped) {
    for (const r of env.ramps) {
      if (c.s < r.s && loc.s >= r.s && loc.s - c.s < 20 && Math.abs(loc.lateral - r.lat) <= r.half) {
        c.airT = T.rampAirTime;
        ev.jump = true;
        break;
      }
    }
  }
  const ds = loc.s - c.s;
  if (ds < -track.length / 2) c.lap++;
  else if (ds > track.length / 2) c.lap--;
  c.s = loc.s;
  c.lateral = loc.lateral;
  c.offroad = Math.abs(loc.lateral) > half;
  return ev;
}
