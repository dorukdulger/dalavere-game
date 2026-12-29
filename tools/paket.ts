/**
 * Kod bilmeyenler için indirilip çift tıklanan paketleri üretir: Node.js, oyun, klipler ve film kareleri tek zip'te.
 *
 * npm run paket                          → Windows, Mac ve Linux paketleri: paket/
 * npm run paket -- windows               → yalnız biri (windows, mac, linux)
 * npm run paket -- --klip-paketi x.tar   → klipleri indirmek yerine elindeki memes.tar'dan kurar
 * npm run paket -- --kare-paketi x.tar   → film kareleri için aynısı
 *
 * macOS ya da Linux'ta çalışır (`zip` ve `tar` gerekir). Yayınlarken bunu GitHub Actions çalıştırır (.github/workflows/surum.yml).
 * - Pakete yalnız git'teki içerik, parmak izi doğrulanmış klip paketi ve kare paketi girer: data/, kendi jeneriğin, kliplerin ve karelerin GİRMEZ.
 * - Node.js nodejs.org'dan iner ve buradaki parmak iziyle doğrulanır. Sürümü yükseltince SHASUMS256.txt'ten yenilerini yaz.
 */
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { build } from 'vite';

const NODE = 'v24.24.0';
const NODE_SHA: Record<string, string> = {
  'win-x64/node.exe': '48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e',
  [`node-${NODE}-darwin-arm64.tar.gz`]: 'a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14',
  [`node-${NODE}-darwin-x64.tar.gz`]: '584e8ea7a28ae61bd74d550c23883026b6febf7c0def35588a0ff62128875272',
  [`node-${NODE}-linux-x64.tar.gz`]: 'dde10a3a9dc4b3a942ecd0aef322dd9ed3ad869eebe7988cfba8101efd6ea937',
};

interface Target {
  zip: string;
  launcher: string;
  /** npm'in işletim sistemi adı ve işlemciler (sharp'ın hazır dosyaları için) */
  os: string;
  cpus: string[];
  /** Node dosyası → paketteki adı */
  node: [string, string][];
}
const TARGETS: Record<string, Target> = {
  windows: { zip: 'Dalavere-Windows', launcher: 'Dalavere.bat', os: 'win32', cpus: ['x64'], node: [['win-x64/node.exe', 'node.exe']] },
  mac: {
    zip: 'Dalavere-Mac', launcher: 'Dalavere.command', os: 'darwin', cpus: ['arm64', 'x64'],
    node: [[`node-${NODE}-darwin-arm64.tar.gz`, 'node-arm64'], [`node-${NODE}-darwin-x64.tar.gz`, 'node-x64']],
  },
  linux: { zip: 'Dalavere-Linux', launcher: 'dalavere.sh', os: 'linux', cpus: ['x64'], node: [[`node-${NODE}-linux-x64.tar.gz`, 'node']] },
};

const ROOT = process.cwd();
const OUT = join(ROOT, 'paket');
const WORK = join(OUT, '.calisma');
const args = process.argv.slice(2);
const tarOf = (flag: string) => (args.includes(flag) ? resolve(args[args.indexOf(flag) + 1] ?? '') : null);
const clipTar = tarOf('--klip-paketi');
const frameTar = tarOf('--kare-paketi');
const names = args.filter((a, i) => !a.startsWith('--') && !['--klip-paketi', '--kare-paketi'].includes(args[i - 1] ?? ''));
const wanted = names.length ? names : Object.keys(TARGETS);

const sha256 = (b: Buffer) => createHash('sha256').update(b).digest('hex');

function run(cmd: string, argv: string[], cwd: string): Promise<void> {
  return new Promise((ok, no) => {
    const p = spawn(cmd, argv, { cwd, stdio: ['ignore', 'ignore', 'inherit'] });
    p.on('error', no);
    p.on('close', (code) => (code === 0 ? ok() : no(new Error(`${cmd} ${argv[0]} hata verdi (${code})`))));
  });
}

function* walk(dir: string): Generator<string> {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) yield* walk(join(dir, e.name));
    else yield join(dir, e.name);
  }
}

