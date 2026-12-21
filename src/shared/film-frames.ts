/** Film kareleri: film ↔ klasör adı ve TMDB sonuçlarından seçim (saf, test edilebilir). */
import { answerKey, foldText } from './text';

/** Soru başına kare sayısı; daha azı olan film (MIN) sorulmaz */
export const FRAMES_PER_FILM = 4;
export const MIN_FRAMES = 2;

export interface FilmRef {
  tr: string;
  en?: string;
  aka?: string[];
  /** Çıkış yılı (dizide ilk sezon): aynı adlı filmler karışmasın */
  year?: number;
  /** Dizi mi? */
  tv?: boolean;
  /** Arama yanlış filmi buluyorsa elle yazılan TMDB numarası */
  tmdb?: number;
}

/** "Örümcek Adam: Eve Dönüş" → "orumcek-adam-eve-donus" (content/frames/<bu>/) */
export function filmSlug(tr: string): string {
  return foldText(tr).replace(/ /g, '-');
}

export interface TmdbResult {
  id: number;
  title?: string;
  original_title?: string;
  name?: string;
  original_name?: string;
  release_date?: string;
  first_air_date?: string;
  popularity?: number;
}

/**
 * Arama sonuçlarından doğru film: ad birebir tutmalı, yıl en fazla 1 oynayabilir.
 * Emin değilse null (yanlış filmin karesi, karesi olmayan filmden kötüdür).
 */
export function pickMatch(results: TmdbResult[], film: FilmRef): TmdbResult | null {
  const names = new Set([film.tr, film.en, ...(film.aka ?? [])].filter((n): n is string => !!n).map(answerKey));
  const scored = results.flatMap((r) => {
    const titles = [r.title, r.original_title, r.name, r.original_name].filter((t): t is string => !!t);
    if (!titles.some((t) => names.has(answerKey(t)))) return [];
    const year = Number((r.release_date ?? r.first_air_date ?? '').slice(0, 4));
    const off = film.year ? Math.abs(year - film.year) : 0;
    if (!(off <= 1)) return [];
    return [{ r, off }];
  });
  scored.sort((a, b) => a.off - b.off || (b.r.popularity ?? 0) - (a.r.popularity ?? 0));
  return scored[0]?.r ?? null;
}

export interface TmdbImage {
  file_path: string;
  iso_639_1: string | null;
  vote_average: number;
  vote_count: number;
  width: number;
  height: number;
}

/**
 * Üstünde yazı olmayan (dil etiketi boş) yatay görsellerden en beğenilenler, ZORDAN KOLAYA:
 * en tanınmış kare sona kalır, soru ilerledikçe ipucu artar.
 */
export function pickBackdrops(images: TmdbImage[], count = FRAMES_PER_FILM): TmdbImage[] {
  return images
    .filter((i) => i.iso_639_1 === null && i.width >= 1000 && i.width / i.height > 1.5)
    .sort((a, b) => b.vote_average - a.vote_average || b.vote_count - a.vote_count)
    .slice(0, count)
    .reverse();
}
