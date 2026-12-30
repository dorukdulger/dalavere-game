/**
 * npm run memes                 → content/memes.txt'i okur, indirir, keser: content/memes/<durum>/<ad>.mp4
 * npm run memes -- --browser chrome   → X giriş isterse tarayıcı çerezleriyle (yt-dlp --cookies-from-browser)
 * npm run memes -- --placeholders     → ffmpeg ile üzerinde durum adı yazan deneme videoları: content/memes-test/
 * npm run memes -- --force            → hepsini yeniden işle
 *
 * Kurallar (GAME_DESIGN 4.4): H.264 + AAC, en fazla 720p, loudnorm. Aralık boşsa ilk 30 sn.
 * LINK_YOK satırları atlanır ve sonda listelenir. İşlenmiş ve satırı değişmemiş klip yeniden indirilmez.
 * Aynı link bir kez indirilir. Bir klibin hatası diğerlerini durdurmaz. Komutlar argüman dizisiyle çalışır.
 */
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  ALL_SITUATIONS, INSTANT_SITUATIONS, lineSignature, maxSeconds, parseMemesTxt, unknownSituations, type MemeLine,
} from '../src/shared/memes';
import { installHint } from './install-hint';
import { cropFilter } from './serit';

const ROOT = process.cwd();
const LIST = join(ROOT, 'content', 'memes.txt');
const OUT = join(ROOT, 'content', 'memes');
const TEST_OUT = join(ROOT, 'content', 'memes-test');
const CACHE = join(ROOT, 'content', '.cache');
const MANIFEST = join(OUT, '.manifest.json');
const THUMBS = join(ROOT, 'content', '.thumbs');

const args = process.argv.slice(2);
const browserIdx = args.indexOf('--browser');
const browser = browserIdx >= 0 ? args[browserIdx + 1] : undefined;
const force = args.includes('--force');

function has(cmd: string): boolean {
  return spawnSync(cmd, [cmd === 'ffmpeg' ? '-version' : '--version'], { stdio: 'ignore', shell: false }).status === 0;
}

function run(cmd: string, argv: string[]): Promise<{ ok: boolean; tail: string }> {
  return new Promise((resolve) => {
    const p = spawn(cmd, argv, { shell: false });
    let err = '';
    p.stderr.on('data', (d) => (err = (err + d).slice(-3000)));
    p.stdout.on('data', () => undefined);
    p.on('error', (e) => resolve({ ok: false, tail: String(e) }));
    p.on('close', (code) => resolve({ ok: code === 0, tail: err.trim().split('\n').slice(-4).join('\n') }));
  });
}

// En fazla 720p, oran korunur (dikey video dikey kalır). setsar=1: bazı kaynaklarda bozuk piksel oranını düzeltir.
const VIDEO_FILTER = "scale='min(1280,iw)':'min(720,ih)':force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1,fps=30";
const ENCODE = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-ac', '2', '-movflags', '+faststart'];

async function placeholders() {
  if (!has('ffmpeg')) return console.log(`❌ ffmpeg bulunamadı. ${installHint(['ffmpeg'])}`);
  const font = ['C:/Windows/Fonts/arialbd.ttf', 'C:/Windows/Fonts/arial.ttf', '/System/Library/Fonts/Supplemental/Arial Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'].find((f) => existsSync(f));
  let ok = 0;
  for (const sit of ALL_SITUATIONS) {
    const dir = join(TEST_OUT, sit);
    const file = join(dir, 'deneme.mp4');
    if (existsSync(file) && !force) continue;
    mkdirSync(dir, { recursive: true });
    const dur = (INSTANT_SITUATIONS as readonly string[]).includes(sit) ? 5 : sit.startsWith('tanitim-') ? 6 : 8;
    const hue = [...sit].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
    const fontArg = font ? `fontfile='${font.replace(':', '\\:')}':` : '';
    const text = `drawtext=${fontArg}text='${sit}':fontsize=64:fontcolor=white:borderw=4:x=(w-text_w)/2:y=(h-text_h)/2-30,` +
      `drawtext=${fontArg}text='DENEME KLIBI %{eif\\:t+1\\:d}':fontsize=34:fontcolor=yellow:borderw=3:x=(w-text_w)/2:y=(h/2)+50,hue=h=${hue}`;
    const r = await run('ffmpeg', [
      '-y', '-loglevel', 'error',
      '-f', 'lavfi', '-i', `testsrc2=size=1280x720:rate=30:duration=${dur}`,
      '-f', 'lavfi', '-i', `sine=frequency=${300 + (hue % 500)}:duration=${dur}`,
      '-vf', text, '-shortest', ...ENCODE, file,
    ]);
    if (r.ok) ok++;
    else console.log(`❌ ${sit}: ${r.tail}`);
  }
  console.log(`✅ ${ok} deneme videosu üretildi → content/memes-test/ (yalnızca /?debug=1 modunda ve gerçek klip yokken oynar)`);
}

