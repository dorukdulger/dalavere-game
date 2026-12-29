/**
 * iPhone ve birçok Samsung'un HEIC fotosunu ham piksele açar. iPhone tarayıcısı HEIC'i kendisi çevirip yollar;
 * Android tarayıcısı açamadığı için dosya olduğu gibi buraya gelir. sharp'ın hazır sürümü HEIC açmaz (patentli HEVC).
 * Çözme işlemciyi yorar: ayrı iş parçacığında ve sırayla yapılır, yoksa süren oyun takılır.
 */
import { createRequire } from 'node:module';
import { Worker } from 'node:worker_threads';
import { PHOTO_MAX_PIXELS } from '../shared/photos';

export interface RawImage { data: Uint8Array; width: number; height: number }

/** Ham piksel piksel başına 4 bayt tutar: sıkıştırılmış türlerden düşük sınır (100 MP) */
const MAX_PIXELS = PHOTO_MAX_PIXELS / 2;
const TIMEOUT_MS = 30_000;

// Metin olarak durur: tsx, vitest ve tek dosyalık paket aynı şekilde çalıştırabilsin
const WORKER = `
const { parentPort, workerData } = require('node:worker_threads');
(async () => {
  const lib = require(workerData.lib);
  if (lib.ready) await lib.ready;
  const images = new lib.HeifDecoder().decode(workerData.body);
  const image = images.find((i) => i.is_primary && i.is_primary()) || images[0];
  if (!image) throw new Error('foto yok');
  const width = image.get_width(), height = image.get_height();
  if (!(width > 0 && height > 0 && width * height <= workerData.max)) throw new Error('boyut sinir disi');
  const target = { data: new Uint8ClampedArray(width * height * 4), width, height };
  await new Promise((ok, no) => image.display(target, (r) => (r ? ok() : no(new Error('cozulemedi')))));
  parentPort.postMessage({ data: target.data, width, height }, [target.data.buffer]);
})().catch((e) => { throw e; });
`;

function decode(body: Buffer): Promise<RawImage> {
  return new Promise((ok, no) => {
    const lib = createRequire(import.meta.url).resolve('libheif-js/wasm-bundle.js');
    const w = new Worker(WORKER, { eval: true, workerData: { lib, body: new Uint8Array(body), max: MAX_PIXELS }, stdout: true, stderr: true });
    const end = (finish: () => void) => {
      clearTimeout(timer);
      void w.terminate();
      finish();
    };
    const timer = setTimeout(() => end(() => no(new Error('zaman aşımı'))), TIMEOUT_MS);
    w.once('message', (m: RawImage) => end(() => ok(m)));
    w.once('error', (e) => end(() => no(e)));
    w.once('exit', () => end(() => no(new Error('çözücü kapandı')))); // sonuç geldiyse etkisiz
  });
}

let queue: Promise<unknown> = Promise.resolve();

/** Yönü uygulanmış RGBA piksel; dosya bozuksa hata fırlatır */
export function decodeHeic(body: Buffer): Promise<RawImage> {
  const job = queue.then(() => decode(body));
  queue = job.catch(() => undefined);
  return job;
}
