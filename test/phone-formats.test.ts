import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PhotoStore, sniff } from '../src/server/photos';

/** Örnekler: sol yarısı kırmızı, sağı mavi 96x64 foto. "dikey": telefon dik tutulmuş, yani üstü kırmızı 64x96 görünmeli. */
const sample = (f: string) => readFile(join('test', 'ornekler', f));

let root: string;
let store: PhotoStore;
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'yp-foto-'));
  store = new PhotoStore(root);
});
afterAll(() => rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }));

async function upload(body: Buffer) {
  const r = await store.add(`p${Math.random()}`, body);
  if (!r.ok) throw new Error(r.message);
  const f = (await store.file(r.photo.url.split('/').pop()!))!;
  expect(f.type).toBe('image/webp');
  const { data, info } = await sharp(f.body).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const at = (x: number, y: number) => {
    const i = (y * info.width + x) * 3;
    return data[i]! > data[i + 2]! ? 'kırmızı' : 'mavi';
  };
  return { size: `${info.width}x${info.height}`, first: at(8, 8), last: at(info.width - 8, info.height - 8), body: f.body };
}

describe('telefonların foto türleri', () => {
  it.each(['yatay.heic', 'yatay.avif'])('%s açılır', async (f) => {
    expect(await upload(await sample(f))).toMatchObject({ size: '96x64', first: 'kırmızı', last: 'mavi' });
  });

  it.each(['dikey.heic', 'dikey.jpg'])('%s dik çevrilir; konum ve cihaz bilgisi silinir', async (f) => {
    const out = await upload(await sample(f));
    expect(out).toMatchObject({ size: '64x96', first: 'kırmızı', last: 'mavi' });
    expect((await sharp(out.body).metadata()).exif).toBeUndefined();
  });

  it('tür dosyanın içinden anlaşılır: Samsung ve iPhone markaları', () => {
    const ftyp = (...brands: string[]) => {
      const b = Buffer.alloc(16 + 4 * (brands.length - 1) + 8);
      b.writeUInt32BE(b.length - 8, 0);
      b.write(`ftyp${brands[0]}\0\0\0\0${brands.slice(1).join('')}`, 4, 'latin1');
      return b;
    };
    expect(sniff(ftyp('heic', 'mif1', 'heic'))).toBe('heic');
    expect(sniff(ftyp('mif1', 'mif1', 'heic'))).toBe('heic');
    expect(sniff(ftyp('heix', 'mif1'))).toBe('heic'); // 10 bit HDR
    expect(sniff(ftyp('mif1', 'avif', 'miaf'))).toBe('avif');
    expect(sniff(ftyp('isom', 'mp42'))).toBeNull(); // video
    expect(sniff(ftyp('qt  ', 'qt  '))).toBeNull(); // iPhone videosu
  });

  it('bozuk HEIC reddedilir, arkasından gelen sağlam foto yine açılır', async () => {
    const good = await sample('yatay.heic');
    const [cut, ok] = await Promise.all([store.add('a', good.subarray(0, 300)), store.add('b', good)]);
    expect(cut).toMatchObject({ ok: false, status: 415 });
    expect(ok).toMatchObject({ ok: true });
  });
});
