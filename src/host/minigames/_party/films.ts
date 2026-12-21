/** content/films.json: Türkçe ad + İngilizce ad + bilinen diğer adlar + seri. */
export interface Film {
  tr: string;
  en?: string;
  aka?: string[];
  series?: string;
  /** Çıkış yılı ve dizi mi (tools/film-frames.ts doğru filmi bulsun diye) */
  year?: number;
  tv?: boolean;
  tmdb?: number;
  /** Serinin geneli (ör. "Harry Potter"): tek bir film değil */
  isSeries?: boolean;
}

/** Telefondaki öneri listesi: Türkçe ve İngilizce adlar (ikisi de doğru sayılır) */
export function filmSuggestions(films: Film[]): string[] {
  const out = new Set<string>();
  for (const f of films) {
    out.add(f.tr);
    if (f.en) out.add(f.en);
    for (const a of f.aka ?? []) out.add(a); // "Half-Blood Prince", "Harry Potter 3" gibi adlar da aranabilsin
  }
  return [...out].sort((a, b) => a.localeCompare(b, 'tr'));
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
