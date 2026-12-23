/**
 * Hediye Bomba simülasyonu (saf, DOM/Three yok → test edilebilir).
 * Dalga dalga oynanır: hediyeler birilerinin eline düşer, değen değene geçirir, süresi dolan patlar.
 */
import type { Rng } from '../../../shared/rng';

export const B = {
  /** Salonun yarı ölçüleri (karakter merkezinin gidebildiği yer) */
  halfX: 16.5,
  halfZ: 9.2,
  radius: 1,
  speed: 8.4,
  /** Elinde hediye olan daha hızlı: kaçan er geç yakalanır */
  holderSpeed: 10.2,
  friction: 5,
  dashTime: 0.24,
  dashSpeed: 21,
  dashCooldown: 2.6,
  holderDashCooldown: 1.7,
  /** Bu kadar yaklaşınca hediye geçer */
  touch: 2.35,
  /** Hediyeyi yeni alan bu kadar sersemler: veren kaçabilsin */
  stun: 0.6,
  /** Hediyeyi veren (ya da nazarı kırılan) bu kadar süre hediye almaz */
  safe: 1.2,
  /** Fitil (sn): kalabalıkta kısa, sonlara doğru uzun ve belirsiz */
  fuseCrowd: [6, 8.5] as const,
  fuseFew: [8.5, 13] as const,
  /** Hediyenin tavandan inişi; bu sırada kime geldiği bellidir */
  dropTime: 1.3,
  /** Son patlamadan sonraki dalgaya kadar */
  pause: 1.7,
  blastRadius: 5.5,
  blastForce: 22,
  /** Kahve: korumaz, hızlandırır; ATIL da neredeyse beklemeden yenilenir */
  coffeeTime: 5,
  coffeeSpeed: 1.45,
  coffeeDashCooldown: 0.6,
  itemEvery: [4.5, 7.5] as const,
  itemLife: 9,
  itemMax: 2,
  itemRadius: 1.9,
  /** Tek kişi kalınca bu kadar sonra tur biter */
  endWait: 1.8,
  /** Bundan uzun süren tur biter, kalanlar berabere */
  cap: 120,
};

export type ItemKind = 'coffee' | 'charm';
export interface Obstacle { x: number; z: number; r: number }

export type MapId = 'salon' | 'pist' | 'dugun';
export interface GiftMap {
  id: MapId;
  name: string;
  /** Tur başında adın yanında yazar */
  tip: string;
  /** Engel düzenleri; biri kurayla seçilir. Hepsi alçak: arkasındaki karakter görünür kalır */
  rooms: Obstacle[][];
  /** 0: basınca hemen yürür. Büyükse hızına bu çabuklukla (1/sn) ulaşır, bırakınca kayar */
  slip: number;
}

const at = (r: number, ...points: [number, number][]): Obstacle[] => points.map(([x, z]) => ({ x, z, r }));

/** Her turda sıradaki harita: üç turda üçü de görülür */
export const MAPS: GiftMap[] = [
  {
    id: 'salon', name: 'Ev Salonu', tip: 'sehpaların arasından kaç', slip: 0,
    rooms: [
      [...at(2.6, [0, 0]), ...at(1.6, [-9.5, -3.8], [9.5, -3.8], [-9.5, 4], [9.5, 4])],
      [...at(2.6, [-6.5, 0], [6.5, 0]), ...at(1.6, [0, -5], [0, 5])],
    ],
  },
  { id: 'pist', name: 'Buz Pisti', tip: 'yer kaygan!', slip: 2.4, rooms: [at(1.6, [-8.5, -2.5], [0, 2], [8.5, -2.5]), at(1.6, [-8.5, 2.5], [0, -2], [8.5, 2.5])] },
  { id: 'dugun', name: 'Düğün Salonu', tip: 'masaların arası dar, sıkışma', slip: 0, rooms: [at(2.1, [-11.5, -4.7], [-11.5, 4.7], [11.5, -4.7], [11.5, 4.7], [-5.6, 0], [5.6, 0], [0, -5.2], [0, 5.2])] },
];

