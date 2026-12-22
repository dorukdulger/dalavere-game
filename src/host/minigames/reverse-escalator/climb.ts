import type { Character } from '../../../shared/characters';

/**
 * Tırmanış animasyonu. Basışlar oyuncudan geldiği için hareket saat gibi dönmez:
 * her doğru basış o ayağı bir sonraki basamağa atar, öteki ayak basamakla geri kalır.
 * Yalnız görüntü; oyunun kuralı ve puanı buradan etkilenmez.
 */
export interface ClimbState {
  /** Koşu temposu 0..1 */
  rate: number;
  /** Zıplamanın ilerlemesi 0..1; yerdeyse null */
  air: number | null;
  /** Tökezlemenin ilerlemesi 0..1; ayaktaysa null */
  stumble: number | null;
  sprint: boolean;
  /** Dibe yakınlık 0..1 */
  panic: number;
  /** Valiz geliyor: başı yukarıda, tetikte */
  alert: boolean;
  /** Tek başına kaldı */
  cheer: boolean;
  /** Merdiven yönü (oyun içinde tepeye, geri sayımda seyirciye) */
  yaw: number;
}

const STEP_TIME = 0.17;
const FLIP_CENTER = 0.95;
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Sönümlü yay: iniş ezilmesi, gövde salınımı */
class Spring {
  v = 0;
  constructor(public x: number, private k: number, private c: number) {}
  to(target: number, dt: number) {
    // Kare düşerse yay patlamasın
    for (let left = Math.min(dt, 0.1); left > 0; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      this.v += ((target - this.x) * this.k - this.v * this.c) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
}

export class Climber {
  /** Ayağın yeri: -1 geride ve altta, +1 önde ve üst basamakta */
  private foot = [-0.35, 0.35];
  private from = [0, 0];
  private swing = -1;
  private t = 1;
  private time = Math.random() * 9;
  private squash = new Spring(1, 420, 20);
  private roll = new Spring(0, 260, 19);
  private lean = new Spring(0, 150, 19);
  private yaw: number;
  private wasAir = false;
  private flip = false;
  private hitKind: 'trip' | 'hit' = 'trip';
  private falling = 0;
  /** Bu karede yere indi (toz çıkarmak için) */
  landed = false;

  constructor(private char: Character, yaw: number) {
    this.yaw = yaw;
  }

  /** Doğru basış: 0 sol, 1 sağ ayak bir üst basamağa */
  step(side: 0 | 1) {
    this.swing = side;
    this.from = [...this.foot];
    this.t = 0;
    this.roll.v += (side ? 1 : -1) * 2.6;
    this.squash.v += 1.6;
  }

  jump(overSuitcase: boolean) {
    this.flip = overSuitcase;
  }

  stumble(kind: 'trip' | 'hit') {
    this.hitKind = kind;
    this.squash.v -= kind === 'hit' ? 9 : 4;
  }

  update(dt: number, s: ClimbState) {
    const { char } = this;
    const { rig, body, feet, hands } = char;
    this.time += dt * (1 + s.rate * 0.6);
    this.landed = this.wasAir && s.air === null;
    if (this.landed) {
      this.squash.v -= 7.5;
      this.foot = [-0.25, 0.25];
      this.t = 1;
    }
    this.wasAir = s.air !== null;

    // Yön: en kısa taraftan, yumuşak
    this.yaw = lerp(this.yaw, s.yaw, Math.min(1, dt * 9));
    char.root.rotation.set(0, this.yaw, 0);

    // ---- Ayaklar
    const pace = s.sprint ? 0.11 : STEP_TIME;
    let hop = 0;
    if (this.t < 1) {
      this.t = Math.min(1, this.t + dt / pace);
      const k = smooth(this.t);
      const other = 1 - this.swing;
      this.foot[this.swing] = lerp(this.from[this.swing]!, 1, k);
      this.foot[other] = lerp(this.from[other]!, -0.85, k);
      hop = Math.sin(this.t * Math.PI);
      if (this.t >= 1) this.squash.v -= 1.8;
    } else {
      // Basmayınca iki ayak yavaşça yan yana gelir
      for (const i of [0, 1]) this.foot[i] = lerp(this.foot[i]!, i ? 0.18 : -0.18, Math.min(1, dt * 3.5));
    }

    const air = s.air;
    const up = air === null ? 0 : Math.sin(clamp01(air) * Math.PI);
    const bump = s.stumble === null ? 0 : Math.sin(clamp01(s.stumble) * Math.PI);
    const flail = this.time * 17;

    for (const i of [0, 1] as const) {
      const side = i ? 1 : -1;
      const f = this.foot[i]!;
      const lift = this.t < 1 && this.swing === i ? hop * (s.sprint ? 0.5 : 0.4) : 0;
      let y = 0.12 + Math.max(0, f) * 0.2 + lift;
      let z = 0.1 + f * 0.36;
      // Geride kalan ayağın topuğu kalkar: arkadan bakınca koştuğu görülsün
      const heel = Math.max(0, -f) * s.rate;
      y += heel * 0.16;
      let rx = lift * 0.9 + heel * 0.9;
      if (air !== null) {
        // Havada: bacaklar karna çekilir, inişte öne uzanır
        const tuck = smooth(clamp01(up * 1.5));
        y = lerp(0.12, 0.42, tuck);
        z = lerp(0.1, 0.42, tuck);
        rx = -tuck * 0.7;
      }
      if (bump) {
        // Tökezlerken ayaklar arkada çırpınır
        y = lerp(y, 0.32 + Math.sin(flail + i * Math.PI) * 0.16, bump);
        z = lerp(z, this.hitKind === 'trip' ? -0.35 : 0.5, bump);
      }
      feet[i]!.position.set(side * 0.3, y, z);
      feet[i]!.rotation.x = rx;
    }

    // ---- Gövde
    const breathe = Math.sin(this.time * 3.2) * (1 - s.rate) * 0.02;
    const stretch = air === null ? 0 : (air < 0.25 ? 0.16 : air > 0.75 ? 0.12 : -0.08);
    const q = clamp01((this.squash.to(1 + breathe + stretch, dt) - 0.6) / 0.8) * 0.8 + 0.6;
    body.scale.set(1 / Math.sqrt(q), q, 1 / Math.sqrt(q));
    body.position.y = hop * (s.sprint ? 0.2 : 0.14);
    body.position.z = s.rate * 0.06;
    const lean = this.lean.to(air !== null ? 0 : 0.1 + s.rate * (s.sprint ? 0.42 : 0.26) - (s.alert ? 0.16 : 0) - (s.cheer ? 0.2 : 0), dt);
    body.rotation.set(lean, 0, this.roll.to(0, dt) + Math.sin(this.time * 14) * s.panic * 0.09);

    // ---- Kollar: karşı ayakla birlikte, dirsekten pompalar gibi yay çizer
    for (const i of [0, 1] as const) {
      const side = i ? 1 : -1;
      const f = -this.foot[i]! * Math.min(1, 0.35 + s.rate);
      let x = side * (0.84 - Math.abs(f) * 0.08);
      let y = 0.7 + Math.max(0, f) * 0.34 + Math.max(0, -f) * 0.08 + breathe * 2;
      let z = 0.1 + f * 0.52;
      const wave = (amount: number, wy: number, wx = 0.86) => {
        x = lerp(x, side * (wx + Math.cos(flail + i * 2.4) * 0.12), amount);
        y = lerp(y, wy + Math.sin(flail + i * 2.4) * 0.2, amount);
        z = lerp(z, 0.12 + Math.cos(flail * 0.9 + i) * 0.18, amount);
      };
      if (s.panic > 0) wave(s.panic * 0.85, 1.4);
      if (air !== null) {
        // Kalkışta yukarı savrulur, inişte yana açılır
        const reach = smooth(clamp01(up * 2));
        x = lerp(x, side * 0.92, reach);
        y = lerp(y, air < 0.55 ? 1.5 : 1.15, reach);
        z = lerp(z, 0.25, reach);
      }
      if (bump) wave(bump, this.hitKind === 'trip' ? 1.05 : 1.45, 0.92);
      if (s.cheer && air === null && !bump) {
        y = 1.5 + Math.sin(this.time * 9 + i * 0.8) * 0.12;
        x = side * 0.8;
        z = 0.15;
      }
      const h = hands[i]!.position;
      const k = Math.min(1, dt * 26);
      h.set(lerp(h.x, x, k), lerp(h.y, y, k), lerp(h.z, z, k));
    }

    // ---- Bütün beden: tökezleme ve takla
    let pitch = 0;
    let twist = 0;
    if (s.stumble !== null) {
      const p = clamp01(s.stumble);
      // Hızla yatar, bir kez seker, toparlanıp kalkar
      const tilt = p < 0.22 ? smooth(p / 0.22) : p < 0.6 ? 1 - Math.sin(((p - 0.22) / 0.38) * Math.PI) * 0.16 : 1 - smooth((p - 0.6) / 0.4);
      pitch = this.hitKind === 'trip' ? tilt * 1.15 : -tilt * 0.85;
      twist = this.hitKind === 'hit' ? Math.sin(p * Math.PI) * 0.5 : 0;
    }
    if (air !== null && this.flip) pitch = smooth(clamp01((air - 0.12) / 0.72)) * Math.PI * 2;
    this.pose(pitch, twist, s.stumble !== null ? 0.1 : FLIP_CENTER);
    rig.position.y += s.cheer && air === null ? Math.abs(Math.sin(this.time * 6)) * 0.35 : 0;
    char.shocked = s.stumble !== null || s.panic > 0.55;
    char.face(dt, s.rate);
  }

  /** Düşüş: seyirciye döner, kolları çırparak geriye devrilir */
  fall(dt: number) {
    const { char } = this;
    this.falling += dt;
    const t = this.falling;
    this.yaw = lerp(this.yaw, 0, Math.min(1, dt * 12));
    char.root.rotation.set(0, this.yaw, 0);
    char.shocked = true;
    char.body.rotation.set(0, 0, Math.sin(t * 22) * 0.12);
    char.body.position.set(0, 0, 0);
    char.body.scale.setScalar(1);
    this.pose(-smooth(clamp01(t / 0.9)) * Math.PI * 2, 0, FLIP_CENTER);
    for (const i of [0, 1] as const) {
      const side = i ? 1 : -1;
      char.hands[i]!.position.set(side * (0.9 + Math.cos(t * 26 + i) * 0.1), 1.4 + Math.sin(t * 26 + i * 2) * 0.24, 0.2);
      char.feet[i]!.position.set(side * 0.34, 0.2 + Math.sin(t * 24 + i * Math.PI) * 0.18, 0.3);
    }
    char.face(dt, 1);
  }

  /** rig'i verilen yükseklikteki eksen etrafında öne (+) ya da arkaya (-) çevirir */
  private pose(pitch: number, twist: number, center: number) {
    const { rig } = this.char;
    rig.rotation.set(pitch, 0, twist);
    rig.position.set(0, center - Math.cos(pitch) * center, -Math.sin(pitch) * center);
  }
}
