/**
 * Hazır klip paketi: kendi listesiyle uğraşmak istemeyen, klipleri tek dosyada indirir.
 *
 * npm run memes:download                → paketi GitHub Releases'ten indirir, content/memes altına kurar (yt-dlp / ffmpeg gerekmez)
 * npm run memes:download -- --file x.tar → elle indirilmiş paketi kurar
 * npm run memes:pack                    → (repo sahibi) paketi üretir: content/.cache/memes.tar + content/memes-pack.json
 *
 * - Var olan dosyaların üstüne yazılmaz: elle eklenen ya da kendi listenden inen klipler kalır.
 * - Aynı klip birkaç durumda çalıyorsa pakete bir kez girer; öteki yerleri memes/.copies.json yazar, kurarken kopyalanır.
 * - Pakete yalnızca memes.txt'de satırı olan güncel klipler girer; elle atılanlar ve foto sunumunun müziği (uzun ticari şarkı) girmez.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import type { IncomingMessage } from 'node:http';
import { get as httpsGet } from 'node:https';
import { dirname, join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { PHOTO_SHOW_MUSIC, lineSignature, parseMemesTxt } from '../src/shared/memes';

const CONTENT = join(process.cwd(), 'content');
const CACHE = join(CONTENT, '.cache');
const INFO = join(CONTENT, 'memes-pack.json');
const MANIFEST = 'memes/.manifest.json';
/** Pakette bir kez duran dosyanın öteki yerleri: { kopya: asıl } */
const COPIES = 'memes/.copies.json';
const TAR = 'memes.tar';
/** Pakette olabilecek yollar; başka bir şey varsa paket kurulmaz */
const SAFE = /^(memes|\.thumbs)\/[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*\.(mp4|jpg)$/;

interface PackInfo { url: string; sha256: string; bytes: number; clips: number; date: string }

const args = process.argv.slice(2);
const mb = (n: number) => `${(n / 1024 / 1024).toFixed(0)} MB`;
const readJson = <T>(f: string, fallback: T): T => (existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as T) : fallback);

function fail(msg: string): never {
  console.log(`❌ ${msg}`);
  process.exit(1);
}

