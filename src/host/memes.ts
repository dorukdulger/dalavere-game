import { IMAGE_SECONDS, INSTANT_SITUATIONS, MAX_CLIP_SECONDS, MAX_IMAGE_SECONDS, MAX_INSTANT_SECONDS, isMusicSituation, isPlayedSituation } from '../shared/memes';
import { chooseSpot, cornerBox, hides, type Actor, type Block, type Spot } from './corner-spot';
import { musicEnabled } from './settings';
import { History } from './history';
import type { Sfx } from './sfx';

/** seconds: görselin ekranda kalma süresi (memes.txt aralığından) */
interface Clip { name: string; url: string; kind: 'video' | 'image'; test: boolean; title?: string; thumb?: string; seconds?: number }

/** Meme Kartları için: kütüphanedeki bir klip */
export interface MediaClip { situation: string; name: string; url: string; kind: 'video' | 'image'; title: string; thumb?: string; seconds?: number }

/** Tam ekran klibin üstündeki etiket: neyi anlatıyor (biten oyun ya da genel sıralama). gameId: oyunun rengi */
export interface ClipScope { text: string; gameId?: string }

const MUSIC_VOLUME = 0.55;
interface Library { real: Record<string, Omit<Clip, 'test'>[]>; test: Record<string, Omit<Clip, 'test'>[]>; sources?: string[]; favorites?: string[] }

/**
 * Anlık (köşe) memeler arası en az süre (sn).
 * Kullanıcı kararı (Aralık 20): klipler çoğalınca büyüsü kaçıyordu → 10'dan 45'e; (Aralık 22) az geldi ve geç çalıyordu → 10 (oyun başına sınır: flow.ts).
 */
const INSTANT_GAP = 10;
/** Bu gece görülmüş klip, son köşe klibinden ancak bu kadar sonra tekrar çalar: yer görülmemişlere kalsın */
const INSTANT_SEEN_GAP = 25;
/**
 * Bir anlık durumun bütün klipleri görüldüyse aynı durum en erken bu kadar sonra tekrar çalar (sn).
 * Kullanıcı kararı (Aralık 18): 90 sn Zoomies'in kısa turlarında tekrarı engelliyordu → 30.
 */
const INSTANT_REPEAT_GAP = 30;
/** Favori klip (memes.txt'de ★), üstünden bu kadar klip geçince aynı gece yeniden hak kazanır (kullanıcı, Aralık 25) */
const FAVORITE_REST = 12;
/**
 * Köşe kutusunun en büyük boyu: ekran yüksekliğinin h, genişliğinin w kadarı. Boş köşede açılır, biri yaklaşınca
 * başka köşeye geçer, yer dar gelirse küçülür (corner-spot.ts SCALES). Aralık 23, kullanıcı: harita küçülmesin,
 * klip küçülsün ve yer değiştirsin → 0,25 × 0,36; Aralık 24: çok küçük kaldı → eski boyu geri.
 */
const CORNER_SIZE = { w: 0.35, h: 0.5 };
/** Kutunun ekran kenarına uzaklığı (ekran yüksekliğinin payı) */
const CORNER_GAP = 0.025;
/** Yer kontrolü sıklığı ve iki yer değiştirme arası en az süre (ms). Arada biri altına girerse klip saydamlaşır. */
const CORNER_CHECK = 100;
const CORNER_DWELL = 900;
/** Yazıların yerine bakma sıklığı (ms): oyunculardan yavaş değişir */
const PAGE_CHECK = 300;
/** Yazılı oyunda klibin örtmemesi gereken parçalar ve 3B oyunun üstündeki yazılar */
const PAGE_PARTS = '.party *, .race-hud .pos, .race-hud .timer, .race-hud .lap, .race-hud .minimap, .race-hud .callout, .race-hud .zpanel';
/** Bu orandan daha dikey görseller (uzun yazı ekran görüntüleri) yukarıdan aşağı kayar */
const SCROLL_ASPECT = 1.7;

/** Zemini boyalı mı (şık, cevap kartı) */
function painted(el: HTMLElement): boolean {
  const c = getComputedStyle(el);
  return c.backgroundImage !== 'none' || !/^(transparent|rgba\(.*, 0\))$/.test(c.backgroundColor);
}