export interface SimPlayer {
  id: string;
  x: number;
  z: number;
  /** savrulma hızı (itilme, patlama) */
  vx: number;
  vz: number;
  /** yürüyüş hızı; buzda yavaş değişir */
  sx: number;
  sz: number;
  face: number;
  /** yürüme şiddeti 0..1 (canlandırma) */
  mag: number;
  dash: number;
  dashCd: number;
  stun: number;
  safe: number;
  coffee: number;
  charm: boolean;
  out: boolean;
  outTime: number;
  /** Kaç dalgaya elinde hediyeyle başladı (adil dağıtım) */
  starts: number;
}

export interface Gift {
  id: number;
  holder: string;
  /** >0: tavandan iniyor */
  drop: number;
  /** Kalan ve toplam fitil */
  fuse: number;
  total: number;
  /** Son geçiren ve zamanı */
  from: { id: string; at: number } | null;
}

export interface Item { id: number; kind: ItemKind; x: number; z: number; t: number }

export type SimEvent =
  | { type: 'wave'; gifts: Gift[] }
  | { type: 'land'; gift: Gift }
  | { type: 'pass'; gift: Gift; from: string; to: string }
  | { type: 'blocked'; gift: Gift; from: string; to: string }
  /** late: hediyeyi ona son anda veren kişi */
  | { type: 'boom'; gift: Gift; id: string; late: string | null }
  | { type: 'dash'; id: string }
  | { type: 'item'; id: string; kind: ItemKind };

export interface Steer { x: number; z: number }

/** Bu kalabalıkta aynı anda kaç hediye olsun */
export function giftCount(alive: number): number {
  return Math.min(Math.max(1, alive - 1), alive >= 9 ? 3 : alive >= 6 ? 2 : 1);
}

export class GiftSim {
  readonly players: SimPlayer[] = [];
  readonly gifts: Gift[] = [];
  readonly items: Item[] = [];
  readonly obstacles: Obstacle[];
  time = 0;
  wave = 0;
  /** Sonraki dalgaya kalan */
  private wait = 0.4;
  private endT = 0;
  private nextItem: number;
  private seq = 0;
  done = false;

  constructor(ids: string[], private rng: Rng, readonly map = MAPS[0]!, room = rng.int(0, map.rooms.length - 1)) {
    this.obstacles = map.rooms[room]!;
    this.nextItem = rng.range(...B.itemEvery);
    const n = ids.length;
    ids.forEach((id, i) => {
      const a = (i / n) * Math.PI * 2;
      const p: SimPlayer = {
        id, x: Math.sin(a) * B.halfX * 0.78, z: Math.cos(a) * B.halfZ * 0.78, vx: 0, vz: 0, sx: 0, sz: 0, face: a + Math.PI, mag: 0,
        dash: 0, dashCd: 0, stun: 0, safe: 0, coffee: 0, charm: false, out: false, outTime: 0, starts: 0,
      };
      this.clear(p);
      this.players.push(p);
    });
  }

  get(id: string) {
    return this.players.find((p) => p.id === id);
  }

  alive() {
    return this.players.filter((p) => !p.out);
  }

  giftOf(id: string) {
    return this.gifts.find((g) => g.holder === id && g.drop <= 0);
  }

  /** Düğme: baktığı yöne atıl */
  dash(id: string): boolean {
    const p = this.get(id);
    if (!p || p.out || p.stun > 0 || p.dashCd > 0) return false;
    p.dash = B.dashTime;
    p.dashCd = this.giftOf(id) ? B.holderDashCooldown : B.dashCooldown;
    return true;
  }

  step(dt: number, steer: (id: string) => Steer): SimEvent[] {
    const ev: SimEvent[] = [];
    if (this.done) return ev;
    this.time += dt;
    for (const p of this.players) if (!p.out) this.move(p, dt, steer(p.id));
    this.separate();
    this.stepItems(dt, ev);
    this.stepGifts(dt, ev);
    const alive = this.alive();
    if (alive.length <= 1 || this.time >= B.cap) {
      this.endT += dt;
      if (this.endT >= B.endWait) this.done = true;
    } else if (!this.gifts.length) {
      this.wait -= dt;
      if (this.wait <= 0) this.startWave(alive, ev);
    }
    return ev;
  }

