import * as THREE from 'three';
import { avatarSvg } from '../../../shared/avatar';
import { Character, sharedResources, spreadLabels } from '../../../shared/characters';
import { emptyInput, type PlayerInfo, type PlayerInput } from '../../../shared/protocol';
import { makeRng, type Rng } from '../../../shared/rng';
import { disposeTree } from '../../../shared/world';
import { escapeHtml } from '../../board';
import { Bursts, HintThrottle, Shake } from '../../fx';
import type { SceneView } from '../../stage';
import type { GameContext, MiniGame, MiniGameResult } from '../types';
import { buildDugun } from './dugun';
import { buildPist } from './pist';
import type { Place, PlaceBuilder } from './place';
import { giftModel, ITEMS, itemModel, shieldModel } from './props';
import { buildSalon } from './salon';
import { B, GiftSim, MAPS, type Gift, type MapId, type Item, type SimEvent, type SimPlayer } from './sim';

export const META = {
  id: 'gift-bomb',
  title: 'Hediye Bomba',
  rule: 'Hediye elinde patlamadan birine değ, ona geçir; son kalan kazanır.',
  icon: '🎁',
  tags: ['Sabit kamera', 'Kovalamaca'],
};

/** TV'den okunsun: karakterler çarpışma yarıçapından büyük çizilir */
const CHAR_SCALE = 1.5;
/** Başın üstünde tutulan hediyenin merkezi */
const HOLD_Y = 5.1;
const CONFETTI = ['#ff6fb5', '#5cd6f7', '#ffdc85', '#8ff0c4', '#ffffff'];
/** Işıklar turda bir kez söner: red sn hediyenin kırmızı ışığı görünür, sonra ışınlanır ve black sn hiçbir şey görünmez */
const DARK = { from: [8, 17] as const, red: 1.8, black: 3 };
/** Karanlıkta kalan ışık: karakterler ancak belli belirsiz */
const DARK_LEVEL = 0.007;
const PLACES: Record<MapId, PlaceBuilder> = { salon: buildSalon, pist: buildPist, dugun: buildDugun };

interface View {
  info: PlayerInfo;
  char: Character;
  input: PlayerInput;
  prev: boolean;
  /** Nazar boncuğu varken görünen baloncuk */
  shield: ReturnType<typeof shieldModel>;
  /** Patlayınca havaya uçuş */
  fly: { t: number; vx: number; vz: number } | null;
}

interface GiftView {
  gift: Gift;
  model: ReturnType<typeof giftModel>;
  ring: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  /** Bir sonraki tık (0..1) ve tıkta yanıp sönen parlama */
  beat: number;
  flash: number;
}

interface Wave { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; t: number; size: number; life: number; fade: number }

/** Karakterlerin kendi hafif parlaklığı da karanlıkta kısılır. Malzemeler bütün oyunlarla ortak: sonunda 1'e döner */
function glowCharacters(k: number) {
  for (const r of sharedResources()) if (r instanceof THREE.MeshStandardMaterial) r.emissiveIntensity = k;
}

export class GiftBomb implements MiniGame {
  id = META.id;
  title = META.title;
  rule = META.rule;
  controlsLegend = [
    '*Telefonun kırmızı yanarsa hediye sende:* birine değ, kurtul',
    'Çubukla koş, [ATIL] kısa hamle',
    `☕ Kahve: ${B.coffeeTime} saniye *çok hızlısın*`,
    '🧿 Nazar boncuğu: hediyeyi *bir kez geri çevirir*',
  ];
  layout = {
    stick: true,
    buttons: [{ id: 'dash', label: 'ATIL', side: 'right' as const, color: '#ff6fb5' }],
  };