/** Ekrandaki yazı, resim ve listelerin kutuları (px) */
function pageBlocks(): Block[] {
  const out: Block[] = [];
  const add = (r: DOMRect) => {
    if (r.width > 2 && r.height > 2) out.push({ x: r.x, y: r.y, w: r.width, h: r.height });
  };
  const range = document.createRange();
  for (const el of document.querySelectorAll<HTMLElement>(PAGE_PARTS)) {
    if (!el.closest('.party')) {
      if (el.childNodes.length) add(el.getBoundingClientRect());
    } else if (/^(img|svg|canvas|video|button)$/i.test(el.tagName) || painted(el)) add(el.getBoundingClientRect());
    else {
      // Blok, yazıdan geniş olabilir: yalnız yazının kendisi
      for (const n of el.childNodes) {
        if (n.nodeType !== Node.TEXT_NODE || !n.textContent?.trim()) continue;
        range.selectNodeContents(n);
        for (const r of range.getClientRects()) add(r);
      }
    }
  }
  return out;
}

/**
 * Meme oynatıcı.
 * - Gece boyunca her klibin bir oynama hakkı var (aynı dosya başka durumda çaldıysa hakkı kullanılmıştır).
 * - Durumun bütün klipleri birer kez oynayınca haklar yenilenir; sıra her seferinde rastgele.
 * - Klip yoksa false döner; ASLA hata fırlatmaz.
 * - Deneme videoları yalnızca test modunda ve o durumun gerçek klibi yoksa kullanılır.
 */
export class MemeManager {
  private lib: Record<string, Clip[]> = {};
  /** Bu gece ekranda görünen klipler (dosya adı): kaç kez, en son kaçıncı sırada */
  private played = new Map<string, { n: number; at: number }>();
  private playCount = 0;
  /** Favori kliplerin adları (uzantısız) */
  private favorites = new Set<string>();
  /** Önceki geceler dahil kaç kez çıktı: bu gece eşit olanlardan az çıkmış olan gelir */
  private history = new History('yp_klipler');
  /** Önden yüklenen, sıradaki klip (durum|tür → adres) */
  private planned = new Map<string, string>();
  /** Anlık durum → en son çaldığı an (sn) */
  private lastBySituation = new Map<string, number>();
  private lastInstant = -Infinity;
  /** Köşede çalan klibi kapatır; köşe boşsa null */
  private corner: (() => void) | null = null;
  private current: { finish: () => void; pause: (on: boolean) => void } | null = null;
  private preloaded = new Map<string, HTMLVideoElement>();
  private normalVolume = 0.5;
  private real: MediaClip[] = [];
  /** Videoların alındığı hesaplar (jenerik) */
  private videoSources: string[] = [];
  private music: HTMLVideoElement | null = null;
  /** Çalan müzik oyun müziği mi? (foto sunumunun müziği ayardan etkilenmez) */
  private gameMusic = false;

  /** actors: 3B oyundakilerin ekrandaki yeri (köşe klibi üstlerine binmesin) */
  constructor(private sfx: Sfx, private useTestClips: boolean, private actors: () => Actor[] = () => []) {}

  async refresh(): Promise<void> {
    try {
      const res = await fetch('/api/memes', { cache: 'no-store' });
      const data = (await res.json()) as Library;
      const lib: Record<string, Clip[]> = {};
      for (const [sit, clips] of Object.entries(data.real ?? {})) lib[sit] = clips.map((c) => ({ ...c, test: false }));
      if (this.useTestClips) {
        for (const [sit, clips] of Object.entries(data.test ?? {})) {
          if (!lib[sit]?.length) lib[sit] = clips.map((c) => ({ ...c, test: true }));
        }
      }
      this.lib = lib;
      this.videoSources = data.sources ?? [];
      this.favorites = new Set(data.favorites ?? []);
      // Kart oyunu için gerçek klipler (müzik hariç), aynı dosya bir kez
      const seen = new Set<string>();
      this.real = [];
      for (const [sit, clips] of Object.entries(data.real ?? {})) {
        if (isMusicSituation(sit)) continue;
        for (const c of clips) {
          if (seen.has(c.name)) continue;
          seen.add(c.name);
          this.real.push({ situation: sit, name: c.name, url: c.url, kind: c.kind, title: c.title ?? c.name, thumb: c.thumb, seconds: c.seconds });
        }
      }
    } catch (err) {
      console.warn('Meme listesi alınamadı, memesiz devam', err);
    }
  }

