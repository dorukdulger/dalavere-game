/**
 * Hazır film kareleri paketi: Film Karesi ffmpeg ve yt-dlp kurmadan karelerle oynansın.
 *
 * npm run frames:download                → paketi GitHub Releases'ten indirir, content/frames altına kurar
 * npm run frames:download -- --file x.tar → elle indirilmiş paketi kurar
 * npm run frames:pack                    → (repo sahibi) paketi üretir: content/.cache/frames-<tarih>.tar + content/frames-pack.json
 *
 * - Karesi olan film klasörüne dokunulmaz: kendi karelerin kalır.
 * - Pakete yalnız film-frames.json'daki güncel seçimden çıkan kareler girer; elle atılanlar girmez.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { frameSignature, type FramePicks } from '../src/shared/film-frames';
import { fail, fetchPack, mb, readJson, sha256, tar } from './hazir-paket';

const CONTENT = join(process.cwd(), 'content');
const CACHE = join(CONTENT, '.cache');
const FRAMES = join(CONTENT, 'frames');
const INFO = join(CONTENT, 'frames-pack.json');
const MANIFEST = 'frames/.manifest.json';
const RELEASE = 'https://github.com/dorukdulger/dalavere-game/releases/download/memes';
/** Pakette olabilecek yollar; başka bir şey varsa paket kurulmaz */
const SAFE = /^frames\/([a-z0-9][a-z0-9-]*)\/\d\.webp$/;
const allowed = (n: string) => n === MANIFEST || SAFE.test(n);
/** macOS'un tar'ı izinli dosyaların yanına "._1.webp" gibi gizli eşler koyabilir (Mac'te listede görünmez, Linux ve Windows'ta görünür): kurulmaz */
const macTwin = (n: string) => /(^|\/)\._[^/]+$/.test(n) && allowed(n.replace(/\._([^/]+)$/, '$1'));

interface PackInfo { url: string; sha256: string; bytes: number; films: number; date: string }

const args = process.argv.slice(2);
const files = (slug: string) => (existsSync(join(FRAMES, slug)) ? readdirSync(join(FRAMES, slug)) : []);

async function pack() {
  const picks = JSON.parse(readFileSync(join(CONTENT, 'film-frames.json'), 'utf8')) as FramePicks;
  const done = readJson<Record<string, string>>(join(CONTENT, MANIFEST), {});
  const packed: Record<string, string> = {};
  const list: string[] = [];
  const stale: string[] = [];
  for (const [slug, p] of Object.entries(picks)) {
    const want = p.t.map((_, i) => `${i + 1}.webp`);
    const have = files(slug);
    if (done[slug] !== frameSignature(p) || have.length !== want.length || !want.every((f) => have.includes(f))) {
      stale.push(slug);
      continue;
    }
    packed[slug] = done[slug]!;
    list.push(...want.map((f) => `frames/${slug}/${f}`));
  }
  if (stale.length && !args.includes('--eksikle')) {
    fail(`Bu filmlerin kareleri eksik, eski ya da elle konmuş, önce "npm run frames" (onlarsız paketlemek için: npm run frames:pack -- --eksikle):\n   ${stale.join(', ')}`);
  }
  if (!list.length) fail('Paketlenecek kare yok');
  const date = new Date().toISOString().slice(0, 10);
  const name = `frames-${date}.tar`;
  const stage = join(CACHE, 'frame-pack');
  rmSync(stage, { recursive: true, force: true });
  mkdirSync(join(stage, 'frames'), { recursive: true });
  writeFileSync(join(stage, MANIFEST), JSON.stringify(packed, null, 1));
  for (const f of list) {
    mkdirSync(dirname(join(stage, f)), { recursive: true });
    copyFileSync(join(CONTENT, f), join(stage, f));
  }
  writeFileSync(join(stage, 'list.txt'), [MANIFEST, ...list].join('\n') + '\n');
  tar(['--no-xattrs', '-cf', `../${name}`, '-T', 'list.txt'], stage);
  rmSync(stage, { recursive: true, force: true });
  const out = join(CACHE, name);
  const info: PackInfo = { url: `${RELEASE}/${name}`, sha256: await sha256(out), bytes: statSync(out).size, films: Object.keys(packed).length, date };
  writeFileSync(INFO, JSON.stringify(info, null, 2) + '\n');
  console.log(`✅ ${info.films} film, ${mb(info.bytes)} → content/.cache/${name}${stale.length ? ` (${stale.length} film eksik)` : ''}`);
  console.log(`   1) GitHub'daki "memes" sürümüne yükle:  gh release upload memes content/.cache/${name}`);
  console.log('   2) Sonra content/frames-pack.json dosyasını commit\'le (indirenler dosyayı bununla doğrular)');
}

async function download() {
  const info = readJson<PackInfo | null>(INFO, null);
  const i = args.indexOf('--file');
  const given = i >= 0 ? args[i + 1] : undefined;
  if (i >= 0 && (!given || !existsSync(given))) fail(`Dosya bulunamadı: ${given ?? '(yol yazılmadı)'}`);
  if (!info) fail('content/frames-pack.json yok. Repo güncel mi? (git pull)');
  const stage = join(CACHE, 'frame-pack');
  rmSync(stage, { recursive: true, force: true });
  mkdirSync(stage, { recursive: true });
  const local = join(stage, 'frames.tar');
  if (given) writeFileSync(local, readFileSync(given));
  else await fetchPack(info, local, { what: `${info.films} filmin kareleri`, command: 'npm run frames:download', missing: 'Kareleri kendin çıkarabilirsin: npm run frames' });
  const stop = (msg: string): never => {
    rmSync(stage, { recursive: true, force: true });
    return fail(msg);
  };
  if ((await sha256(local)) !== info.sha256) stop('Paket doğrulanamadı (yarım inmiş ya da sürümler farklı). "git pull" yapıp tekrar dene.');
  const names = tar(['-tf', 'frames.tar'], stage).split(/\r?\n/).filter(Boolean);
  const bad = names.filter((n) => !allowed(n) && !macTwin(n));
  if (bad.length) stop(`Pakette beklenmeyen dosya var, kurulmadı: ${bad.slice(0, 3).join(', ')}`);
  tar(['--exclude=._*', '-xf', 'frames.tar'], stage);

  const packed = readJson<Record<string, string>>(join(stage, MANIFEST), {});
  const mine = readJson<Record<string, string>>(join(CONTENT, MANIFEST), {});
  mkdirSync(FRAMES, { recursive: true });
  let added = 0;
  let kept = 0;
  for (const slug of new Set(names.flatMap((n) => SAFE.exec(n)?.[1] ?? []))) {
    if (files(slug).length) {
      kept++;
      continue;
    }
    rmSync(join(FRAMES, slug), { recursive: true, force: true }); // boş klasör
    renameSync(join(stage, 'frames', slug), join(FRAMES, slug));
    if (packed[slug]) mine[slug] = packed[slug]!;
    added++;
  }
  writeFileSync(join(CONTENT, MANIFEST), JSON.stringify(mine, null, 1));
  rmSync(stage, { recursive: true, force: true });
  console.log(`✅ ${added} filmin kareleri kuruldu → content/frames${kept ? ` · ${kept} film zaten vardı, dokunulmadı` : ''}`);
}

void (args[0] === 'pack' ? pack() : download());
