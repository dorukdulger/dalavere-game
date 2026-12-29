/** Film kareleri: film ↔ klasör adı, seçim listesi ve siyah şerit kesme (saf, test edilebilir). */
import { foldText } from './text';

/** Soru başına kare sayısı; daha azı olan film (MIN) sorulmaz */
export const FRAMES_PER_FILM = 4;
export const MIN_FRAMES = 2;

/** content/film-frames.json: klasör adı → YouTube videosu ve kare anları (saniye), ZORDAN KOLAYA */
export type FramePicks = Record<string, { v: string; t: number[] }>;

/** "Örümcek Adam: Eve Dönüş" → "orumcek-adam-eve-donus" (content/frames/<bu>/) */
export function filmSlug(tr: string): string {
  return foldText(tr).replace(/ /g, '-');
}

/** Seçim değişti mi? (değişen film yeniden çıkarılır) */
export function frameSignature(p: FramePicks[string]): string {
  return `${p.v}@${p.t.join(',')}`;
}

/** HLS listesi (m3u8) → parçalar ve videonun kaçıncı saniyesinde başladıkları */
export function parsePlaylist(text: string, base: string): { init: string | null; segments: { start: number; url: string }[] } {
  const segments: { start: number; url: string }[] = [];
  let init: string | null = null;
  let start = 0;
  let length = 0;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (line.startsWith('#EXTINF:')) length = Number.parseFloat(line.slice(8)) || 0;
    else if (line.startsWith('#EXT-X-MAP:')) init = new URL(/URI="([^"]+)"/.exec(line)![1]!, base).href;
    else if (line && !line.startsWith('#')) {
      segments.push({ start, url: new URL(line, base).href });
      start += length;
    }
  }
  return { init, segments };
}

/** Bu parlaklığın altı siyah şerit sayılır (video sıkıştırması tam 0 vermez) */
const BLACK = 28;
/** Bir satır/sütunda bu orandan fazla parlak nokta varsa artık görüntüdür */
const LIT = 0.01;
/** Kenardan içerideki siyah kuşak en az bu kadar piksel olmalı */
const BAND = 4;

/**
 * Siyah şeritler (sinemaskop üst-alt, eski film sağ-sol) atılınca kalan alan.
 * Bütün karelerde siyah olan kenar kesilir; görüntünün en az yarısı her durumda kalır.
 */
export function contentBox(grays: ArrayLike<number>[], width: number, height: number): { left: number; top: number; width: number; height: number } {
  const lit = (at: (i: number) => number, n: number) => grays.some((g) => {
    let c = 0;
    for (let i = 0; i < n; i++) if (g[at(i)]! > BLACK) c++;
    return c > n * LIT;
  });
  const row = (y: number) => lit((x) => y * width + x, width);
  const col = (x: number) => lit((y) => y * width + x, height);
  const edge = (test: (i: number) => boolean, size: number) => {
    const max = Math.floor(size / 4);
    let cut = 0;
    let black = 0;
    // Şeridin içinde kanal yazısı olabilir: en içteki siyah kuşağa kadar kesilir (ince çizgi kuşak sayılmaz)
    for (let i = 0; i < max; i++) {
      black = test(i) ? 0 : black + 1;
      if (black && (black === i + 1 || black >= BAND)) cut = i + 1;
    }
    // Şerit kenarındaki bulanık çizgiler de gitsin
    return cut ? cut + 2 : 0;
  };
  const top = edge(row, height);
  const bottom = edge((i) => row(height - 1 - i), height);
  const left = edge(col, width);
  const right = edge((i) => col(width - 1 - i), width);
  return { left, top, width: width - left - right, height: height - top - bottom };
}
