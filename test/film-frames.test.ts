import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { scanFrames } from '../src/server/media';
import { FRAMES_PER_FILM, contentBox, filmSlug, parsePlaylist, type FramePicks } from '../src/shared/film-frames';

const films: { tr: string; en?: string; aka?: string[]; year?: number; isSeries?: boolean }[] = JSON.parse(readFileSync('content/films.json', 'utf8'));
const picks: FramePicks = JSON.parse(readFileSync('content/film-frames.json', 'utf8'));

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

  it('seçim listesi: her kayıt gerçek bir filme ait, 4 farklı an ve geçerli video numarası', () => {
    const slugs = new Set(films.filter((f) => !f.isSeries).map((f) => filmSlug(f.tr)));
    const seen = new Map<string, string>();
    for (const [slug, p] of Object.entries(picks)) {
      expect(slugs.has(slug), slug).toBe(true);
      expect(p.v, slug).toMatch(/^[\w-]{11}$/);
      expect(p.t.length, slug).toBe(FRAMES_PER_FILM);
      expect(new Set(p.t).size, slug).toBe(FRAMES_PER_FILM);
      for (const t of p.t) expect(t, slug).toBeGreaterThan(0);
      // Aynı video iki filme yazılmış olmasın (devam filmleri karışır)
      expect(seen.get(p.v), `${slug} ile aynı video`).toBeUndefined();
      seen.set(p.v, slug);
    }
    expect(Object.keys(picks).length).toBeGreaterThan(180);
  });

  it('video akışı listesi: her parçanın başladığı saniye ve tam adresi çıkar', () => {
    const list = '#EXTM3U\n#EXT-X-MAP:URI="init.mp4"\n#EXTINF:5.25,\na.ts\n#EXTINF:4.5,\r\nhttps://b.example/b.ts\r\n#EXTINF:3,\n/c.ts\n#EXT-X-ENDLIST\n';
    const { init, segments } = parsePlaylist(list, 'https://a.example/x/list.m3u8');
    expect(init).toBe('https://a.example/x/init.mp4');
    expect(segments).toEqual([
      { start: 0, url: 'https://a.example/x/a.ts' },
      { start: 5.25, url: 'https://b.example/b.ts' },
      { start: 9.75, url: 'https://a.example/c.ts' },
    ]);
  });

  it('siyah şerit: yalnız bütün karelerde siyah olan kenar kesilir', () => {
    const W = 80;
    const H = 40;
    const frame = (x0: number, x1: number, y0: number, y1: number) => Array.from({ length: W * H }, (_, i) => (i % W >= x0 && i % W < x1 && Math.floor(i / W) >= y0 && Math.floor(i / W) < y1 ? 120 : 16));
    expect(contentBox([frame(0, W, 0, H)], W, H)).toEqual({ left: 0, top: 0, width: W, height: H });
    // Üst-alt 5 piksel şerit (+2 pay); sol yarısı karanlık ikinci kare sonucu değiştirmez
    expect(contentBox([frame(0, W, 5, 35), frame(40, W, 5, 35)], W, H)).toEqual({ left: 0, top: 7, width: W, height: 26 });
    // Şeridin içindeki kanal yazısı (2-3. satır) da gider
    const text = frame(0, W, 9, H);
    for (let x = 5; x < 40; x++) for (const y of [2, 3]) text[y * W + x] = 120;
    expect(contentBox([text], W, H)).toEqual({ left: 0, top: 11, width: W, height: H - 11 });
    // Tamamen karanlık kareler: en az yarısı kalır
    const dark = contentBox([frame(0, 0, 0, 0)], W, H);
    expect(dark.width).toBeGreaterThanOrEqual(W / 2 - 4);
    expect(dark.height).toBeGreaterThanOrEqual(H / 2 - 4);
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
