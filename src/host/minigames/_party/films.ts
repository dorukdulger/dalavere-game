import { byName } from '../../../shared/text';

/** content/films.json: Türkçe ad + İngilizce ad + bilinen diğer adlar + seri. */
export interface Film {
  tr: string;
  en?: string;
  aka?: string[];
  series?: string;
  /** Çıkış yılı (dizide ilk sezon) ve dizi mi */
  year?: number;
  tv?: boolean;
  /** Serinin geneli (ör. "Harry Potter"): tek bir film değil */
  isSeries?: boolean;
}

/**
 * Telefondaki öneri listesi: her film TEK satır, Türkçe adıyla. İngilizce ve diğer adları ("Ice Age 2") aranır,
 * ayrı satır olmaz. Serinin geneli ("Harry Potter") bir film olmadığından yalnız withSeries ile gelir (emoji soruları).
 */
export function filmSuggestions(films: Film[], withSeries = false): string[] {
  return films
    .filter((f) => withSeries || !f.isSeries)
    .map((f) => [...new Set([f.tr, ...filmAliases(f)])].join('|'))
    .sort(byName);
}

/** Bu filmin kabul edilen tüm yazımları (Türkçe hariç) */
export function filmAliases(f: Film): string[] {
  return [...(f.en ? [f.en] : []), ...(f.aka ?? [])];
}

/** Aynı serinin DİĞER filmlerinin adları: "seri doğru, numara yanlış" kısmi puanı için */
export function seriesSiblings(films: Film[], f: Film): string[] {
  if (!f.series) return [];
  return films.filter((o) => o !== f && o.series === f.series).flatMap((o) => [o.tr, ...filmAliases(o)]);
}

export function filmLabel(f: Film): string {
  return f.en && f.en !== f.tr ? `${f.tr} · ${f.en}` : f.tr;
}

/** Serinin TÜM adları (seri cevabında serinin her filmi doğru) */
export function seriesNames(films: Film[], f: Film): string[] {
  if (!f.series) return [];
  return films.filter((o) => o.series === f.series).flatMap((o) => [o.tr, ...filmAliases(o)]);
}

/** Bir adı (Türkçe, İngilizce ya da diğer) veritabanındaki filme çevir */
export function findFilm(films: Film[], name: string, key: (s: string) => string): Film | undefined {
  const k = key(name);
  return films.find((f) => [f.tr, ...filmAliases(f)].some((n) => key(n) === k));
}
