/** Telefonda "Ana Ekrana Ekle" için PNG ikonları üretir (bağımlılıksız). Kullanım: npx tsx tools/make-icons.ts */
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

function crc32(buf: Buffer): number {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function icon(size: number): Buffer {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      // arka plan: mor → pembe
      let r = 40 + 200 * v * 0.6, g = 20 + 20 * v, b = 100 + 60 * (1 - v);
      // ağaç: üç üçgen
      const inTri = (top: number, bottom: number, half: number) => v >= top && v <= bottom && Math.abs(u - 0.5) <= ((v - top) / (bottom - top)) * half;
      if (inTri(0.2, 0.45, 0.18) || inTri(0.33, 0.62, 0.25) || inTri(0.46, 0.8, 0.32)) {
        r = 40; g = 200; b = 140;
        // ışıklar
        if (((x * 7 + y * 13) % 97) < 4) { r = 255; g = 216; b = 74; }
      }
      if (Math.abs(u - 0.5) < 0.05 && v > 0.8 && v < 0.88) { r = 120; g = 70; b = 40; }
      if (Math.hypot(u - 0.5, v - 0.17) < 0.06) { r = 255; g = 216; b = 74; } // yıldız
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; raw[o + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180]] as const) {
  writeFileSync(`public/${name}`, icon(size));
  console.log('yazıldı:', name);
}
