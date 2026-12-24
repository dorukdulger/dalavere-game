/**
 * 2026 foto sunumu (gecenin sonunda, sıralamadan sonra, jenerikten önce).
 * Açılış kartı → kareler (yavaş yakınlaşma, geçişler, kolajlar) → bütün fotolardan mozaik.
 * Arkada foto-sunumu müziği (Instant Crush) çalar; süre planShow ile en fazla 2,5 dk.
 */
import { interleave, planShow, type PhotoInfo } from '../shared/photos';

export interface ShowPhoto {
  url: string;
  pid: string;
  name: string;
  w: number;
  h: number;
}

export interface ShowHandle {
  /** Boşluk: sıradaki kare */
  skip(): void;
  /** Escape: sunumu bitir (mozaik atlanır) */
  end(): void;
  pause(paused: boolean): void;
  /** Akış kapanırken: geri çağırmadan temizle */
  stop(): void;
}

export interface ShowMusic {
  start(): boolean;
  fade(ms: number): void;
  pause(paused: boolean): void;
  stop(): void;
}

const INTRO_SECONDS = 3.5;
const PRELOAD_MAX_MS = 45_000;
const MOSAIC_SECONDS = 5;
const FADE_MS = 600;

/** Fotoları önden indirip çözer (sunumda takılmasın); inmeyen atlanır. */
export async function preloadPhotos(list: PhotoInfo[], name: (pid: string) => string): Promise<ShowPhoto[]> {
  const out: (ShowPhoto | null)[] = new Array(list.length).fill(null);
  let next = 0;
  const worker = async () => {
    while (next < list.length) {
      const i = next++;
      const p = list[i]!;
      try {
        const img = new Image();
        img.decoding = 'async';
        img.src = p.url;
        await img.decode();
        out[i] = { url: p.url, pid: p.pid, name: name(p.pid), w: img.naturalWidth, h: img.naturalHeight };
      } catch {
        /* inmeyen foto atlanır */
      }
    }
  };
  // Bir foto takılırsa gece onu beklemesin
  await Promise.race([Promise.all(Array.from({ length: 4 }, worker)), new Promise((r) => setTimeout(r, PRELOAD_MAX_MS))]);
  return out.filter((x): x is ShowPhoto => !!x);
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** Tek foto hücresi: arkada bulanık kopya, önde fotonun tamamı (dikey foto da kırpılmaz) */
function cell(p: ShowPhoto, k: number, seconds: number, single: boolean): string {
  const aspect = p.w / Math.max(1, p.h);
  // Ekrana yakın oranlı yatay foto tek karede ekranı doldurur; gerisi kırpılmadan ortada
  const fill = single && aspect > 1.45 && aspect < 1.95;
  const dir = ['kb-a', 'kb-b', 'kb-c', 'kb-d'][k % 4];
  return `<div class="ps-cell">
    <img class="ps-blur" src="${p.url}" alt="">
    <img class="ps-img ${fill ? 'fill' : ''} ${dir}" style="animation-duration:${(seconds + FADE_MS / 1000).toFixed(2)}s" src="${p.url}" alt="">
    <div class="ps-tag">${esc(p.name)}</div>
  </div>`;
}

export function playPhotoShow(root: HTMLElement, photos: ShowPhoto[], music: ShowMusic, onEnd: () => void): ShowHandle {
  const order = interleave(photos);
  const plan = planShow(order.length);
  const frames: ShowPhoto[][] = [];
  let at = 0;
  for (const k of plan.perFrame) {
    frames.push(order.slice(at, at + k));
    at += k;
  }
  const people = new Set(order.map((p) => p.pid)).size;

  const box = document.createElement('div');
  box.className = 'photo-show';
  root.append(box);

  // Zaman çizelgesi: -1 açılış, 0..n-1 kareler, n mozaik
  let index = -1;
  let left = INTRO_SECONDS;
  let paused = false;
  let finished = false;
  let raf = 0;
  let last = performance.now();
  let current: HTMLElement | null = null;

  const show = (html: string, cls: string) => {
    const el = document.createElement('div');
    el.className = `ps-layer ${cls}`;
    el.innerHTML = html;
    box.append(el);
    const prev = current;
    current = el;
    requestAnimationFrame(() => el.classList.add('in'));
    if (prev) {
      prev.classList.add('out');
      setTimeout(() => prev.remove(), FADE_MS + 100);
    }
  };

  const enter = (i: number) => {
    index = i;
    if (i < frames.length) {
      const f = frames[i]!;
      left = plan.frameSeconds;
      show(f.map((p, k) => cell(p, i + k, plan.frameSeconds, f.length === 1)).join(''), `n${f.length}`);
      return;
    }
    // Mozaik: bütün fotolar, ortada kapanış yazısı
    left = MOSAIC_SECONDS;
    music.fade(3000);
    const n = order.length;
    const cols = Math.max(1, Math.round(Math.sqrt((n * 16) / 9)));
    const tiles = order.map((p, k) => `<div class="ps-tile" style="animation-delay:${((k % 37) * 0.04).toFixed(2)}s"><img src="${p.url}" alt=""></div>`).join('');
    show(`<div class="ps-mosaic" style="grid-template-columns:repeat(${cols},1fr)">${tiles}</div><div class="ps-end"><h1>2026 böyle geçti</h1><p>${people} kişi · ${n} foto</p></div>`, 'mosaic');
  };

  const finish = (fadeMs: number) => {
    if (finished) return;
    finished = true;
    cancelAnimationFrame(raf);
    music.fade(fadeMs);
    box.classList.add('bye');
    setTimeout(() => {
      box.remove();
      onEnd();
    }, 700);
  };

  const loop = (now: number) => {
    const dt = Math.min(0.25, (now - last) / 1000);
    last = now;
    if (!paused && !finished) {
      left -= dt;
      if (left <= 0) {
        if (index >= frames.length) return finish(400);
        enter(index + 1);
      }
    }
    raf = requestAnimationFrame(loop);
  };

  // Açılış kartı
  show(`<div class="ps-intro"><div class="k">Yılbaşı Partisi</div><h1>2026 · Bizim yılımız</h1><p>${people} kişi · ${order.length} foto</p></div>`, 'intro');
  music.start();
  raf = requestAnimationFrame(loop);

  return {
    skip() {
      if (finished) return;
      if (index >= frames.length) finish(400);
      else enter(index + 1);
    },
    end() {
      finish(1000);
    },
    pause(p: boolean) {
      paused = p;
      box.classList.toggle('paused', p);
      music.pause(p);
    },
    stop() {
      finished = true;
      cancelAnimationFrame(raf);
      music.stop();
      box.remove();
    },
  };
}