async function main() {
  if (args.includes('--placeholders')) return placeholders();
  const missing = ['yt-dlp', 'ffmpeg'].filter((c) => !has(c));
  if (missing.length) {
    console.log(`❌ Eksik araç: ${missing.join(', ')}. ${installHint(missing)}`);
    process.exit(1);
  }
  const { entries, errors } = parseMemesTxt(readFileSync(LIST, 'utf8'));
  for (const e of errors) console.log(`⚠️  memes.txt satır ${e.line}: ${e.message}`);
  for (const e of unknownSituations(entries)) console.log(`⚠️  memes.txt satır ${e.line}: "${e.situation}" diye bir durum yok, bu klip oyunda çalmaz. Durum listesi dosyanın başında.`);
  mkdirSync(OUT, { recursive: true });
  mkdirSync(CACHE, { recursive: true });
  const manifest: Record<string, string> = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, 'utf8')) : {};

  const noLink = entries.filter((e) => !e.link);
  const withLink = entries.filter((e) => e.link);
  const key = (e: MemeLine) => `${e.situation}/${e.name}`;
  const outFile = (e: MemeLine) => join(OUT, e.situation, `${e.name}.mp4`);
  const imageFile = (e: MemeLine) => join(OUT, e.situation, `${e.name}.jpg`);
  const produced = (e: MemeLine) => existsSync(outFile(e)) || existsSync(imageFile(e));
  const todo = withLink.filter((e) => force || manifest[key(e)] !== lineSignature(e) || !produced(e));
  const unchanged = withLink.length - todo.length;

  const ok: string[] = [];
  const failed: { e: MemeLine; why: string }[] = [];
  const byLink = new Map<string, MemeLine[]>();
  for (const e of todo) byLink.set(e.link!, [...(byLink.get(e.link!) ?? []), e]);

  let i = 0;
  for (const [link, lines] of byLink) {
    i++;
    const hash = createHash('sha1').update(link).digest('hex').slice(0, 12);
    let src = readdirSync(CACHE).find((f) => f.startsWith(hash + '.') && !f.endsWith('.part'));
    if (!src) {
      console.log(`⬇️  [${i}/${byLink.size}] ${link}`);
      const dl = await run('yt-dlp', [
        '--no-playlist', '--no-progress', '-f', 'bv*[height<=1080]+ba/b', '--merge-output-format', 'mp4',
        ...(browser ? ['--cookies-from-browser', browser] : []),
        '-o', join(CACHE, `${hash}.%(ext)s`), link,
      ]);
      src = readdirSync(CACHE).find((f) => f.startsWith(hash + '.') && !f.endsWith('.part'));
      if (!dl.ok || !src) {
        // Videosuz tweet: içinde fotoğraf varsa onu indir (görseller 6 sn gösterilir)
        if (dl.tail.includes('No video could be found') && (await savePhoto(link, lines.map(imageFile)))) {
          for (const e of lines) {
            rmSync(outFile(e), { force: true });
            manifest[key(e)] = lineSignature(e);
            ok.push(key(e));
            console.log(`🖼️  ${key(e)}  (videosuz tweet: fotoğraf indirildi)`);
          }
          writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2));
          continue;
        }
        const why = dl.tail.includes('login') || dl.tail.includes('authentication') ? `${dl.tail}\n   → X giriş istiyor olabilir: npm run memes -- --browser chrome` : dl.tail;
        lines.forEach((e) => failed.push({ e, why }));
        continue;
      }
    }
    for (const e of lines) {
      mkdirSync(join(OUT, e.situation), { recursive: true });
      const r = await run('ffmpeg', [
        '-y', '-loglevel', 'error', '-ss', String(e.start), '-i', join(CACHE, src), '-t', String(e.end - e.start),
        '-vf', `${e.crop ? cropFilter(join(CACHE, src), e.start, e.end - e.start) : ''}${VIDEO_FILTER}`, '-af', `loudnorm=I=-16:TP=-1.5:LRA=11${e.volume !== 1 ? `,volume=${e.volume}` : ''}`, ...ENCODE, outFile(e),
      ]);
      if (r.ok) {
        rmSync(imageFile(e), { force: true });
        rmSync(join(THUMBS, `${key(e)}.jpg`), { force: true }); // küçük resim de yenilensin
        manifest[key(e)] = lineSignature(e);
        ok.push(key(e));
        const max = maxSeconds(e.situation);
        console.log(`✅ ${key(e)}  (${e.start}-${e.end} sn)${e.span && e.span > max ? `  ⚠️ bu durumda en fazla ${max} sn çalar, gerisi kesilir` : ''}`);
      } else failed.push({ e, why: r.tail });
    }
    writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2));
  }

  // Listeden silinen satırların eski kliplerini kaldır (yalnızca bu aracın ürettikleri; elle atılanlara dokunma)
  const current = new Set(withLink.map(key));
  const removed: string[] = [];
  for (const k of Object.keys(manifest)) {
    if (current.has(k)) continue;
    rmSync(join(OUT, `${k}.mp4`), { force: true });
    rmSync(join(OUT, `${k}.jpg`), { force: true });
    rmSync(join(THUMBS, `${k}.jpg`), { force: true });
    delete manifest[k];
    removed.push(k);
  }
  writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2));

  // Meme Kartları için küçük resimler (yalnız eksik olanlar; elle atılan dosyalar dahil)
  let thumbs = 0;
  for (const dir of readdirSync(OUT)) {
    if (dir.startsWith('.')) continue;
    let files: string[] = [];
    try {
      files = readdirSync(join(OUT, dir));
    } catch {
      continue;
    }
    for (const f of files) {
      const m = /^(.+)\.(mp4|webm|jpg|jpeg|png)$/i.exec(f);
      if (!m) continue;
      const target = join(THUMBS, dir, `${m[1]}.jpg`);
      if (existsSync(target) && !force) continue;
      mkdirSync(join(THUMBS, dir), { recursive: true });
      const video = /mp4|webm/i.test(m[2]!);
      const r = await run('ffmpeg', ['-y', '-loglevel', 'error', ...(video ? ['-ss', '1'] : []), '-i', join(OUT, dir, f), '-frames:v', '1', '-vf', 'scale=360:-2', '-q:v', '4', target]);
      if (r.ok) thumbs++;
    }
  }
  if (thumbs) console.log(`🖼️  ${thumbs} küçük resim üretildi (content/.thumbs)`);

  console.log('\n──────── Özet ────────');
  if (removed.length) console.log(`🗑️  Listeden çıkarılan ${removed.length} klip silindi: ${removed.join(', ')}`);
  console.log(`✅ Başarılı: ${ok.length}   ♻️  Değişmemiş (atlandı): ${unchanged}   ⏭️  Linksiz: ${noLink.length}   ❌ Hatalı: ${failed.length}`);
  if (noLink.length) {
    console.log('\nLINK_YOK olanlar (memes.txt içinde link ekle):');
    for (const e of noLink) console.log(`   • ${e.situation} | ${e.name}`);
  }
  if (failed.length) {
    console.log('\nHatalılar:');
    for (const f of failed) console.log(`   • ${f.e.situation} | ${f.e.name} (satır ${f.e.line})\n     ${f.why.replace(/\n/g, '\n     ')}`);
  }
}