  sources(): string[] {
    return this.videoSources;
  }

  has(situation: string): boolean {
    return (this.lib[situation]?.length ?? 0) > 0;
  }

  /** Yeni gece: bütün klipler haklarını geri alır */
  newNight() {
    this.played.clear();
    this.planned.clear();
    this.lastBySituation.clear();
    this.lastInstant = -Infinity;
  }

  /** O durumda bu gece henüz görülmemiş (istenen türden) klip var mı? */
  hasUnseen(situation: string, kind?: Clip['kind']): boolean {
    return this.plays(situation, kind) === 0;
  }

  /** O durumun en az oynamış klibi bu gece kaç kez oynadı? 0: görülmemiş klip var, Infinity: klip yok */
  plays(situation: string, kind?: Clip['kind']): number {
    return Math.min(...(this.lib[situation] ?? []).filter((c) => !kind || c.kind === kind).map((c) => this.playsOf(c.name)));
  }

  private playsOf(name: string): number {
    const p = this.played.get(name);
    if (!p) return 0;
    return this.isFavorite(name) && this.playCount - p.at >= FAVORITE_REST ? p.n - 1 : p.n;
  }

  private isFavorite(name: string): boolean {
    return this.favorites.has(name.replace(/\.[a-z0-9]+$/i, ''));
  }

  /** Önceki geceler dahil en az çıkanlar; favoriler iki kat çok çıkabilir */
  private rarest<T extends { name: string }>(list: T[]): T[] {
    return this.history.least(list, (c) => c.name, (c) => (this.isFavorite(c.name) ? 2 : 1));
  }

  private markPlayed(name: string) {
    this.played.set(name, { n: (this.played.get(name)?.n ?? 0) + 1, at: ++this.playCount });
    this.history.mark(name);
  }

  /** Bu gece görülmemiş gerçek klipler (müzik ve çalmayan durumlar hariç, aynı dosya bir kez) */
  unseen(): MediaClip[] {
    const out: MediaClip[] = [];
    const names = new Set<string>();
    // Aynı klip köşede kısaltılmış olabilir: önce tam ekran hali
    const corner = (s: string) => Number((INSTANT_SITUATIONS as readonly string[]).includes(s));
    for (const [sit, clips] of Object.entries(this.lib).sort(([a], [b]) => corner(a) - corner(b))) {
      if (isMusicSituation(sit) || !isPlayedSituation(sit)) continue;
      for (const c of clips) {
        if (c.test || this.played.has(c.name) || names.has(c.name)) continue;
        names.add(c.name);
        out.push({ situation: sit, name: c.name, url: c.url, kind: c.kind, title: c.title ?? c.name, thumb: c.thumb, seconds: c.seconds });
      }
    }
    return out;
  }

  /** Reklam arasında oynayacak klip: bu gece görülmemiş bir video (final ve jenerik klipleri kendi yerine kalsın) */
  takeAd(): MediaClip | null {
    const list = this.unseen().filter((c) => c.kind === 'video' && !/^(final-|jenerik-|tanitim-|son-3-tur|son-tur)/.test(c.situation));
    const rare = this.rarest(list);
    const clip = rare[Math.floor(Math.random() * rare.length)] ?? null;
    if (clip) this.markPlayed(clip.name);
    return clip;
  }

  summary(): { situations: number; clips: number; test: number } {
    const all = Object.values(this.lib).flat();
    return { situations: Object.keys(this.lib).length, clips: all.length, test: all.filter((c) => c.test).length };
  }

  get playing(): boolean {
    return this.current !== null;
  }

  /** O durumda bu türden (video/görsel) klip var mı? */
  hasKind(situation: string, kind: Clip['kind']): boolean {
    return this.lib[situation]?.some((c) => c.kind === kind) ?? false;
  }

