/**
 * npm run frames              → content/films.json'daki filmlerin karelerini TMDB'den indirir: content/frames/<film>/1..4.webp
 * npm run frames -- --force   → inmiş olanları da yeniden indirir
 *
 * Ücretsiz TMDB anahtarı gerekir: themoviedb.org → hesap aç → Ayarlar → API. Proje klasöründeki .env dosyasına yaz:
 *   TMDB_API_KEY=...        ("API Key" ya da uzun "Read Access Token", ikisi de olur)
 *
 * Kareler repoya konmaz (.gitignore), herkes kendi anahtarıyla indirir. Emin olunamayan film atlanır ve sonda listelenir;
 * films.json'da o filme "tmdb": <numara> yazınca doğrudan o alınır. Kendi karelerini klasöre elle de atabilirsin.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { MIN_FRAMES, filmSlug, pickBackdrops, pickMatch, type FilmRef, type TmdbImage, type TmdbResult } from '../src/shared/film-frames';

const API = 'https://api.themoviedb.org/3';
const IMG = 'https://image.tmdb.org/t/p/w1280';
const OUT = join(process.cwd(), 'content', 'frames');
/** Aynı anda işlenen film */
const PARALLEL = 6;
const force = process.argv.includes('--force');

if (existsSync('.env')) process.loadEnvFile('.env');
const key = process.env.TMDB_API_KEY?.trim() ?? '';

class BadKey extends Error {}

async function api<T>(path: string, params: Record<string, string> = {}): Promise<T> {
  const url = new URL(API + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const bearer = key.length > 40;
  if (!bearer) url.searchParams.set('api_key', key);
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, bearer ? { headers: { authorization: `Bearer ${key}` } } : {});
    if (res.ok) return (await res.json()) as T;
    if (res.status === 401) throw new BadKey();
    if ((res.status !== 429 && res.status < 500) || attempt >= 4) throw new Error(`TMDB ${path}: HTTP ${res.status}`);
    await new Promise((r) => setTimeout(r, 1000 * attempt));
  }
}

async function find(film: FilmRef): Promise<number | null> {
  if (film.tmdb) return film.tmdb;
  const kind = film.tv ? 'tv' : 'movie';
  for (const query of new Set([film.en ?? film.tr, film.tr])) {
    // Önce yılıyla (aynı adlı çok film var), olmazsa yılsız ara
    const year: Record<string, string> = film.year ? { [film.tv ? 'first_air_date_year' : 'primary_release_year']: String(film.year) } : {};
    for (const extra of [year, {}]) {
      const r = await api<{ results: TmdbResult[] }>(`/search/${kind}`, { query, language: 'tr-TR', ...extra });
      const hit = pickMatch(r.results, film);
      if (hit) return hit.id;
    }
  }
  return null;
}

/** Sonuç: kare sayısı; bulunamadıysa sebep */
async function grab(film: FilmRef): Promise<number | string> {
  const id = await find(film);
  if (!id) return 'TMDB\'de emin olunan eşleşme yok';
  const { backdrops } = await api<{ backdrops: TmdbImage[] }>(`/${film.tv ? 'tv' : 'movie'}/${id}/images`, { include_image_language: 'null' });
  const picks = pickBackdrops(backdrops);
  if (picks.length < MIN_FRAMES) return `yalnızca ${picks.length} uygun kare var`;
  const dir = join(OUT, filmSlug(film.tr));
  const part = `${dir}.part`;
  rmSync(part, { recursive: true, force: true });
  mkdirSync(part, { recursive: true });
  await Promise.all(picks.map(async (p, i) => {
    const res = await fetch(IMG + p.file_path);
    if (!res.ok) throw new Error(`kare inmedi: HTTP ${res.status}`);
    const webp = await sharp(Buffer.from(await res.arrayBuffer())).webp({ quality: 78 }).toBuffer();
    writeFileSync(join(part, `${i + 1}.webp`), webp);
  }));
  // Yarım kalan film oyuna girmesin: hepsi inince tek seferde yerine geçer
  rmSync(dir, { recursive: true, force: true });
  renameSync(part, dir);
  return picks.length;
}

async function main() {
  if (!key) {
    console.log('❌ TMDB anahtarı yok. Ücretsiz: https://www.themoviedb.org/settings/api');
    console.log('   Sonra .env.example dosyasını .env adıyla kopyalayıp içine yaz:  TMDB_API_KEY=anahtarın');
    console.log('   (Anahtarsız da oynanır: kareler yerine emoji soruları gelir.)');
    process.exit(1);
  }
  const all = JSON.parse(readFileSync(join(process.cwd(), 'content', 'films.json'), 'utf8')) as (FilmRef & { isSeries?: boolean })[];
  const films = all.filter((f) => !f.isSeries);
  const has = (f: FilmRef) => existsSync(join(OUT, filmSlug(f.tr))) && readdirSync(join(OUT, filmSlug(f.tr))).length > 0;
  const todo = films.filter((f) => force || !has(f));
  console.log(`🎬 ${films.length} film · ${films.length - todo.length} hazır · ${todo.length} indirilecek`);
  mkdirSync(OUT, { recursive: true });
  const missed: string[] = [];
  let ok = 0;
  let next = 0;
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    while (next < todo.length) {
      const film = todo[next++]!;
      try {
        const r = await grab(film);
        if (typeof r === 'number') ok++;
        else missed.push(`${film.tr} (${film.year ?? '?'}): ${r}`);
      } catch (e) {
        if (e instanceof BadKey) throw e;
        missed.push(`${film.tr}: ${e instanceof Error ? e.message : String(e)}`);
      }
      if ((ok + missed.length) % 25 === 0) console.log(`   ${ok + missed.length}/${todo.length}`);
    }
  }));
  console.log(`\n✅ ${ok} filmin kareleri indi → content/frames`);
  if (missed.length) console.log(`⏭️  Karesi olmayan ${missed.length} film (oyunda sorulmaz):\n${missed.map((m) => `   • ${m}`).join('\n')}`);
  console.log('\nThis product uses the TMDB API but is not endorsed or certified by TMDB.');
}

main().catch((e: unknown) => {
  console.log(e instanceof BadKey ? '❌ TMDB anahtarı geçersiz: .env içindeki TMDB_API_KEY değerini kontrol et.' : `❌ ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
