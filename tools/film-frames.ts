/**
 * npm run frames              → content/film-frames.json'daki kareleri videolardan çıkarır: content/frames/<film>/1..4.webp
 * npm run frames -- --force   → inmiş olanları da yeniden çıkarır
 * npm run frames -- shrek gora → yalnız bu filmler
 *
 * Kareler filmlerin YouTube'daki fragmanlarından (eski Türk filmlerinde filmin kendisinden) alınır: gerçek sahne, afiş değil.
 * Her film için hangi videonun hangi saniyeleri olduğu elle seçildi, ZORDAN KOLAYA sıralı. Video bütün olarak inmez, yalnız o anlar okunur.
 * yt-dlp ve ffmpeg gerekir (npm run memes ile aynı araçlar). Kareler repoya konmaz (.gitignore).
 * Araç kurmadan hazır kareler: npm run frames:download (tools/frame-pack.ts).
 *
 * Kendi karelerin: content/frames/<film>/ klasörüne .jpg / .png at; içinde bunlardan olan klasöre dokunulmaz.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { contentBox, frameSignature, parsePlaylist, type FramePicks } from '../src/shared/film-frames';
import { installHint } from './install-hint';

const OUT = join(process.cwd(), 'content', 'frames');
/** Hangi klasör hangi seçimden çıktı: seçim değişince yalnız o film yenilenir */
const MANIFEST = join(OUT, '.manifest.json');
/** Aynı anda işlenen film */
const PARALLEL = 5;
const TRIES = 3;
const WIDTH = 1280;
/** Önce akış (m3u8): düz dosya adresleri bazı kanallarda 403 veriyor */
const FORMAT = 'bv[height<=1080][protocol^=m3u8][vcodec^=avc1]/bv[height<=1080][protocol^=m3u8]/bv[height<=1080]/b';

const args = process.argv.slice(2);
const force = args.includes('--force');
const only = args.filter((a) => !a.startsWith('--'));

function run(cmd: string, argv: string[], input?: Buffer): Promise<Buffer> {
  return new Promise((ok, no) => {
    const p = spawn(cmd, argv, { shell: false });
    p.stdin.on('error', () => undefined); // ffmpeg kareyi alınca girişi erken kapatır
    p.stdin.end(input);
    const out: Buffer[] = [];
    let err = '';
    const timer = setTimeout(() => p.kill(), 90_000);
    p.stdout.on('data', (d: Buffer) => out.push(d));
    p.stderr.on('data', (d) => (err = (err + d).slice(-400)));
    p.on('error', no);
    p.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0 && out.length) ok(Buffer.concat(out));
      else no(new Error(err.trim().split('\n').pop() || `${cmd} yanıt vermedi`));
    });
  });
}

async function get(url: string): Promise<Buffer> {
  const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`video parçası inmedi (HTTP ${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}

/**
 * Videonun t. saniyesindeki kareler (png). Akışta (m3u8) ffmpeg'e ileri sardırılmaz: birkaç saniye yanlış yere düşüyor.
 * Onun yerine o anın parçası listeden bulunup indirilir, kare parçanın içinden alınır.
 */
async function shotsAt(url: string, times: number[]): Promise<Buffer[]> {
  const png = ['-frames:v', '1', '-c:v', 'png', '-f', 'image2pipe', '-'];
  if (!url.includes('.m3u8')) return Promise.all(times.map((t) => run('ffmpeg', ['-loglevel', 'error', '-ss', String(t), '-i', url, ...png])));
  const { init, segments } = parsePlaylist((await get(url)).toString('utf8'), url);
  const head = init ? await get(init) : Buffer.alloc(0);
  return Promise.all(times.map(async (t) => {
    const i = segments.filter((s) => s.start <= t).length - 1;
    if (i < 0) throw new Error(`video ${t}. saniyeyi içermiyor`);
    // Sonraki parça da: an tam sınıra denk gelebilir
    const parts = await Promise.all(segments.slice(i, i + 2).map((s) => get(s.url)));
    return run('ffmpeg', ['-loglevel', 'error', '-i', 'pipe:0', '-ss', (t - segments[i]!.start).toFixed(3), ...png], Buffer.concat([head, ...parts]));
  }));
}

async function extract(slug: string, pick: FramePicks[string]) {
  const page = `https://www.youtube.com/watch?v=${pick.v}`;
  const url = (await run('yt-dlp', ['--no-warnings', '--no-playlist', '-f', FORMAT, '-g', page])).toString().trim().split('\n')[0]!.trim();
  const shots = await shotsAt(url, pick.t);
  // Siyah şeritler: dört karenin hepsinde siyah olan kenar kesilir (tek karedeki karanlık sahne şerit sanılmasın)
  const grays = await Promise.all(shots.map((s) => sharp(s).greyscale().raw().toBuffer({ resolveWithObject: true })));
  const { width, height } = grays[0]!.info;
  const box = contentBox(grays.map((g) => g.data), width, height);
  const part = join(OUT, `${slug}.part`);
  rmSync(part, { recursive: true, force: true });
  mkdirSync(part, { recursive: true });
  await Promise.all(shots.map((s, i) => sharp(s).extract(box).resize({ width: WIDTH }).webp({ quality: 80 }).toFile(join(part, `${i + 1}.webp`))));
  // Yarım kalan film oyuna girmesin: hepsi hazır olunca tek seferde yerine geçer
  const dir = join(OUT, slug);
  rmSync(dir, { recursive: true, force: true });
  renameSync(part, dir);
}