  /**
   * Sıradaki klip: her klibin bir hakkı var, durumun bütün klipleri birer kez oynayınca haklar yenilenir.
   * Hakkı olanlardan önceki gecelerde en az çıkan, eşitse rastgele; başkası varken en son oynayan gelmez.
   * remove=false: yalnızca bakar (önden yükleme için); sonra aynı klip gelir.
   */
  private pick(situation: string, kind: Clip['kind'] | undefined, remove: boolean): Clip | null {
    const least = this.plays(situation, kind);
    let list = (this.lib[situation] ?? []).filter((c) => (!kind || c.kind === kind) && this.playsOf(c.name) === least);
    if (!list.length) return null;
    if (least > 0 && list.length > 1) {
      const at = (c: Clip) => this.played.get(c.name)!.at;
      const latest = Math.max(...list.map(at));
      list = list.filter((c) => at(c) !== latest);
    }
    list = this.rarest(list);
    const key = `${situation}|${kind ?? ''}`;
    const planned = this.planned.get(key);
    const clip = list.find((c) => c.url === planned) ?? list[Math.floor(Math.random() * list.length)]!;
    if (remove) {
      this.planned.delete(key);
      this.markPlayed(clip.name);
    } else this.planned.set(key, clip.url);
    return clip;
  }

  private take(situation: string, kind?: Clip['kind']): Clip | null {
    return this.pick(situation, kind, true);
  }

  /** Sıradaki olası klipleri önceden yükler. */
  preload(situations: readonly string[], kind?: Clip['kind']) {
    for (const s of situations) {
      const next = this.pick(s, kind, false) ?? undefined;
      if (!next || next.kind !== 'video' || this.preloaded.has(next.url)) continue;
      const v = document.createElement('video');
      v.preload = 'auto';
      v.playsInline = true;
      v.src = next.url;
      this.preloaded.set(next.url, v);
      if (this.preloaded.size > 24) {
        const first = this.preloaded.keys().next().value as string;
        this.preloaded.get(first)?.removeAttribute('src');
        this.preloaded.delete(first);
      }
    }
  }

  private makeMedia(clip: Clip): { el: HTMLVideoElement | HTMLImageElement; video: HTMLVideoElement | null } {
    if (clip.kind === 'image') {
      const img = document.createElement('img');
      img.src = clip.url;
      return { el: img, video: null };
    }
    const v = this.preloaded.get(clip.url) ?? document.createElement('video');
    this.preloaded.delete(clip.url);
    v.src = v.src || clip.url;
    v.playsInline = true;
    v.currentTime = 0;
    return { el: v, video: v };
  }

  private startVideo(v: HTMLVideoElement) {
    v.muted = false;
    v.play().catch(() => {
      v.muted = true; // otomatik oynatma engellenirse sessiz dene
      v.play().catch(() => undefined);
    });
  }

  /** Tam ekran klip. Bittiğinde (ya da geçilince / hata olunca) çözülür. Klip yoksa hemen false. */
  playFull(situation: string, opts: { caption?: string; scope?: ClipScope; minSeconds?: number; maxSeconds?: number; kind?: Clip['kind'] } = {}): Promise<boolean> {
    const clip = this.take(situation, opts.kind);
    if (!clip) return Promise.resolve(false);
    return this.showFull(clip, opts, situation);
  }

  /** Kütüphaneden belirli bir klibi tam ekran oynat (Meme Kartları) */
  playClip(c: MediaClip, opts: { caption?: string; maxSeconds?: number; imageSeconds?: number } = {}): Promise<boolean> {
    this.markPlayed(c.name);
    return this.showFull({ name: c.name, url: c.url, kind: c.kind, test: false, seconds: c.seconds }, opts, c.situation);
  }

  /** Kart oyunu için gerçek klipler */
  mediaClips(): MediaClip[] {
    return [...this.real];
  }

  // ------------------------------------------------------------ oyun sırasında müzik
  /** muzik-<oyun> klibini arkada döngüde çal. Yoksa false. */
  startMusic(situation: string): boolean {
    this.stopMusic();
    const clip = this.take(situation, 'video');
    if (!clip) return false;
    const v = document.createElement('video');
    v.src = clip.url;
    v.loop = true;
    v.playsInline = true;
    v.volume = MUSIC_VOLUME;
    v.style.display = 'none';
    document.body.append(v);
    this.music = v;
    this.gameMusic = true;
    this.startVideo(v);
    if (!musicEnabled()) v.muted = true; // kapalıyken de sessizce döner: ayar oyun ortasında açılabilsin
    return true;
  }

  /** ⚙️ Ayarlar: oyun müziğini aç/kapat (çalıyorsa hemen) */
  setMusicEnabled(on: boolean) {
    if (this.music && this.gameMusic) this.music.muted = !on;
  }