  private ctx!: GameContext;
  private rng!: Rng;
  private sim!: GiftSim;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 16 / 9, 1, 300);
  /** Uzaktan ve dar açıyla: salonun kenarları dik durur, yamulmaz */
  private camBase = new THREE.Vector3(0, 42.3, 30.7);
  private place!: Place;
  private view!: SceneView;
  private views = new Map<string, View>();
  private gifts = new Map<number, GiftView>();
  private lateClip = false;
  private items = new Map<number, { item: Item; group: THREE.Group }>();
  private waves: Wave[] = [];
  private bursts = new Bursts(0.6, 16);
  private shake = new Shake();
  private hints = new HintThrottle(0.8);
  private phase: 'ready' | 'countdown' | 'play' | 'done' = 'ready';
  private countdown = 3;
  private lastCount = -1;
  private darkAt = 0;
  /** Karanlığın bitmesine kalan (0: ışıklar açık) */
  private dark = 0;
  /** Bu karanlıkta hediye ışınlandı mı */
  private warped = false;
  private lit = 1;
  private lastTwo = false;
  private won = false;
  private hud!: { root: HTMLElement; timer: HTMLElement; list: HTMLElement; count: HTMLElement; callout: HTMLElement };
  private hudT = 0;
  private fitKey = '';
  private fitZoom = 1;
  private calloutT = 0;

  isAvailable(ctx: Pick<GameContext, 'players'>) {
    return ctx.players.length >= 2;
  }

  async init(ctx: GameContext) {
    this.ctx = ctx;
    this.rng = makeRng(ctx.seed);
    const map = MAPS[((ctx.round ?? 1) - 1) % MAPS.length]!;
    this.sim = new GiftSim(ctx.players.map((p) => p.id), this.rng, map);
    this.darkAt = this.rng.range(DARK.from[0], DARK.from[1]);
    this.place = PLACES[map.id](this.scene, this.sim.obstacles, this.rng.int(0, 2));
    this.scene.add(this.bursts.points);
    for (const info of ctx.players) {
      const char = new Character(info);
      char.root.scale.setScalar(CHAR_SCALE);
      const shield = shieldModel();
      this.scene.add(char.root, shield);
      this.views.set(info.id, { info, char, input: emptyInput(), prev: false, shield, fly: null });
    }
    this.camera.position.copy(this.camBase);
    this.camera.lookAt(0, 0, -0.9);
    this.buildHud();
    this.draw(0);
    this.updateHud(0, true);
    this.view = { scene: this.scene, camera: this.camera, zoom: this.fit(), actors: () => this.sim.alive() };
    ctx.stage.show(this.view);
    for (const p of ctx.players) ctx.setHint(p.id, 'Hediye sende değilse kaç!');
  }

  start() {
    this.phase = 'countdown';
    this.callout(`${this.sim.map.name}: ${this.sim.map.tip}`, 3.4);
  }

  onInput(playerId: string, input: PlayerInput) {
    const v = this.views.get(playerId);
    if (!v) return;
    v.input = input;
    const down = input.buttons.dash === true;
    if (down && !v.prev && this.phase === 'play' && this.sim.dash(playerId)) {
      const p = this.sim.get(playerId)!;
      this.ctx.sfx.whoosh();
      if (!this.dark) this.bursts.emit(new THREE.Vector3(p.x, 0.5, p.z), '#ffffff', 10, 5);
    }
    v.prev = down;
  }

  update(dt: number) {
    if (this.phase === 'countdown') {
      this.countdown -= dt;
      const n = Math.ceil(this.countdown);
      if (n !== this.lastCount) {
        this.lastCount = n;
        if (n > 0) {
          this.ctx.sfx.beep();
          this.hud.count.innerHTML = `<span>${n}</span>`;
        } else {
          this.ctx.sfx.go();
          this.hud.count.innerHTML = '<span>KAÇ!</span>';
          this.phase = 'play';
          setTimeout(() => (this.hud.count.innerHTML = ''), 700);
        }
      }
    } else if (this.phase === 'play') {
      for (const e of this.sim.step(dt, (id) => this.steer(id))) this.onEvent(e);
      this.tickGifts(dt);
      this.updateDark(dt);
      this.phones();
      const alive = this.sim.alive();
      if (alive.length === 2 && this.views.size > 2 && !this.lastTwo) {
        this.lastTwo = true;
        this.callout('Son iki kişi!');
        this.ctx.emit('son-iki', undefined, 'Son iki kişi kaldı');
      }
      if (alive.length === 1 && !this.won) this.celebrate(alive[0]!);
      if (this.sim.done) this.phase = 'done';
    }
    this.place.tick?.(dt);
    this.bursts.update(dt);
    this.draw(dt);
    this.camera.position.copy(this.camBase);
    this.shake.apply(this.camera, dt);
    this.updateHud(dt);
  }

  isFinished() {
    return this.phase === 'done';
  }

  getResult(): MiniGameResult {
    const ranking = this.sim.ranking();
    const performance: Record<string, number> = {};
    for (const p of this.sim.players) performance[p.id] = p.out ? Math.round((p.outTime / Math.max(1, this.sim.time)) * 95) : 100;
    return { ranking, performance };
  }

  dispose() {
    glowCharacters(1);
    for (const v of this.views.values()) v.char.dispose();
    disposeTree(this.scene, sharedResources());
    this.bursts.dispose();
    this.scene.clear();
    this.hud?.root.remove();
    this.ctx?.stage.show(null);
  }

  devAutopilot(playerId: string): PlayerInput {
    if (this.phase !== 'play' || this.sim.get(playerId)?.out !== false) return emptyInput();
    const { steer, dash } = this.sim.botSteer(playerId, this.sim.time * 0.7 + playerId.length + playerId.charCodeAt(playerId.length - 1));
    return { stick: { x: steer.x, y: -steer.z }, buttons: { dash: dash && this.rng.next() < 0.04 } };
  }

  // ------------------------------------------------------------ olaylar
  private steer(id: string) {
    const v = this.views.get(id)!;
    if (!v.info.fake && !this.ctx.isConnected(id)) return { x: 0, z: 0 };
    return { x: v.input.stick.x, z: -v.input.stick.y };
  }

  private name(id: string) {
    return this.views.get(id)?.info.name ?? '?';
  }

  private onEvent(e: SimEvent) {
    const sfx = this.ctx.sfx;
    switch (e.type) {
      case 'wave': {
        for (const g of e.gifts) this.addGift(g);
        const names = e.gifts.map((g) => this.name(g.holder));
        this.callout(names.length > 1 ? `${names.slice(0, -1).join(', ')} ve ${names.at(-1)} hediye alıyor!` : `${names[0]} hediye alıyor!`);
        sfx.whoosh();
        break;
      }
      case 'land':
        sfx.bump();
        this.shake.shake(0.15);
        break;
      case 'pass': {
        const to = this.sim.get(e.to)!;
        if (!this.dark) this.bursts.emit(new THREE.Vector3(to.x, 3, to.z), '#ffdc85', 14, 7);
        sfx.throwIt();
        break;
      }
      case 'blocked': {
        const to = this.sim.get(e.to)!;
        if (!this.dark) this.bursts.emit(new THREE.Vector3(to.x, 2.5, to.z), '#7fd4ff', 34, 10);
        sfx.power();
        this.callout(`Nazar boncuğu ${this.name(e.to)} için kırıldı!`);
        this.ctx.emit('nazar', e.to, `Nazar boncuğu ${this.name(e.to)} için kırıldı`);
        break;
      }
      case 'item': {
        sfx.pickup();
        const coffee = e.kind === 'coffee';
        if (!this.dark) {
          const p = this.sim.get(e.id)!;
          this.wave(p.x, p.z, ITEMS[e.kind].color, 4, 0.45, 0.9);
          this.callout(`${ITEMS[e.kind].icon} ${this.name(e.id)} ${coffee ? 'kahve içti: çok hızlı!' : 'nazar boncuğu taktı: bir kez korunur'}`);
        }
        this.ctx.setHint(e.id, coffee ? '☕ Kahve: çok hızlısın!' : '🧿 Nazar boncuğu seni bir kez korur');
        break;
      }
      case 'boom':
        this.boom(e);
        break;
      default:
        break;
    }
  }

  private boom(e: Extract<SimEvent, { type: 'boom' }>) {
    const p = this.sim.get(e.id)!;
    const v = this.views.get(e.id)!;
    const at = new THREE.Vector3(p.x, 3, p.z);
    CONFETTI.forEach((c) => this.bursts.emit(at, c, 36, 17));
    this.wave(p.x, p.z, '#fff3cf', B.blastRadius, 0.45, 0.9);
    this.wave(p.x, p.z, '#1a1024', 3, 6, 0.5, true);
    this.shake.shake(1.1);
    const sfx = this.ctx.sfx;
    sfx.noise(0.9, 0.7, 320);
    sfx.tone(120, 0.7, 'sawtooth', 0.35, 28);
    sfx.finish();
    const g = this.gifts.get(e.gift.id);
    if (g) this.dropGift(g);
    const a = this.rng.range(0, Math.PI * 2);
    v.fly = { t: 0, vx: Math.sin(a) * 6, vz: -4 - Math.abs(Math.cos(a)) * 5 };
    this.callout(e.late ? `${this.name(e.late)} son anda verdi, ${this.name(e.id)} patladı!` : `${this.name(e.id)} patladı!`);
    // Son ikiye indiren patlamada son-iki klibi çalar; turu bitirende klip yok (ara tablo gelirken kesilirdi)
    if (this.sim.alive().length > 2) {
      // Son anda verme turda bir kez kendi klibini alır: patlamaların çoğu öyle, köşe hep onunla dolmasın
      const late = this.lateClip ? null : e.late;
      if (late) this.lateClip = true;
      if (late) this.ctx.emit('birini-dusurme', late, `${this.name(late)} son anda verdi, ${this.name(e.id)} patladı`);
      else this.ctx.emit('bomba-patladi', e.id, `Hediye elinde patladı: ${this.name(e.id)}`);
    }
    this.ctx.markDone(e.id, `Patladın! ${this.sim.alive().length + 1}. oldun`);
  }

  private celebrate(p: SimPlayer) {
    this.won = true;
    this.views.get(p.id)!.char.cheer = true;
    CONFETTI.forEach((c, i) => setTimeout(() => this.bursts.emit(new THREE.Vector3(p.x, 5, p.z), c, 26, 11), i * 160));
    this.callout(`${this.name(p.id)} kurtuldu!`);
  }

  /**
   * Işıklar söner: zifiri karanlık, isimler ve listedeki 🎁 gizli. Önce yalnız hediyenin kırmızı ışığı titrer,
   * sonra o da söner ve hediye başkasına ışınlanır; kimde olduğunu ışıklar gelene dek yalnız onun telefonu bilir.
   */
  private updateDark(dt: number) {
    const landed = this.sim.gifts.length > 0 && this.sim.gifts.every((g) => g.drop <= 0 && g.fuse > DARK.red + 0.6);
    if (this.dark > 0) {
      this.dark = Math.max(0, this.dark - dt);
      if (!this.warped && this.dark <= DARK.black) this.warp();
      if (this.dark === 0) this.lightsOn();
    } else if (this.darkAt && this.sim.time >= this.darkAt && landed && this.sim.alive().length > this.sim.gifts.length) {
      this.darkAt = 0;
      this.dark = DARK.red + DARK.black;
      this.ctx.sfx.zap();
      this.callout('Işıklar söndü!', 2.2, true);
      this.ctx.emit('kacin', undefined, 'Işıklar söndü, kaçın!');
    }
    const on = this.dark <= 0;
    this.lit += ((on ? 1 : DARK_LEVEL) - this.lit) * Math.min(1, dt * (on ? 7 : 16));
    this.place.power(this.lit);
    glowCharacters(0.25 + 0.75 * this.lit);
    // Kırmızı ışık: bozuk lamba gibi titrer
    const flicker = 0.55 + 0.45 * Math.sin(this.sim.time * 31) * Math.sin(this.sim.time * 13);
    this.place.glow.intensity = !on && !this.warped ? 34 * flicker : 0;
    for (const v of this.views.values()) v.char.setLabelVisible(on && !v.fly);
  }

  private warp() {
    this.warped = true;
    if (this.sim.teleport(DARK.black + 2.5).length) this.callout('Hediye el değiştirdi! Kimde?');
    this.ctx.sfx.whoosh();
    this.ctx.sfx.tone(240, 0.5, 'sine', 0.25, 980);
  }

  private lightsOn() {
    this.warped = false;
    this.ctx.sfx.beep();
    const who = this.sim.gifts.map((g) => this.name(g.holder));
    if (who.length) this.callout(`Hediye ${who.length > 1 ? `${who.slice(0, -1).join(', ')} ve ${who.at(-1)}` : who[0]} elinde!`);
    for (const g of this.sim.gifts) {
      const h = this.sim.get(g.holder)!;
      this.wave(h.x, h.z, '#ff3f5e', 5, 0.5, 0.9);
    }
  }

  /** Telefonlar: hediyeyi tutan kırmızı alarm görür, ötekiler kaç kişi kaldığını */
  private phones() {
    const n = this.sim.alive().length;
    for (const p of this.sim.players) {
      if (p.out) continue;
      const mine = this.sim.gifts.some((g) => g.holder === p.id);
      this.ctx.setAlarm?.(p.id, mine ? 'HEDİYE SENDE! Birine değ!' : null);
      const have = `${this.dark ? 'Karanlık! · ' : ''}${p.charm ? '🧿 Nazar seni bir kez korur · ' : ''}${p.coffee > 0 ? '☕ Çok hızlısın! · ' : ''}`;
      this.hints.maybe(p.id, `${have}${mine ? 'Yakala!' : 'Kaç!'} · ${n} kişi kaldı`, (t) => this.ctx.setHint(p.id, t));
    }
  }

  // ------------------------------------------------------------ çizim
  private addGift(gift: Gift) {
    const model = giftModel();
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.7, 2.15, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff3f5e', transparent: true, depthWrite: false }));
    const p = this.sim.get(gift.holder)!;
    model.group.position.set(p.x, 26, p.z);
    this.scene.add(model.group, ring);
    this.gifts.set(gift.id, { gift, model, ring, beat: 0, flash: 0 });
  }

  private dropGift(g: GiftView) {
    for (const o of [g.model.group, g.ring]) {
      o.removeFromParent();
      disposeTree(o);
    }
    this.gifts.delete(g.gift.id);
  }

  /** Fitil kısaldıkça sıklaşan tık; ses yalnız en acil hediyeden gelir */
  private tickGifts(dt: number) {
    const urgent = Math.min(...[...this.gifts.values()].filter((g) => g.gift.drop <= 0).map((g) => g.gift.fuse / g.gift.total));
    for (const g of this.gifts.values()) {
      g.flash = Math.max(0, g.flash - dt * 6);
      if (g.gift.drop > 0) continue;
      const left = Math.max(0, g.gift.fuse / g.gift.total);
      g.beat += dt / (0.1 + 0.75 * left);
      if (g.beat < 1) continue;
      g.beat = 0;
      g.flash = 1;
      if (left <= urgent + 1e-6) this.ctx.sfx.tone(880 + (1 - left) * 900, 0.05, 'square', 0.1);
    }
  }

  private wave(x: number, z: number, color: string, size: number, life: number, fade: number, disc = false) {
    const geo = (disc ? new THREE.CircleGeometry(1, 36) : new THREE.RingGeometry(0.72, 1, 48)).rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false }));
    mesh.position.set(x, disc ? 0.05 : 0.4, z);
    this.scene.add(mesh);
    this.waves.push({ mesh, t: 0, size, life, fade });
  }

  private draw(dt: number) {
    const t = performance.now() / 1000;
    for (const p of this.sim.players) this.placePlayer(p, dt);
    const holding = new Set([...this.gifts.values()].filter((g) => g.gift.drop <= 0).map((g) => this.views.get(g.gift.holder)!.char));
    spreadLabels([...this.views.values()].filter((v) => !v.fly).map((v) => v.char), this.camera, dt, (c) => (holding.has(c) ? 4.7 : 3.2));

    let near: GiftView | null = null;
    for (const g of this.gifts.values()) {
      const h = this.sim.get(g.gift.holder)!;
      const { group, mats, spark } = g.model;
      const falling = g.gift.drop > 0;
      const y = falling ? HOLD_Y + (g.gift.drop / B.dropTime) ** 2 * 20 : HOLD_Y + (h.mag > 0.1 ? Math.sin(t * 16) * 0.12 : 0);
      // Elden ele geçerken uçar, ışınlanmaz
      const k = falling ? 1 : 1 - Math.exp(-dt * 16);
      const pos = group.position;
      const gap = Math.hypot(h.x - pos.x, h.z - pos.z);
      pos.set(pos.x + (h.x - pos.x) * k, y + Math.min(1.4, gap * 0.4), pos.z + (h.z - pos.z) * k);
      const left = Math.max(0, g.gift.fuse / g.gift.total);
      group.scale.setScalar(1 + (1 - left) * 0.35 + g.flash * 0.16);
      group.rotation.y = falling ? t * 5 : Math.sin(t * 3) * 0.15 + (left < 0.3 ? Math.sin(t * 45) * 0.08 : 0);
      for (const m of mats) m.emissive?.setRGB(g.flash * 0.9, g.flash * 0.35, g.flash * 0.1);
      spark.scale.setScalar(1.3 + Math.random() * 0.9);
      g.ring.position.set(h.x, 0.12, h.z);
      g.ring.scale.setScalar(1 + g.flash * 0.18 + (falling ? (g.gift.drop / B.dropTime) * 1.5 : 0));
      g.ring.material.opacity = 0.65 + g.flash * 0.35;
      // Karanlıkta halka yok; ışınlandıktan sonra hediyenin kendisi de görünmez
      g.ring.visible = !this.dark;
      group.visible = !this.warped;
      if (!near || g.gift.fuse < near.gift.fuse) near = g;
    }
    if (near) this.place.glow.position.set(near.model.group.position.x, 5, near.model.group.position.z + 1);

    this.placeItems(t);
    this.waves = this.waves.filter((w) => {
      w.t += dt;
      const k = Math.min(1, w.t / w.life);
      w.mesh.scale.setScalar(Math.max(0.01, w.size * Math.min(1, w.t / Math.min(0.45, w.life))));
      w.mesh.material.opacity = w.fade * (1 - k);
      if (k < 1) return true;
      w.mesh.removeFromParent();
      disposeTree(w.mesh);
      return false;
    });
  }

  private placePlayer(p: SimPlayer, dt: number) {
    const v = this.views.get(p.id)!;
    const root = v.char.root;
    // Karanlıkta görünmez: yer belli etmesin
    v.shield.visible = p.charm && !v.fly && !this.dark;
    v.shield.position.set(p.x, 1.9, p.z);
    v.shield.scale.setScalar(1 + Math.sin(performance.now() / 160) * 0.04);
    if (v.fly) {
      // Tavana doğru dönerek uçar
      v.fly.t += dt;
      const f = v.fly.t;
      root.position.set(p.x + v.fly.vx * f, 34 * f - 9 * f * f, p.z + v.fly.vz * f);
      root.rotation.set(f * 9, p.face, f * 6);
      root.visible = f < 1.5;
      v.char.shocked = true;
      v.char.setLabelVisible(false);
      v.char.animate(dt, 1, true);
      return;
    }
    const mine = this.sim.gifts.find((g) => g.holder === p.id && g.drop <= 0);
    root.position.set(p.x, 0, p.z);
    root.rotation.y = p.face;
    // Sersemken sağa sola sallanır; atılırken öne yatar
    root.rotation.z = p.stun > 0 ? Math.sin(performance.now() / 45) * 0.13 : 0;
    v.char.rig.rotation.x = p.dash > 0 ? 0.45 : p.coffee > 0 && p.mag > 0.1 ? 0.24 : 0;
    v.char.shocked = p.stun > 0 || (!!mine && mine.fuse / mine.total < 0.35);
    v.char.cheer = !!mine || (this.won && !p.out);
    v.char.setConnected(v.info.fake || this.ctx.isConnected(p.id));
    v.char.animate(dt, p.mag);
    if (this.dark) return; // parçacıklar karanlıkta yer belli etmesin
    if (dt && p.coffee > 0 && p.mag > 0.1) this.bursts.emit(new THREE.Vector3(p.x, 0.7, p.z), '#ffdc85', Math.random() < dt * 70 ? 3 : 0, 2.5);
  }

  private placeItems(t: number) {
    const live = new Set(this.sim.items.map((i) => i.id));
    for (const [id, it] of this.items) {
      if (live.has(id)) continue;
      it.group.removeFromParent();
      disposeTree(it.group);
      this.items.delete(id);
    }
    for (const item of this.sim.items) {
      let it = this.items.get(item.id);
      if (!it) {
        it = { item, group: itemModel(item.kind) };
        this.scene.add(it.group);
        this.items.set(item.id, it);
      }
      it.group.position.set(item.x, 0.5 + Math.sin(t * 4) * 0.2, item.z);
      it.group.rotation.y = Math.sin(t * 1.6) * 0.9;
      // Gelişi ve gidişi belli olsun
      const k = Math.min(1, (B.itemLife - item.t) * 4, item.t < 2 && Math.floor(item.t * 6) % 2 ? 0.75 : 1);
      it.group.scale.setScalar(Math.max(0.01, k * 1.15));
    }
  }

  // ------------------------------------------------------------ HUD
  private buildHud() {
    const root = document.createElement('div');
    root.className = 'race-hud gift-hud';
    root.innerHTML = '<div class="timer"></div><div class="pos"></div><div class="count"></div><div class="callout"></div>';
    this.ctx.hud.append(root);
    const q = (c: string) => root.querySelector<HTMLElement>(c)!;
    this.hud = { root, timer: q('.timer'), list: q('.pos'), count: q('.count'), callout: q('.callout') };
    this.hud.callout.style.display = 'none';
  }

  /**
   * Salon ekranın ortasında, simetrik durur; soldaki liste yan duvarın üstüne gelir. Oyun alanının sol kenarı listeye değecekse
   * salon ortadan küçülür: köşede kimse listenin altında kalmaz. (Eskiden sağa kaydırılıyordu, kamera yamuk duruyordu.)
   */
  private fit(): number {
    const list = this.hud.list.getBoundingClientRect();
    const W = window.innerWidth;
    const H = window.innerHeight;
    const key = `${Math.round(list.right)},${Math.round(list.bottom)},${W},${H}`;
    if (key === this.fitKey) return this.fitZoom;
    this.fitKey = key;
    const cam = this.camera.clone();
    cam.aspect = W / H;
    cam.updateProjectionMatrix();
    cam.position.copy(this.camBase);
    cam.updateMatrixWorld();
    // Oyun alanının sol kenarı (karakter payıyla): arka ve ön köşe, ekranda -1..1
    const back = new THREE.Vector3(-B.halfX - 1, 0, -B.halfZ - 1).project(cam);
    const front = new THREE.Vector3(-B.halfX - 1, 0, B.halfZ + 1).project(cam);
    const x = (list.right / W) * 2 - 1;
    const y = 1 - (list.bottom / H) * 2;
    const m = (back.x - front.x) / (back.y - front.y);
    const k = (x - m * y) / (front.x - m * front.y);
    // Liste ön köşeden de aşağı iniyorsa yalnız o köşe sayılır
    this.fitZoom = Math.max(0.6, Math.min(1, y / k < front.y ? x / front.x : k));
    return this.fitZoom;
  }

  private callout(text: string, seconds = 2.2, big = false) {
    this.hud.callout.classList.toggle('big', big);
    this.hud.callout.textContent = text;
    this.hud.callout.style.display = 'block';
    this.calloutT = seconds;
  }

  private updateHud(dt: number, force = false) {
    this.calloutT -= dt;
    if (this.calloutT <= 0) this.hud.callout.style.display = 'none';
    this.hudT -= dt;
    if (this.hudT > 0 && !force) return;
    this.hudT = 0.15;
    if (this.view) this.view.zoom = this.fit();
    const alive = this.sim.alive().length;
    this.hud.timer.textContent = `${alive} kişi kaldı`;
    this.hud.timer.classList.toggle('warn', alive === 2);
    this.hud.list.innerHTML = [...this.sim.players]
      .sort((a, b) => Number(a.out) - Number(b.out) || b.outTime - a.outTime)
      .map((p) => {
        const hot = !this.dark && this.sim.gifts.some((g) => g.holder === p.id);
        const it = p.out ? '💥' : this.dark ? '' : `${hot ? '🎁' : ''}${p.charm ? '🧿' : ''}${p.coffee > 0 ? '☕' : ''}`;
        return `<div class="${p.out ? 'gone' : hot ? 'hot' : ''}">${avatarSvg(this.views.get(p.id)!.info)}<span>${escapeHtml(this.name(p.id))}</span><span class="it">${it}</span></div>`;
      })
      .join('');
  }
}