/** Büyük ekran ve telefon sayfaları + tek dosyalık sunucu (tsx ve esbuild pakete girmez) */
async function buildApp(to: string) {
  await build({ root: ROOT, logLevel: 'warn', build: { outDir: join(to, 'dist'), emptyOutDir: true } });
  await build({
    root: ROOT, configFile: false, logLevel: 'warn', publicDir: false,
    ssr: { noExternal: true, external: ['sharp', 'libheif-js', 'vite', 'bufferutil', 'utf-8-validate'] },
    build: { ssr: 'src/server/main.ts', outDir: join(to, 'sunucu'), rollupOptions: { output: { entryFileNames: 'main.mjs' } } },
  });
  // HEIC çözücü: 9 MB'lık paketten yalnız kullanılan dosyalar
  for (const f of ['package.json', 'LICENSE', 'wasm-bundle.js', 'libheif-wasm/libheif-bundle.js', 'libheif-wasm/LICENSE']) {
    mkdirSync(dirname(join(to, 'node_modules', 'libheif-js', f)), { recursive: true });
    copyFileSync(join(ROOT, 'node_modules', 'libheif-js', f), join(to, 'node_modules', 'libheif-js', f));
  }
  const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { version: string };
  writeFileSync(join(to, 'package.json'), `${JSON.stringify({ name: 'dalavere', version, private: true, type: 'module' }, null, 2)}\n`);
}

/** Git'teki içerik + doğrulanmış klip ve kare paketleri. Aynı klip pakette bir kez durur, kalanını ilk açılış kopyalar (server/home.ts). */
async function buildContent(to: string) {
  const tracked = execFileSync('git', ['ls-files', '-z', 'content'], { cwd: ROOT, encoding: 'utf8' }).split('\0').filter(Boolean);
  for (const f of tracked) {
    mkdirSync(dirname(join(to, f)), { recursive: true });
    copyFileSync(join(ROOT, f), join(to, f));
  }
  const tool = (file: string, given: string | null) => run(process.execPath, ['--import', import.meta.resolve('tsx'), join(ROOT, 'tools', file), ...(given ? ['--file', given] : [])], to);
  await Promise.all([tool('meme-pack.ts', clipTar), tool('frame-pack.ts', frameTar)]);
  const content = join(to, 'content');
  rmSync(join(content, '.cache'), { recursive: true, force: true });
  const first = new Map<string, string>();
  const copies: Record<string, string> = {};
  for (const file of [...walk(join(content, 'memes')), ...walk(join(content, '.thumbs'))].sort()) {
    if (!/\.(mp4|jpg)$/.test(file)) continue;
    const name = relative(content, file).split('\\').join('/');
    const hash = sha256(readFileSync(file));
    const same = first.get(hash);
    if (same) {
      copies[name] = same;
      rmSync(file);
    } else first.set(hash, name);
  }
  writeFileSync(join(content, 'memes', '.copies.json'), JSON.stringify(copies, null, 1));
  console.log(`🎬 ${first.size} dosya, ${Object.keys(copies).length} kopya ilk açılışta tamamlanacak`);
}

async function addNode(file: string, to: string, licenseTo: string) {
  const res = await fetch(`https://nodejs.org/dist/${NODE}/${file}`);
  if (!res.ok) throw new Error(`Node.js indirilemedi: ${file} (HTTP ${res.status})`);
  const body = Buffer.from(await res.arrayBuffer());
  if (sha256(body) !== NODE_SHA[file]) throw new Error(`Node.js dosyasının parmak izi tutmuyor: ${file}`);
  if (file.endsWith('.exe')) return writeFileSync(to, body);
  const dir = join(WORK, file.replace('.tar.gz', ''));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'node.tar.gz'), body);
  await run('tar', ['-xzf', 'node.tar.gz', '--strip-components=1'], dir);
  copyFileSync(join(dir, 'bin', 'node'), to);
  chmodSync(to, 0o755);
  copyFileSync(join(dir, 'LICENSE'), licenseTo);
}