  /** Bir kez baştan çalan müzik (foto sunumu). Yoksa false. */
  playMusicOnce(situation: string, volume = 0.9): boolean {
    this.stopMusic();
    const clip = this.take(situation, 'video');
    if (!clip) return false;
    const v = document.createElement('video');
    v.src = clip.url;
    v.loop = false;
    v.playsInline = true;
    v.volume = volume;
    v.style.display = 'none';
    document.body.append(v);
    this.music = v;
    this.gameMusic = false;
    this.startVideo(v);
    return true;
  }

  /** Müziği ms içinde kısarak durdurur */
  fadeOutMusic(ms: number) {
    const v = this.music;
    if (!v) return;
    const from = v.volume;
    const t0 = performance.now();
    const step = () => {
      if (this.music !== v) return;
      const k = Math.min(1, (performance.now() - t0) / Math.max(1, ms));
      v.volume = Math.max(0, from * (1 - k));
      if (k < 1) requestAnimationFrame(step);
      else this.stopMusic();
    };
    requestAnimationFrame(step);
  }

  /** Duraklatma (P): arkadaki müzik de durur */
  pauseMusic(paused: boolean) {
    if (!this.music) return;
    if (paused) this.music.pause();
    else void this.music.play().catch(() => undefined);
  }

  /** Müziği hızlandır/yavaşlat (perde de değişir: Mario Kart son turu gibi) */
  setMusicRate(rate: number) {
    if (!this.music) return;
    this.music.preservesPitch = false;
    this.music.playbackRate = rate;
  }

  stopMusic() {
    if (!this.music) return;
    this.music.pause();
    this.music.remove();
    this.music = null;
  }

  get musicPlaying(): boolean {
    return !!this.music && !this.music.paused;
  }

