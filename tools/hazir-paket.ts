/** Hazır paketlerin (klipler, film kareleri) ortak parçaları: indirme, parmak izi, tar. */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, readFileSync, rmSync } from 'node:fs';
import type { IncomingMessage } from 'node:http';
import { get as httpsGet } from 'node:https';
import { basename } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export const mb = (n: number) => `${(n / 1024 / 1024).toFixed(0)} MB`;
export const readJson = <T>(f: string, fallback: T): T => (existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as T) : fallback);

export function fail(msg: string): never {
  console.log(`❌ ${msg}`);
  process.exit(1);
}

/** tar: Windows 10+, macOS ve Linux'ta hazır gelir. Yollar göreli verilir (GNU tar "C:" yolunu sunucu sanar). COPYFILE_DISABLE: macOS pakete gizli "._" dosyaları eklemesin. */
export function tar(argv: string[], cwd: string): string {
  const r = spawnSync('tar', argv, { cwd, env: { ...process.env, COPYFILE_DISABLE: '1' }, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  if (r.status !== 0) fail(`tar çalışmadı: ${r.error?.message ?? r.stderr}`);
  return r.stdout;
}

export async function sha256(file: string): Promise<string> {
  const h = createHash('sha256');
  for await (const chunk of createReadStream(file)) h.update(chunk as Buffer);
  return h.digest('hex');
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

async function connect(url: string, byHand: string): Promise<IncomingMessage> {
  const order = [4, 0, 4] as const;
  for (const [i, family] of order.entries()) {
    try {
      return await open(url, family);
    } catch (e) {
      if (i === order.length - 1) fail(`GitHub'a bağlanılamadı (${e instanceof Error ? e.message : String(e)}). ${byHand}`);
      console.log('   Bağlanılamadı, tekrar deneniyor…');
    }
  }
  throw new Error('buraya gelinmez');
}

/** Paketi indirir (doğrulamak çağıranın işi: sha256). what: "180 klip" gibi, command: elle indirilen dosyayı kuracak komut, missing: henüz yayınlanmadıysa ne yapılır */
export async function fetchPack(info: { url: string; bytes: number }, to: string, text: { what: string; command: string; missing: string }) {
  const byHand = `Biraz sonra tekrar dene ya da dosyayı tarayıcıdan indir:\n   ${info.url}\n   ${text.command} -- --file ${basename(info.url)}`;
  console.log(`⬇️  ${text.what} indiriliyor (${mb(info.bytes)})…`);
  const res = await connect(info.url, byHand);
  if (res.statusCode === 404) fail(`Hazır paket henüz yayınlanmamış. ${text.missing}`);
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
    fail(`İndirme yarıda kaldı (${e instanceof Error ? e.message : String(e)}). ${byHand}`);
  });
}