/** tar: Windows 10+, macOS ve Linux'ta hazır gelir. Yollar göreli verilir (GNU tar "C:" yolunu sunucu sanar). */
function tar(argv: string[], cwd: string): string {
  const r = spawnSync('tar', argv, { cwd, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  if (r.status !== 0) fail(`tar çalışmadı: ${r.error?.message ?? r.stderr}`);
  return r.stdout;
}

async function sha256(file: string): Promise<string> {
  const h = createHash('sha256');
  for await (const chunk of createReadStream(file)) h.update(chunk as Buffer);
  return h.digest('hex');
}

async function pack() {
  const manifest = readJson<Record<string, string>>(join(CONTENT, MANIFEST), {});
  const { entries } = parseMemesTxt(readFileSync(join(CONTENT, 'memes.txt'), 'utf8'));
  const files: string[] = [];
  const packed: Record<string, string> = {};
  const stale: string[] = [];
  for (const e of entries) {
    if (!e.link || e.situation === PHOTO_SHOW_MUSIC) continue;
    const key = `${e.situation}/${e.name}`;
    const clip = [`memes/${key}.mp4`, `memes/${key}.jpg`].find((f) => existsSync(join(CONTENT, f)));
    if (!clip || manifest[key] !== lineSignature(e)) {
      stale.push(key);
      continue;
    }
    packed[key] = manifest[key]!;
    files.push(clip);
    if (existsSync(join(CONTENT, '.thumbs', `${key}.jpg`))) files.push(`.thumbs/${key}.jpg`);
  }
  if (stale.length) fail(`Bu klipler eksik ya da eski, önce "npm run memes": ${stale.join(', ')}`);
  const first = new Map<string, string>();
  const copies: Record<string, string> = {};
  for (const f of files) {
    const hash = await sha256(join(CONTENT, f));
    const same = first.get(hash);
    if (same) copies[f] = same;
    else first.set(hash, f);
  }
  mkdirSync(CACHE, { recursive: true });
  const stage = join(CACHE, 'pack');
  rmSync(stage, { recursive: true, force: true });
  mkdirSync(join(stage, 'memes'), { recursive: true });
  writeFileSync(join(stage, COPIES), JSON.stringify(copies, null, 2));
  writeFileSync(join(stage, MANIFEST), JSON.stringify(packed, null, 2));
  writeFileSync(join(CACHE, 'pack.txt'), [...first.values()].join('\n') + '\n');
  tar(['-cf', `.cache/${TAR}`, '-C', '.cache/pack', MANIFEST, COPIES, '-C', '../..', '-T', '.cache/pack.txt'], CONTENT);
  rmSync(stage, { recursive: true, force: true });
  rmSync(join(CACHE, 'pack.txt'));
  const out = join(CACHE, TAR);
  const old = readJson<Partial<PackInfo>>(INFO, {});
  const info: PackInfo = {
    url: old.url ?? 'https://github.com/dorukdulger/dalavere-game/releases/download/memes/memes.tar',
    sha256: await sha256(out),
    bytes: statSync(out).size,
    clips: Object.keys(packed).length,
    date: new Date().toISOString().slice(0, 10),
  };
  writeFileSync(INFO, JSON.stringify(info, null, 2) + '\n');
  console.log(`✅ ${info.clips} klip, ${mb(info.bytes)} → content/.cache/${TAR}`);
  console.log(`   1) GitHub'da "memes" etiketli sürüme yükle:  gh release create memes content/.cache/${TAR} --title "Hazır klip paketi"`);
  console.log(`      (sürüm zaten varsa: gh release upload memes content/.cache/${TAR} --clobber)`);
  console.log('   2) content/memes-pack.json dosyasını commit\'le (indirenler dosyayı bununla doğrular)');
}

/**
 * Yönlendirmeleri izleyen GET. fetch yerine node:https: bazı ağlarda IPv6 sorgusu 12 sn takılıyor, fetch ise 10 sn'de vazgeçiyor.
 * GitHub yalnız IPv4 olduğu için önce IPv4 sorulur; o olmazsa sistemin kendi yolu denenir.
 */
function open(url: string, family: 0 | 4, hops = 5): Promise<IncomingMessage> {
  return new Promise((ok, no) => {
    if (!url.startsWith('https:')) return no(new Error('şifresiz adres kabul edilmez'));
    const req = httpsGet(url, { family }, (res) => {
      const { statusCode = 0, headers } = res;
      if (statusCode < 300 || statusCode >= 400 || !headers.location) return ok(res);
      res.resume();
      if (!hops) return no(new Error('çok fazla yönlendirme'));
      open(new URL(headers.location, url).href, family, hops - 1).then(ok, no);
    });
    // Hem bağlanırken hem indirirken: 30 sn hiç veri gelmezse vazgeç
    req.setTimeout(30_000, () => req.destroy(new Error('30 saniyedir yanıt yok')));
    req.on('error', no);
  });
}

async function connect(url: string): Promise<IncomingMessage> {
  const order = [4, 0, 4] as const;
  for (const [i, family] of order.entries()) {
    try {
      return await open(url, family);
    } catch (e) {
      if (i === order.length - 1) fail(`GitHub'a bağlanılamadı (${e instanceof Error ? e.message : String(e)}). ${BY_HAND(url)}`);
      console.log('   Bağlanılamadı, tekrar deneniyor…');
    }
  }
  throw new Error('buraya gelinmez');
}

const BY_HAND = (url: string) => `Biraz sonra tekrar dene ya da dosyayı tarayıcıdan indir:\n   ${url}\n   npm run memes:download -- --file memes.tar`;

async function fetchPack(info: PackInfo, to: string) {
  console.log(`⬇️  ${info.clips} klip indiriliyor (${mb(info.bytes)})…`);
  const res = await connect(info.url);
  if (res.statusCode === 404) fail('Hazır paket henüz yayınlanmamış. Klipleri listeden indirebilirsin: npm run memes');
  if (res.statusCode !== 200) fail(`İndirilemedi (HTTP ${res.statusCode}): ${info.url}`);
  let got = 0;
  let shown = 0;
  const progress = new Transform({
    transform(chunk: Buffer, _enc, done) {
      got += chunk.length;
      const pct = Math.floor((got / info.bytes) * 10) * 10;
      if (pct > shown) console.log(`   %${(shown = pct)}`);
      done(null, chunk);
    },
  });
  await pipeline(res, progress, createWriteStream(to)).catch((e: unknown) => {
    rmSync(to, { force: true });
    fail(`İndirme yarıda kaldı (${e instanceof Error ? e.message : String(e)}). ${BY_HAND(info.url)}`);
  });
}

async function download() {
  const info = readJson<PackInfo | null>(INFO, null);
  const i = args.indexOf('--file');
  const given = i >= 0 ? args[i + 1] : undefined;
  if (i >= 0 && (!given || !existsSync(given))) fail(`Dosya bulunamadı: ${given ?? '(yol yazılmadı)'}`);
  if (!info) fail('content/memes-pack.json yok. Repo güncel mi? (git pull)');
  mkdirSync(CACHE, { recursive: true });
  const file = given ?? join(CACHE, `${TAR}.part`);
  if (!given) await fetchPack(info, file);
  if ((await sha256(file)) !== info.sha256) {
    if (!given) rmSync(file, { force: true });
    fail('Paket doğrulanamadı (yarım inmiş ya da sürümler farklı). "git pull" yapıp tekrar dene.');
  }
  const stage = join(CACHE, 'pack');
  rmSync(stage, { recursive: true, force: true });
  mkdirSync(stage, { recursive: true });
  const local = join(stage, TAR);
  if (given) writeFileSync(local, readFileSync(given));
  else renameSync(file, local);
  const names = tar(['-tf', TAR], stage).split(/\r?\n/).filter(Boolean);
  const bad = names.filter((n) => n !== MANIFEST && n !== COPIES && !SAFE.test(n));
  if (bad.length) fail(`Pakette beklenmeyen dosya var, kurulmadı: ${bad.slice(0, 3).join(', ')}`);
  tar(['-xf', TAR], stage);
  const packedFiles = names.filter((n) => SAFE.test(n));
  for (const [to, from] of Object.entries(readJson<Record<string, string>>(join(stage, COPIES), {}))) {
    if (!SAFE.test(to) || !names.includes(from) || !SAFE.test(from)) fail(`Pakette beklenmeyen kopya var, kurulmadı: ${to}`);
    mkdirSync(dirname(join(stage, to)), { recursive: true });
    copyFileSync(join(stage, from), join(stage, to));
    packedFiles.push(to);
  }

  // Var olanın üstüne yazma; yalnız yeni kurulan klipler "npm run memes" tarafından bilinir sayılsın
  const packed = readJson<Record<string, string>>(join(stage, MANIFEST), {});
  const mine = readJson<Record<string, string>>(join(CONTENT, MANIFEST), {});
  let added = 0;
  let kept = 0;
  for (const n of packedFiles) {
    const m = /^memes\/(.+)\.(mp4|jpg)$/.exec(n);
    const taken = m ? ['mp4', 'jpg', 'jpeg', 'png', 'webm'].some((x) => existsSync(join(CONTENT, 'memes', `${m[1]}.${x}`))) : existsSync(join(CONTENT, n));
    if (taken) {
      if (m) kept++;
      continue;
    }
    mkdirSync(dirname(join(CONTENT, n)), { recursive: true });
    renameSync(join(stage, n), join(CONTENT, n));
    if (!m) continue;
    added++;
    if (packed[m[1]!]) mine[m[1]!] = packed[m[1]!]!;
  }
  mkdirSync(join(CONTENT, 'memes'), { recursive: true });
  writeFileSync(join(CONTENT, MANIFEST), JSON.stringify(mine, null, 2));
  rmSync(stage, { recursive: true, force: true });
  console.log(`✅ ${added} klip kuruldu → content/memes${kept ? ` · ${kept} klip zaten vardı, dokunulmadı` : ''}`);
  console.log('   Foto sunumunun müziği pakette yok (ticari şarkı): istersen "npm run memes" onu listeden indirir. Müziksiz de her şey çalışır.');
}

void (args[0] === 'pack' ? pack() : download());