  private startWave(alive: SimPlayer[], ev: SimEvent[]) {
    this.wave++;
    // Hediye en az başlayanlara düşer; eşitler arasında kura
    const order = this.rng.shuffle([...alive]).sort((a, b) => a.starts - b.starts);
    const range = alive.length >= 6 ? B.fuseCrowd : B.fuseFew;
    for (const p of order.slice(0, giftCount(alive.length))) {
      p.starts++;
      const fuse = this.rng.range(range[0], range[1]);
      this.gifts.push({ id: ++this.seq, holder: p.id, drop: B.dropTime, fuse, total: fuse, from: null });
    }
    ev.push({ type: 'wave', gifts: [...this.gifts] });
  }

  private stepGifts(dt: number, ev: SimEvent[]) {
    for (const g of [...this.gifts]) {
      const h = this.get(g.holder)!;
      if (g.drop > 0) {
        g.drop -= dt;
        if (g.drop <= 0) ev.push({ type: 'land', gift: g });
        continue;
      }
      g.fuse -= dt;
      if (g.fuse <= 0) {
        this.boom(g, h, ev);
        continue;
      }
      if (h.stun > 0) continue;
      let to: SimPlayer | null = null;
      let best = B.touch;
      for (const p of this.players) {
        if (p === h || p.out || p.safe > 0 || this.gifts.some((o) => o.holder === p.id)) continue;
        const d = Math.hypot(p.x - h.x, p.z - h.z);
        if (d < best) {
          best = d;
          to = p;
        }
      }
      if (!to) continue;
      const dx = (to.x - h.x) / (best || 1);
      const dz = (to.z - h.z) / (best || 1);
      if (to.charm) {
        // Nazar boncuğu: hediye geri teper
        to.charm = false;
        to.safe = B.safe;
        h.stun = B.stun;
        h.vx -= dx * 14;
        h.vz -= dz * 14;
        ev.push({ type: 'blocked', gift: g, from: h.id, to: to.id });
        continue;
      }
      g.holder = to.id;
      g.from = { id: h.id, at: this.time };
      h.safe = B.safe;
      to.stun = B.stun;
      to.dash = 0;
      to.dashCd = Math.min(to.dashCd, B.stun);
      to.vx += dx * 7;
      to.vz += dz * 7;
      ev.push({ type: 'pass', gift: g, from: h.id, to: to.id });
    }
  }

  private boom(g: Gift, h: SimPlayer, ev: SimEvent[]) {
    this.gifts.splice(this.gifts.indexOf(g), 1);
    if (!this.gifts.length) this.wait = B.pause;
    h.out = true;
    h.outTime = this.time;
    for (const p of this.players) {
      const d = Math.hypot(p.x - h.x, p.z - h.z);
      if (p === h || p.out || d > B.blastRadius) continue;
      const k = (1 - d / B.blastRadius) * B.blastForce;
      p.vx += ((p.x - h.x) / (d || 1)) * k;
      p.vz += ((p.z - h.z) / (d || 1)) * k;
    }
    const late = g.from && this.time - g.from.at < 1.8 ? g.from.id : null;
    ev.push({ type: 'boom', gift: g, id: h.id, late });
  }

  /**
   * Karanlıkta hediyeler başkasına ışınlanır; yeni sahibine kaçacak vakit kalsın diye fitil en az minFuse olur.
   * Kimin elindeyken kime gittiğini döndürür.
   */
  teleport(minFuse: number): { gift: Gift; from: string; to: string }[] {
    const free = this.rng.shuffle(this.alive().filter((p) => !this.gifts.some((g) => g.holder === p.id)));
    const moved: { gift: Gift; from: string; to: string }[] = [];
    for (const g of this.gifts) {
      const to = g.drop <= 0 && free.pop();
      if (!to) continue;
      moved.push({ gift: g, from: g.holder, to: to.id });
      g.holder = to.id;
      g.from = null;
      g.fuse = Math.max(g.fuse, minFuse);
      g.total = Math.max(g.total, g.fuse);
    }
    return moved;
  }