void main();

/**
 * X/Twitter: videosuz tweetteki fotoğrafları indirir (api.fxtwitter.com üzerinden).
 * Birden çok foto varsa (ör. uzun yazının ekran görüntüleri) alt alta tek uzun görsel yapılır;
 * TV'de yukarıdan aşağı yavaşça kayarak okunur.
 */
async function savePhoto(link: string, targets: string[]): Promise<boolean> {
  const id = /(?:x|twitter)\.com\/[^/]+\/status\/(\d+)/.exec(link)?.[1];
  if (!id) return false;
  try {
    let urls: string[] = [];
    try {
      const info = (await (await fetch(`https://api.fxtwitter.com/status/${id}`)).json()) as { tweet?: { media?: { photos?: { url: string }[] } } };
      urls = (info.tweet?.media?.photos ?? []).map((p) => p.url);
    } catch {
      /* yedeğe geç */
    }
    if (!urls.length) {
      // Yedek: bazı tweetlerde fxtwitter 404 veriyor (Aralık 16, itiraf tweeti)
      try {
        const vx = (await (await fetch(`https://api.vxtwitter.com/i/status/${id}`)).json()) as { mediaURLs?: string[] };
        urls = (vx.mediaURLs ?? []).filter((u) => /\.(jpe?g|png)(\?|$)/i.test(u));
      } catch {
        /* foto yok */
      }
    }
    urls = urls.slice(0, 6);
    if (!urls.length) return false;
    const bufs: Buffer[] = [];
    for (const url of urls) {
      const res = await fetch(url);
      if (!res.ok) return false;
      bufs.push(Buffer.from(await res.arrayBuffer()));
    }
    let out = bufs[0]!;
    if (bufs.length > 1) {
      const parts = bufs.map((b, i) => {
        const f = join(CACHE, `${id}-p${i}.jpg`);
        writeFileSync(f, b);
        return f;
      });
      const stacked = join(CACHE, `${id}-stack.jpg`);
      const scale = parts.map((_, i) => `[${i}:v]scale=1080:-2,setsar=1[p${i}]`).join(';');
      const r = await run('ffmpeg', [
        '-y', '-loglevel', 'error', ...parts.flatMap((p) => ['-i', p]),
        '-filter_complex', `${scale};${parts.map((_, i) => `[p${i}]`).join('')}vstack=inputs=${parts.length}`,
        '-frames:v', '1', '-q:v', '3', stacked,
      ]);
      if (r.ok && existsSync(stacked)) out = readFileSync(stacked);
    }
    for (const t of targets) {
      mkdirSync(dirname(t), { recursive: true });
      writeFileSync(t, out);
    }
    return true;
  } catch {
    return false;
  }
}
