/**
 * Köşe klibinin yeri (Aralık 23, kullanıcı isteği): harita küçülmez, klip kimsenin üstünü örtmeyen köşeye geçer.
 * Saf hesap: ekran ölçüleri px. Oyuncular daire, yazılar ve listeler kutu olarak gelir.
 */
export interface Box { x: number; y: number; w: number; h: number }
export interface Actor { x: number; y: number; r: number }
/** İnce yazı şeridi, liste, düğme gibi üstüne binilmemesi gereken sayfa parçaları */
export type Block = Box;

export type Corner = 'br' | 'bl' | 'tr' | 'tl';
export interface Spot {
  corner: Corner;
  /** 1 tam boy; yer dar gelirse SCALES sırasıyla küçülür */
  scale: number;
  /** Boş köşe yok: klip saydam, altındaki görünsün */
  ghost: boolean;
}

/** Eşitlikte sıra: sağ alt en boş köşedir (sol üstte oyuncu listesi, sağ üstte tur yazısı) */
const CORNERS: Corner[] = ['br', 'bl', 'tr', 'tl'];
export const SMALL = 0.7;
/** Denenen boylar: boş köşeye sığan en büyüğü */
export const SCALES = [1, 0.85, SMALL];
/** Klip, oyuncu bu kadar (oyuncu yarıçapı) yaklaşınca yer değiştirir: üstüne gelmesini beklemez */
const NEAR = 0.8;
/** Küçülmüş klip, büyüyünce en yakın oyuncuya bu kadar (oyuncu yarıçapı) yer kalacaksa büyür: sınırda bir büyüyüp bir küçülmesin */
const ROOMY = 4;
/** Kutunun bu kadarından azı yazıya değiyorsa boş sayılır */
const TOUCH = 0.01;

export function cornerBox(corner: Corner, w: number, h: number, screen: { w: number; h: number }, gap: number): Box {
  return {
    x: corner[1] === 'r' ? screen.w - gap - w : gap,
    y: corner[0] === 'b' ? screen.h - gap - h : gap,
    w, h,
  };
}

/** Oyuncunun kutuya uzaklığı (px): 0 ve altı değiyor */
export function clearance(box: Box, a: Actor): number {
  const dx = Math.max(box.x - a.x, 0, a.x - box.x - box.w);
  const dy = Math.max(box.y - a.y, 0, a.y - box.y - box.h);
  return Math.hypot(dx, dy) - a.r;
}

/** Kutunun yazı ve listelerle kaplı payı (üst üste binen parçalar iki kez sayılabilir) */
export function covered(box: Box, blocks: Block[]): number {
  let area = 0;
  for (const b of blocks) {
    const w = Math.min(box.x + box.w, b.x + b.w) - Math.max(box.x, b.x);
    const h = Math.min(box.y + box.h, b.y + b.h) - Math.max(box.y, b.y);
    if (w > 0 && h > 0) area += w * h;
  }
  return area / Math.max(1, box.w * box.h);
}

/** Şu an örttüğü biri var mı */
export function hides(box: Box, actors: Actor[]): boolean {
  return actors.some((a) => clearance(box, a) < 0);
}

/**
 * Klip nerede dursun? now: şu anki yeri; hâlâ boşsa yerinden oynamaz (gözü yormasın), küçülmüşse ve yer açıldıysa aynı köşede büyür.
 * Sıra: tam boy boş köşe → sığan en büyük boyda boş köşe → oyuncusuz ama yazıya değen → en az örten, saydam.
 */
export function chooseSpot(
  size: { w: number; h: number }, screen: { w: number; h: number }, gap: number, actors: Actor[], blocks: Block[], now: Spot | null,
): Spot {
  const look = (corner: Corner, scale: number) => {
    const box = cornerBox(corner, size.w * scale, size.h * scale, screen, gap);
    let near = Infinity;
    let hidden = 0;
    let crowded = false;
    let roomy = true;
    for (const a of actors) {
      const c = clearance(box, a);
      near = Math.min(near, c);
      if (c < 0) hidden++;
      if (c < a.r * NEAR) crowded = true;
      if (c < a.r * ROOMY) roomy = false;
    }
    return { corner, scale, near, hidden, crowded, roomy, page: covered(box, blocks) };
  };
  if (now && !now.ghost) {
    const l = look(now.corner, now.scale);
    if (!l.crowded && l.page < TOUCH) {
      const grown = SCALES.filter((s) => s > now.scale).map((s) => look(now.corner, s)).find((g) => g.roomy && g.page < TOUCH);
      return grown ? { corner: now.corner, scale: grown.scale, ghost: false } : now;
    }
  }
  const all = SCALES.map((s) => CORNERS.map((c) => look(c, s)));
  for (const list of all) {
    const free = list.filter((l) => !l.crowded && l.page < TOUCH);
    // En uzun süre rahat kalacağı köşe: oyuncuların en uzağı
    const best = free.sort((a, b) => b.near - a.near)[0];
    if (best) return { corner: best.corner, scale: best.scale, ghost: false };
  }
  const small = all[all.length - 1]!;
  const open = small.filter((l) => l.hidden === 0).sort((a, b) => a.page - b.page || b.near - a.near)[0];
  if (open) return now && !now.ghost && open.corner !== now.corner && look(now.corner, now.scale).hidden === 0 && look(now.corner, now.scale).page <= open.page ? now : { corner: open.corner, scale: SMALL, ghost: false };
  const least = [...small].sort((a, b) => a.hidden - b.hidden || a.page - b.page)[0]!;
  if (now?.ghost && look(now.corner, now.scale).hidden <= least.hidden) return now;
  return { corner: least.corner, scale: SMALL, ghost: true };
}