/** sharp'ın o işletim sistemine ait dosyaları; package-lock.json'daki parmak izleriyle doğrulanarak iner */
async function addSharp(name: string, t: Target, to: string) {
  for (const cpu of t.cpus) {
    const dir = join(WORK, `sharp-${name}-${cpu}`);
    mkdirSync(dir, { recursive: true });
    for (const f of ['package.json', 'package-lock.json']) copyFileSync(join(ROOT, f), join(dir, f));
    await run('npm', ['ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund', '--loglevel=error', `--os=${t.os}`, `--cpu=${cpu}`, '--libc=glibc'], dir);
    if (!readdirSync(join(dir, 'node_modules', '@img')).includes(`sharp-${t.os}-${cpu}`)) throw new Error(`sharp ${t.os}-${cpu} inmedi`);
    for (const m of ['sharp', '@img', 'detect-libc', 'semver']) cpSync(join(dir, 'node_modules', m), join(to, 'node_modules', m), { recursive: true, filter: (f) => !f.includes('linuxmusl') });
  }
}

/** Tek dosyaya gömülen kütüphanelerin lisansları (MIT vb. metnin dağıtımda kalmasını ister) */
function thirdParty(): string {
  const lock = JSON.parse(readFileSync(join(ROOT, 'package-lock.json'), 'utf8')) as { packages: Record<string, { version?: string; license?: string; dev?: boolean; optional?: boolean }> };
  const parts: string[] = [];
  for (const [path, p] of Object.entries(lock.packages)) {
    if (!path || p.dev || p.optional || !existsSync(join(ROOT, path))) continue;
    const file = readdirSync(join(ROOT, path)).find((f) => /^(licen[cs]e|ofl)/i.test(f));
    parts.push(`${path.replace(/^.*node_modules\//, '')} ${p.version} (${p.license})\n\n${file ? readFileSync(join(ROOT, path, file), 'utf8').trim() : ''}`);
  }
  return parts.join(`\n\n${'-'.repeat(70)}\n\n`);
}

async function pack(name: string, shared: string) {
  const t = TARGETS[name]!;
  const top = join(WORK, name, 'Dalavere');
  const app = join(top, 'uygulama');
  cpSync(shared, app, { recursive: true });
  await Promise.all([
    addSharp(name, t, app),
    ...t.node.map(([file, as]) => addNode(file, join(app, as), join(app, 'NODE-LISANSI.txt'))),
  ]);
  if (name === 'windows') writeFileSync(join(app, 'NODE-LISANSI.txt'), `Node.js ${NODE}: https://github.com/nodejs/node/blob/${NODE}/LICENSE\n`);
  writeFileSync(join(app, 'KUTUPHANELER.txt'), thirdParty());
  copyFileSync(join(ROOT, 'LICENSE'), join(app, 'LISANS.txt'));
  const from = join(ROOT, 'tools', 'paket');
  copyFileSync(join(from, t.launcher), join(top, t.launcher));
  if (name !== 'windows') chmodSync(join(top, t.launcher), 0o755);
  copyFileSync(join(from, `OKU-BENI-${name}.txt`), join(top, 'OKU-BENI.txt'));
  const zip = join(OUT, `${t.zip}.zip`);
  rmSync(zip, { force: true });
  await run('zip', ['-rqX', '-n', '.mp4:.jpg:.mp3:.webp:.woff2', zip, 'Dalavere'], join(WORK, name));
  console.log(`📦 ${relative(ROOT, zip)}  ${(statSync(zip).size / 1024 / 1024).toFixed(0)} MB`);
}

const unknown = wanted.filter((w) => !TARGETS[w]);
if (unknown.length) {
  console.log(`❌ Bilinmeyen paket: ${unknown.join(', ')}. Seçenekler: ${Object.keys(TARGETS).join(', ')}`);
  process.exit(1);
}
rmSync(WORK, { recursive: true, force: true });
const shared = join(WORK, 'ortak');
mkdirSync(shared, { recursive: true });
await Promise.all([buildApp(shared), buildContent(shared)]);
await Promise.all(wanted.map((w) => pack(w, shared)));
if (!args.includes('--klasor-kalsin')) rmSync(WORK, { recursive: true, force: true });