  /** minSeconds: video daha kısaysa süre dolana dek baştan oynar, hep sonuna kadar */
  private showFull(clip: Clip, opts: { caption?: string; scope?: ClipScope; minSeconds?: number; maxSeconds?: number; imageSeconds?: number }, situation: string): Promise<boolean> {
    this.current?.finish();
    this.music?.pause(); // tam ekran klipte müzik durur
    return new Promise((resolve) => {
      const wrap = document.createElement('div');
      wrap.className = clip.kind === 'image' ? 'meme-full img' : 'meme-full';
      const { el, video } = this.makeMedia(clip);
      // Görüntü üstte kendi kutusunda, yazı altta kendi şeridinde: ikisi hiç üst üste binmez
      const box = document.createElement('div');
      box.className = 'meme-media';
      box.append(el);
      wrap.append(box);
      const imageTime = Math.min(Math.max(opts.imageSeconds ?? clip.seconds ?? IMAGE_SECONDS, opts.minSeconds ?? 0), MAX_IMAGE_SECONDS);
      if (el instanceof HTMLImageElement) {
        const scroll = () => this.scrollTall(box, el, imageTime);
        // Yazı şeridi de eklendikten sonra ölçülsün
        if (el.complete && el.naturalWidth) queueMicrotask(scroll);
        else el.addEventListener('load', scroll, { once: true });
      }
      const cap = document.createElement('div');
      cap.className = 'meme-cap';
      cap.textContent = opts.caption ?? '';
      if (clip.test) cap.textContent += `  [deneme: ${situation}]`;
      cap.classList.toggle('long', cap.textContent.length > 70);
      if (opts.scope) {
        const tag = document.createElement('span');
        tag.className = opts.scope.gameId ? 'scope' : 'scope genel';
        tag.textContent = opts.scope.text;
        if (opts.scope.gameId) tag.dataset.game = opts.scope.gameId;
        cap.prepend(tag);
      }
      if (cap.textContent) wrap.append(cap);
      const skip = document.createElement('div');
      skip.className = 'meme-skip';
      skip.textContent = 'Boşluk: geç';
      wrap.append(skip);
      document.body.append(wrap);
      this.sfx.setVolume(0.06); // tam ekran klipte oyun sesi kısılır
      let done = false;
      const max = Math.min(opts.maxSeconds ?? MAX_CLIP_SECONDS, MAX_CLIP_SECONDS);
      // Duraklatınca (P) klibin süresi de durur; yoksa sıradaki klip duraklatılmışken başlardı
      let left = (clip.kind === 'image' ? imageTime : max) * 1000;
      let from = performance.now();
      let timer = window.setTimeout(() => finish(), left);
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        video?.pause();
        wrap.classList.add('out');
        setTimeout(() => wrap.remove(), 250);
        this.sfx.setVolume(this.normalVolume);
        if (this.current?.finish === finish) this.current = null;
        if (this.music) void this.music.play().catch(() => undefined);
        resolve(true);
      };
      const pause = (on: boolean) => {
        if (done) return;
        clearTimeout(timer);
        if (on) left -= performance.now() - from;
        else {
          from = performance.now();
          timer = window.setTimeout(finish, Math.max(0, left));
        }
        if (on) video?.pause();
        else void video?.play().catch(() => undefined);
        for (const a of box.getAnimations({ subtree: true })) if (on) a.pause(); else a.play();
      };
      this.current = { finish, pause };
      if (video) {
        let shown = 0;
        video.onended = () => {
          shown += video.duration || Infinity;
          // 1 sn pay: 14,6 sn'lik klip iki kez oynamasın
          if (shown >= (opts.minSeconds ?? 0) - 1) finish();
          else this.startVideo(video);
        };
        video.onerror = finish; // bozuk klip: sessizce geç
        this.startVideo(video);
      }
    });
  }

  /**
   * Dikey uzun görsel (uzun yazının ekran görüntüleri): ekran genişliğinin ~%60'ına sığdırılıp
   * yukarıdan aşağı kayar. Başta 4 sn, sonda 3 sn bekler.
   */
  private scrollTall(box: HTMLElement, img: HTMLImageElement, seconds: number) {
    const aspect = img.naturalHeight / Math.max(1, img.naturalWidth);
    if (aspect < SCROLL_ASPECT) return;
    const view = box.clientHeight;
    const width = Math.min(window.innerWidth * 0.62, view / 0.55);
    const height = width * aspect;
    if (height <= view * 1.1) return;
    box.classList.add('scroll');
    img.style.width = `${Math.round(width)}px`;
    img.style.height = `${Math.round(height)}px`;
    const total = seconds * 1000;
    const hold = Math.min(4000, total * 0.15);
    const tail = Math.min(3000, total * 0.1);
    const end = `translate(-50%, ${-Math.round(height - view)}px)`;
    img.animate(
      [
        { transform: 'translate(-50%, 0)', offset: 0 },
        { transform: 'translate(-50%, 0)', offset: hold / total },
        { transform: end, offset: 1 - tail / total },
        { transform: end, offset: 1 },
      ],
      { duration: total, fill: 'forwards', easing: 'linear' },
    );
  }

  /** Köşede anlık meme (en fazla 12 sn). Aynı anda 1, aralarında en az INSTANT_GAP sn. */
  instant(situation: string, caption?: string): boolean {
    const now = performance.now() / 1000;
    // Köşeye yalnızca video: görseller okunacak kadar büyük değil (tur sonunda tam ekran gösterilir)
    if (this.corner || this.current || now - this.lastInstant < INSTANT_GAP || !this.hasKind(situation, 'video')) return false;
    // Bütün klipleri görülmüş durum sık tekrar etmesin
    if (!this.hasUnseen(situation, 'video') && now - (this.lastBySituation.get(situation) ?? -Infinity) < INSTANT_REPEAT_GAP) return false;
    if (!this.hasUnseen(situation, 'video') && now - this.lastInstant < INSTANT_SEEN_GAP) return false;
    const clip = this.take(situation, 'video');
    if (!clip) return false;
    this.preload([situation], 'video'); // aynı an yine gelirse sıradaki hazır olsun
    this.lastBySituation.set(situation, now);
    if (this.music) this.music.volume = 0.15; // köşe klibi duyulsun
    this.lastInstant = now;
    const wrap = document.createElement('div');
    wrap.className = 'meme-corner';
    wrap.style.visibility = 'hidden'; // yeri seçilince görünür
    const { el, video } = this.makeMedia(clip);
    const box = document.createElement('div');
    box.className = 'meme-media';
    box.append(el);
    wrap.append(box);
    if (caption) {
      const c = document.createElement('div');
      c.className = 'meme-corner-cap';
      c.textContent = caption;
      wrap.append(c);
    }
    document.body.append(wrap);
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      video?.pause();
      wrap.classList.add('out');
      setTimeout(() => wrap.remove(), 300);
      this.corner = null;
      clearInterval(watch);
      if (this.music) this.music.volume = MUSIC_VOLUME;
    };
    this.corner = finish;
    // Yer: önce oyuncuların en uzağındaki boş köşe; biri yaklaşınca sönüp başka köşede açılır.
    // Klibin oranı bilinmeden seçilmez: dikey klip geniş kutuya göre yer arayıp boş yere küçülüyordu (Aralık 30).
    let spot: Spot | null = null;
    let placedAt = 0;
    let full: { w: number; h: number } | null = null;
    let blocks: Block[] = [];
    let blocksAt = -Infinity;
    const put = (s: Spot) => {
      if (!full) return;
      spot = s;
      wrap.style.visibility = '';
      placedAt = performance.now();
      const gap = `${Math.round(window.innerHeight * CORNER_GAP)}px`;
      wrap.style.left = s.corner[1] === 'l' ? gap : '';
      wrap.style.right = s.corner[1] === 'r' ? gap : '';
      wrap.style.top = s.corner[0] === 't' ? gap : '';
      wrap.style.bottom = s.corner[0] === 'b' ? gap : '';
      wrap.style.width = `${Math.round(full.w * s.scale)}px`;
      wrap.style.fontSize = `${s.scale}em`;
      box.style.height = `${Math.round(full.h * s.scale)}px`;
    };
    const place = () => {
      if (!full) return;
      const screen = { w: window.innerWidth, h: window.innerHeight };
      const gap = screen.h * CORNER_GAP;
      const actors = this.actors();
      const capH = wrap.querySelector<HTMLElement>('.meme-corner-cap')?.offsetHeight ?? 0;
      const size = { w: full.w, h: full.h + capH / (spot?.scale ?? 1) };
      const under = spot && hides(cornerBox(spot.corner, size.w * spot.scale, size.h * spot.scale, screen, gap), actors);
      wrap.classList.toggle('ghost', !!under);
      if (spot && performance.now() - placedAt < CORNER_DWELL) return;
      if (performance.now() - blocksAt > PAGE_CHECK) {
        blocks = pageBlocks();
        blocksAt = performance.now();
      }
      const next = chooseSpot(size, screen, gap, actors, blocks, spot);
      if (next === spot || (spot && next.corner === spot.corner && next.scale === spot.scale)) return;
      if (!spot) return put(next);
      placedAt = performance.now();
      wrap.classList.add('move');
      window.setTimeout(() => {
        put(next);
        wrap.classList.remove('move', 'ghost');
      }, 140);
    };
    const watch = window.setInterval(place, CORNER_CHECK);
    // Kutuyu videonun oranına göre boyutla (CORNER_SIZE sınırına sığdır)
    const fit = (w: number, h: number) => {
      if (!w || !h) return;
      const aspect = w / h;
      let bh = window.innerHeight * CORNER_SIZE.h;
      let bw = bh * aspect;
      const maxW = window.innerWidth * CORNER_SIZE.w;
      if (bw > maxW) {
        bw = maxW;
        bh = bw / aspect;
      }
      full = { w: bw, h: bh };
      // Altyazı dar klipte alta iner: boyu yer aranmadan önce ölçülsün
      wrap.style.width = `${Math.round(bw)}px`;
      place();
    };
    if (video) {
      if (video.videoWidth) fit(video.videoWidth, video.videoHeight);
      else video.addEventListener('loadedmetadata', () => fit(video.videoWidth, video.videoHeight), { once: true });
    } else if (el instanceof HTMLImageElement) {
      el.addEventListener('load', () => fit(el.naturalWidth, el.naturalHeight), { once: true });
    }
    window.setTimeout(finish, (clip.kind === 'image' ? 2 : MAX_INSTANT_SECONDS) * 1000);
    if (video) {
      video.onended = finish;
      video.onerror = finish;
      this.startVideo(video);
    }
    return true;
  }

  /** Köşede çalan klibi hemen kapat (tur bitti) */
  stopInstant() {
    this.corner?.();
  }

  skip() {
    this.current?.finish();
  }

  private paused = false;

  /** Duraklatma (P): klip süresiyle birlikte durur, köşe klibi kapanır, müzik susar */
  setPaused(paused: boolean) {
    if (paused === this.paused) return;
    this.paused = paused;
    if (paused) this.stopInstant();
    if (this.current) this.current.pause(paused);
    else this.pauseMusic(paused); // tam ekran klipte müzik zaten susuk
  }
}