async function main() {
  const missing = ['yt-dlp', 'ffmpeg'].filter((c) => spawnSync(c, [c === 'ffmpeg' ? '-version' : '--version'], { stdio: 'ignore' }).status !== 0);
  if (missing.length) {
    console.log(`❌ Eksik araç: ${missing.join(', ')}. ${installHint(missing)}`);
    console.log('   Araç kurmadan hazır kareler: npm run frames:download');
    console.log('   (Karesiz de oynanır: kareler yerine emoji soruları gelir.)');
    process.exit(1);
  }
  const picks = JSON.parse(readFileSync(join(process.cwd(), 'content', 'film-frames.json'), 'utf8')) as FramePicks;
  mkdirSync(OUT, { recursive: true });
  const done = existsSync(MANIFEST) ? (JSON.parse(readFileSync(MANIFEST, 'utf8')) as Record<string, string>) : {};
  const files = (slug: string) => (existsSync(join(OUT, slug)) ? readdirSync(join(OUT, slug)) : []);
  const own = (slug: string) => files(slug).some((f) => !/^\d\.webp$/.test(f));
  const unknown = only.filter((s) => !picks[s]);
  if (unknown.length) console.log(`⚠️  film-frames.json'da yok: ${unknown.join(', ')}`);
  // Listeden silinen filmin inmiş kareleri de gider (kendi karesi olan klasöre dokunulmaz)
  const gone = only.length ? [] : Object.keys(done).filter((s) => !picks[s]);
  for (const s of gone) {
    if (!own(s)) rmSync(join(OUT, s), { recursive: true, force: true });
    delete done[s];
  }
  if (gone.length) {
    writeFileSync(MANIFEST, JSON.stringify(done, null, 1));
    console.log(`🧹 Listeden çıkan ${gone.length} filmin kareleri silindi`);
  }
  const all = Object.keys(picks).filter((s) => !only.length || only.includes(s));
  const todo = all.filter((s) => !own(s) && (force || files(s).length < picks[s]!.t.length || done[s] !== frameSignature(picks[s]!)));
  console.log(`🎬 ${all.length} film · ${all.length - todo.length} hazır · ${todo.length} çıkarılacak`);
  const missed: string[] = [];
  let ok = 0;
  let next = 0;
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    while (next < todo.length) {
      const slug = todo[next++]!;
      for (let i = 1; i <= TRIES; i++) {
        try {
          await extract(slug, picks[slug]!);
          done[slug] = frameSignature(picks[slug]!);
          writeFileSync(MANIFEST, JSON.stringify(done, null, 1));
          ok++;
          break;
        } catch (e) {
          rmSync(join(OUT, `${slug}.part`), { recursive: true, force: true });
          if (i === TRIES) missed.push(`${slug}: ${e instanceof Error ? e.message : String(e)}`);
          else await new Promise((r) => setTimeout(r, 1500 * i));
        }
      }
      if ((ok + missed.length) % 25 === 0) console.log(`   ${ok + missed.length}/${todo.length}`);
    }
  }));
  console.log(`\n✅ ${ok} filmin kareleri hazır → content/frames`);
  if (missed.length) console.log(`⏭️  Çıkarılamayan ${missed.length} film (yeniden çalıştırınca tekrar denenir):\n${missed.map((m) => `   • ${m}`).join('\n')}`);
}

void main();
