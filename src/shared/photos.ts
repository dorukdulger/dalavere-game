/** 2026 foto sunumu: sınırlar ve sunum planı (saf, test edilebilir). */

/** Kişi başı en fazla foto (kullanıcı kararı, Aralık 20) */
export const PHOTO_MAX_PER_PLAYER = 10;
/** Saklanan fotonun uzun kenarı (px) */
export const PHOTO_MAX_EDGE = 1920;
/** Yüklenen tek dosyanın üst sınırı. Telefon küçültüp gönderir; açamadığı 50 MP HEIC ise ham gelir (~10-15 MB) */
export const PHOTO_MAX_BYTES = 25 * 1024 * 1024;
/** Herkesin toplam aynı anda süren yüklemesi: telefonlar sırayla yükler, 12 kişi 12 eder */
export const PHOTO_MAX_UPLOADS = 24;
/** Açılınca belleği dolduracak "bomba" görseller çözülmez (200 MP telefon fotosu sığar) */
export const PHOTO_MAX_PIXELS = 210_000_000;
/** Sunumun üst sınırı (şarkı 5 dk; sunum en fazla 2,5 dk) */
export const SHOW_MAX_SECONDS = 150;
export const FRAME_MIN_SECONDS = 3;
export const FRAME_MAX_SECONDS = 5;
/** Kolaj karede en fazla foto */
export const FRAME_MAX_PHOTOS = 3;
/** Gecenin başındaki foto adımının üst sınırı */
export const PHOTO_STEP_SECONDS = 180;

export interface PhotoInfo {
  id: string;
  /** Yükleyen oyuncu */
  pid: string;
  url: string;
}

export interface ShowPlan {
  /** Kare sayısı */
  frames: number;
  /** Her karedeki foto sayısı (1-3) */
  perFrame: number[];
  /** Kare süresi (sn) */
  frameSeconds: number;
  /** Toplam süre (sn) */
  total: number;
}

/** Kare sayısının üst sınırı: 150 sn / 3,75 sn = 40 kare */
export const SHOW_MAX_FRAMES = Math.floor(SHOW_MAX_SECONDS / 3.75);

/**
 * n foto için sunum planı: süre SHOW_MAX_SECONDS'u aşmaz, kare 3-5 sn.
 * Az fotoda kare başına 1 foto ve 5 sn; çok fotoda 2-3'lü kolaj.
 * 6 foto → 6 × 5 sn · 40 foto → 40 × 3,75 sn · 120 foto → 40 kolaj × 3,75 sn
 */
export function planShow(n: number): ShowPlan {
  if (n <= 0) return { frames: 0, perFrame: [], frameSeconds: 0, total: 0 };
  const frames = Math.min(n, SHOW_MAX_FRAMES);
  const frameSeconds = Math.max(FRAME_MIN_SECONDS, Math.min(FRAME_MAX_SECONDS, SHOW_MAX_SECONDS / frames));
  // Fotoları karelere eşit dağıt (2'li ve 3'lü kolajlar sırayla, art arda yığılmaz)
  const shown = Math.min(n, frames * FRAME_MAX_PHOTOS);
  const perFrame: number[] = [];
  for (let i = 0; i < frames; i++) perFrame.push(Math.floor(((i + 1) * shown) / frames) - Math.floor((i * shown) / frames));
  return { frames, perFrame, frameSeconds, total: frames * frameSeconds };
}

/**
 * Fotoları karışık sıraya koyar:
 * - her kişinin fotoları sunumun başından sonuna eşit yayılır (çok yükleyen bir yere yığılıp domine etmez),
 * - aynı kişinin fotoları mümkün olduğunca yan yana gelmez.
 */
export function interleave<T extends { pid: string }>(photos: T[], random: () => number = Math.random): T[] {
  const byPid = new Map<string, T[]>();
  for (const p of photos) {
    const list = byPid.get(p.pid) ?? [];
    list.push(p);
    byPid.set(p.pid, list);
  }
  // Kişinin k fotosu (j + rastgele) / k konumlarına: her biri kendi dilimine düşer
  const placed: { p: T; at: number }[] = [];
  for (const list of byPid.values()) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [list[i], list[j]] = [list[j]!, list[i]!];
    }
    const k = list.length;
    list.forEach((p, j) => placed.push({ p, at: (j + 0.15 + random() * 0.7) / k }));
  }
  const out = placed.sort((a, b) => a.at - b.at).map((x) => x.p);
  // Yan yana aynı kişi: ileride, araya girince yeni yan yana yaratmayan bir fotoyla yer değiştir
  for (let i = 1; i < out.length; i++) {
    if (out[i]!.pid !== out[i - 1]!.pid) continue;
    for (let j = i + 1; j < out.length; j++) {
      const c = out[j]!;
      const fitsHere = c.pid !== out[i - 1]!.pid && (i + 1 >= out.length || i + 1 === j || c.pid !== out[i + 1]!.pid);
      const fitsThere = out[i]!.pid !== out[j - 1]!.pid || j - 1 === i;
      const fitsAfter = j + 1 >= out.length || out[i]!.pid !== out[j + 1]!.pid;
      if (fitsHere && fitsThere && fitsAfter) {
        [out[i], out[j]] = [c, out[i]!];
        break;
      }
    }
  }
  return out;
}