  private move(p: SimPlayer, dt: number, s: Steer) {
    for (const k of ['dash', 'dashCd', 'stun', 'safe', 'coffee'] as const) p[k] = Math.max(0, p[k] - dt);
    if (p.coffee > 0) p.dashCd = Math.min(p.dashCd, B.coffeeDashCooldown);
    const len = Math.hypot(s.x, s.z);
    const mag = p.stun > 0 ? 0 : Math.min(1, len);
    if (mag > 0.05) {
      const diff = Math.atan2(s.x, s.z) - p.face;
      p.face += Math.atan2(Math.sin(diff), Math.cos(diff)) * Math.min(1, dt * 14);
    }
    let vx = 0;
    let vz = 0;
    if (p.dash > 0) {
      vx = Math.sin(p.face) * B.dashSpeed;
      vz = Math.cos(p.face) * B.dashSpeed;
    } else if (mag > 0.05) {
      const v = (this.giftOf(p.id) ? B.holderSpeed : B.speed) * (p.coffee > 0 ? B.coffeeSpeed : 1) * mag;
      vx = (s.x / len) * v;
      vz = (s.z / len) * v;
    }
    p.mag = p.dash > 0 ? 1 : mag;
    const f = Math.exp(-B.friction * dt);
    p.vx *= f;
    p.vz *= f;
    // Buzda yön ve hız yavaş değişir; atılma hemen tutar
    const grip = this.map.slip && p.dash <= 0 ? 1 - Math.exp(-this.map.slip * dt) : 1;
    p.sx += (vx - p.sx) * grip;
    p.sz += (vz - p.sz) * grip;
    p.x += (p.sx + p.vx) * dt;
    p.z += (p.sz + p.vz) * dt;
    // Çarpınca hem yürüyüşün hem savrulmanın o yöndeki kısmı biter: buzda ne duvara yapışır ne de geri seker
    this.clear(p, (nx, nz) => {
      const s = Math.min(0, p.sx * nx + p.sz * nz);
      p.sx -= s * nx;
      p.sz -= s * nz;
      const v = Math.min(0, p.vx * nx + p.vz * nz);
      p.vx -= v * nx;
      p.vz -= v * nz;
    });
  }

  /** Mobilyanın ve duvarın dışına. hit: çarpılan yüzeyin dışarı bakan yönü */
  private clear(p: { x: number; z: number }, hit?: (nx: number, nz: number) => void) {
    for (const o of this.obstacles) {
      const dx = p.x - o.x;
      const dz = p.z - o.z;
      const d = Math.hypot(dx, dz);
      const min = o.r + B.radius;
      if (d >= min) continue;
      const nx = d > 1e-3 ? dx / d : 1;
      const nz = d > 1e-3 ? dz / d : 0;
      p.x = o.x + nx * min;
      p.z = o.z + nz * min;
      hit?.(nx, nz);
    }
    if (Math.abs(p.x) > B.halfX) hit?.(-Math.sign(p.x), 0);
    if (Math.abs(p.z) > B.halfZ) hit?.(0, -Math.sign(p.z));
    p.x = Math.max(-B.halfX, Math.min(B.halfX, p.x));
    p.z = Math.max(-B.halfZ, Math.min(B.halfZ, p.z));
  }

