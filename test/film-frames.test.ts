import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { scanFrames } from '../src/server/media';
import { filmSlug, pickBackdrops, pickMatch, type FilmRef, type TmdbImage } from '../src/shared/film-frames';

const films: (FilmRef & { isSeries?: boolean })[] = JSON.parse(readFileSync('content/films.json', 'utf8'));

describe('film kareleri', () => {
  it('her filmin klasör adı geçerli ve benzersiz; seri geneli dışında hepsinin yılı var', () => {
    const real = films.filter((f) => !f.isSeries);
    const slugs = real.map((f) => filmSlug(f.tr));
    for (const s of slugs) expect(s).toMatch(/^[a-z0-9][a-z0-9-]*$/);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const f of real) expect(f.year, f.tr).toBeGreaterThan(1930);
    expect(filmSlug('Örümcek Adam: Eve Dönüş')).toBe('orumcek-adam-eve-donus');
    expect(filmSlug('G.O.R.A.')).toBe('gora');
  });

  it('eşleşme: ad tutmalı, yıl en fazla 1 oynar; aynı adlı filmler yılla ayrılır', () => {
    const lion: FilmRef = { tr: 'Aslan Kral', en: 'The Lion King', year: 1994 };
    const results = [
      { id: 2, title: 'Aslan Kral', original_title: 'The Lion King', release_date: '2019-07-12', popularity: 90 },
      { id: 1, title: 'Aslan Kral', original_title: 'The Lion King', release_date: '1994-06-15', popularity: 50 },
    ];
    expect(pickMatch(results, lion)?.id).toBe(1);
    expect(pickMatch([results[0]!], lion)).toBeNull();
    expect(pickMatch([{ id: 3, title: 'Aslan Kral 2', release_date: '1994-01-01' }], lion)).toBeNull();
    expect(pickMatch([{ id: 4, title: 'Rocky 4', original_title: 'Rocky IV', release_date: '1985-11-21' }], { tr: 'Rocky 4', year: 1985 })?.id).toBe(4);
    expect(pickMatch([{ id: 5, name: 'Ezel', first_air_date: '2009-09-28' }], { tr: 'Ezel', year: 2009, tv: true })?.id).toBe(5);
    expect(pickMatch([{ id: 6, title: 'Ezel' }], { tr: 'Ezel', year: 2009 })).toBeNull(); // tarihi yok: emin değiliz
  });

  it('kareler: yazılı, dikey ve küçük görseller elenir; en beğenilen sona kalır', () => {
    const img = (file_path: string, vote_average: number, over: Partial<TmdbImage> = {}): TmdbImage => ({ file_path, vote_average, vote_count: 5, iso_639_1: null, width: 1920, height: 1080, ...over });
    const out = pickBackdrops([img('a', 5), img('yazili', 9, { iso_639_1: 'en' }), img('b', 8), img('dikey', 9, { width: 1000, height: 1500 }), img('kucuk', 9, { width: 640, height: 360 }), img('c', 7), img('d', 6), img('e', 4)]);
    expect(out.map((i) => i.file_path)).toEqual(['a', 'd', 'c', 'b']);
  });

  it('sunucu: klasördeki kareler sırayla, başka dosyalar ve yarım inenler yok', async () => {
    const root = mkdtempSync(join(tmpdir(), 'yp-frames-'));
    try {
      expect(await scanFrames(root)).toEqual({});
      const dir = join(root, 'content', 'frames');
      for (const d of ['titanik', 'gora.part', 'bos']) mkdirSync(join(dir, d), { recursive: true });
      for (const f of ['titanik/10.webp', 'titanik/2.jpg', 'titanik/1.webp', 'titanik/not.txt', 'gora.part/1.webp']) writeFileSync(join(dir, f), 'x');
      expect(await scanFrames(root)).toEqual({ titanik: ['/media/frames/titanik/1.webp', '/media/frames/titanik/2.jpg', '/media/frames/titanik/10.webp'] });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

it('her film adı telefondan bütün olarak gönderilebilir (sunucu 60 harfte keser)', () => {
  for (const f of films) for (const n of [f.tr, f.en ?? '', ...(f.aka ?? [])]) expect(n.length, n).toBeLessThanOrEqual(60);
});