  private separate() {
    const list = this.alive();
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i]!;
        const b = list[j]!;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d >= B.radius * 2 || d < 1e-4) continue;
        const k = (B.radius * 2 - d) / 2 / d;
        a.x -= dx * k;
        a.z -= dz * k;
        b.x += dx * k;
        b.z += dz * k;
        this.clear(a);
        this.clear(b);
      }
    }
  }

  private stepItems(dt: number, ev: SimEvent[]) {
    for (const it of [...this.items]) {
      it.t -= dt;
      const p = this.players.find((q) => !q.out && Math.hypot(q.x - it.x, q.z - it.z) < B.itemRadius);
      if (p) {
        if (it.kind === 'coffee') p.coffee = B.coffeeTime;
        else p.charm = true;
        ev.push({ type: 'item', id: p.id, kind: it.kind });
      }
      if (p || it.t <= 0) this.items.splice(this.items.indexOf(it), 1);
    }
    this.nextItem -= dt;
    if (this.nextItem > 0 || this.items.length >= B.itemMax) return;
    this.nextItem = this.rng.range(...B.itemEvery);
    const at = { x: this.rng.range(-B.halfX + 2, B.halfX - 2), z: this.rng.range(-B.halfZ + 1.5, B.halfZ - 1.5) };
    this.clear(at);
    // Son ikide nazar yok: düello uzamasın
    const kind: ItemKind = this.alive().length > 2 && this.rng.next() < 0.45 ? 'charm' : 'coffee';
    this.items.push({ id: ++this.seq, kind, ...at, t: B.itemLife });
  }

  /** Kalanlar birinci; elenenler geç elenenden erkene */
  ranking(): string[][] {
    const alive = this.alive().map((p) => p.id);
    const out = alive.length ? [alive] : [];
    let prev = -1;
    for (const p of this.players.filter((q) => q.out).sort((a, b) => b.outTime - a.outTime)) {
      if (prev >= 0 && prev - p.outTime < 0.02) out[out.length - 1]!.push(p.id);
      else out.push([p.id]);
      prev = p.outTime;
    }
    return out;
  }

  /** Geliştirme: sahte telefonların yönü. Elinde hediye olan en yakına koşar, ötekiler kaçar. */
  botSteer(id: string, wander: number): { steer: Steer; dash: boolean } {
    const p = this.get(id)!;
    const mine = this.giftOf(id);
    let x = Math.sin(wander) * 0.5;
    let z = Math.cos(wander) * 0.5;
    let dash = false;
    if (mine) {
      let best = Infinity;
      for (const o of this.players) {
        if (o === p || o.out || o.safe > 0 || this.gifts.some((g) => g.holder === o.id)) continue;
        const d = Math.hypot(o.x - p.x, o.z - p.z);
        if (d < best) {
          best = d;
          x = (o.x - p.x) / (d || 1);
          z = (o.z - p.z) / (d || 1);
        }
      }
      dash = best < 6;
    } else {
      for (const g of this.gifts) {
        const h = this.get(g.holder)!;
        const d = Math.hypot(h.x - p.x, h.z - p.z);
        if (h === p || d > 9) continue;
        x += ((p.x - h.x) / (d || 1)) * (9 / (d + 1));
        z += ((p.z - h.z) / (d || 1)) * (9 / (d + 1));
        dash ||= d < 4 && h.stun <= 0;
      }
      for (const it of this.items) {
        const d = Math.hypot(it.x - p.x, it.z - p.z);
        if (d < 7) {
          x += (it.x - p.x) / (d || 1);
          z += (it.z - p.z) / (d || 1);
        }
      }
      // Duvara sıkışma
      if (Math.abs(p.x) > B.halfX - 3) x -= Math.sign(p.x) * 1.6;
      if (Math.abs(p.z) > B.halfZ - 2.5) z -= Math.sign(p.z) * 1.6;
    }
    // Mobilyanın çevresinden dolan
    for (const o of this.obstacles) {
      const dx = p.x - o.x;
      const dz = p.z - o.z;
      const d = Math.hypot(dx, dz);
      if (d > o.r + 2.4 || x * dx + z * dz >= 0) continue;
      const side = x * dz - z * dx > 0 ? 1 : -1;
      x += (dx / d) * 0.6 + (dz / d) * side * 1.2;
      z += (dz / d) * 0.6 - (dx / d) * side * 1.2;
    }
    const l = Math.hypot(x, z) || 1;
    return { steer: { x: x / l, z: z / l }, dash };
  }
}
