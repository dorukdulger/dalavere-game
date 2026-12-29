/**
 * 2026 foto sunumu: fotoları bu bilgisayarda (data/photos) saklar.
 * Telefon fotoyu küçültüp gönderir; açamadığı türü (Android'de HEIC) olduğu gibi yollar.
 * Sunucu sharp ile webp'ye çevirir (EXIF yönü uygulanır, konum dahil meta veri silinir).
 * sharp yüklenemezse gelen dosya (jpeg/png/webp) olduğu gibi saklanır.
 */
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { decodeHeic } from './heic';
import { PHOTO_MAX_EDGE, PHOTO_MAX_PER_PLAYER, PHOTO_MAX_PIXELS, type PhotoInfo } from '../shared/photos';

interface Entry {
  id: string;
  pid: string;
  ext: 'webp' | 'jpg' | 'png';
  at: number;
}

type SharpFn = typeof import('sharp').default;

export type AddResult = { ok: true; photo: PhotoInfo } | { ok: false; status: number; message: string };

export const PHOTO_ID = /^[a-z0-9]{12}$/;

const TYPE: Record<Entry['ext'], string> = { webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png' };

/** Dosyanın ilk baytlarından tür. Uzantıya ve tarayıcının söylediğine güvenilmez. */
export function sniff(buf: Buffer): Entry['ext'] | 'heic' | 'avif' | null {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (buf.length > 16 && buf.toString('ascii', 4, 8) === 'ftyp') {
    // Ana marka + uyumlu markalar: Samsung ve iPhone "mif1" ya da "heic" ile başlatabilir
    const brands = buf.toString('ascii', 8, Math.min(buf.readUInt32BE(0), buf.length, 128)).match(/.{4}/gs) ?? [];
    if (brands.some((b) => b === 'avif' || b === 'avis')) return 'avif';
    if (brands.some((b) => /^(hei[cxms]|hev[cxms]|mif1|msf1)$/.test(b))) return 'heic';
  }
  return null;
}

export class PhotoStore {
  private entries: Entry[] = [];
  private sharp: SharpFn | null | undefined;
  private ready: Promise<void>;
  /** Yazma sırası: indeks dosyası üst üste yazılmasın */
  private chain: Promise<unknown> = Promise.resolve();

  constructor(private dir: string, private log: (m: string) => void = () => undefined) {
    this.ready = this.load();
  }

  private async load() {
    try {
      const raw = JSON.parse(await readFile(join(this.dir, 'index.json'), 'utf8')) as Entry[];
      if (Array.isArray(raw)) this.entries = raw.filter((e) => e && PHOTO_ID.test(e.id) && typeof e.pid === 'string' && e.ext in TYPE);
    } catch {
      /* ilk açılış */
    }
  }

  private async getSharp(): Promise<SharpFn | null> {
    if (this.sharp !== undefined) return this.sharp;
    try {
      const mod = (await import('sharp')) as unknown as { default?: SharpFn };
      this.sharp = (mod.default ?? (mod as unknown as SharpFn)) as SharpFn;
    } catch (err) {
      this.log(`⚠️ sharp yüklenemedi, fotolar çevrilmeden saklanacak: ${String(err)}`);
      this.sharp = null;
    }
    return this.sharp;
  }

  private save() {
    const data = JSON.stringify(this.entries);
    this.chain = this.chain.then(async () => {
      await mkdir(this.dir, { recursive: true });
      await writeFile(join(this.dir, 'index.json'), data);
    }).catch((err) => this.log(`Foto indeksi yazılamadı: ${String(err)}`));
    return this.chain;
  }

  private info(e: Entry): PhotoInfo {
    return { id: e.id, pid: e.pid, url: `/photos/${e.id}.${e.ext}` };
  }

  async list(pid?: string): Promise<PhotoInfo[]> {
    await this.ready;
    return this.entries.filter((e) => !pid || e.pid === pid).map((e) => this.info(e));
  }

  async count(pid: string): Promise<number> {
    await this.ready;
    return this.entries.filter((e) => e.pid === pid).length;
  }

  /** Fotoyu çevirip saklar (kişi başı sınır denetlenir) */
  async add(pid: string, body: Buffer): Promise<AddResult> {
    await this.ready;
    if (this.entries.filter((e) => e.pid === pid).length >= PHOTO_MAX_PER_PLAYER) {
      return { ok: false, status: 409, message: `En fazla ${PHOTO_MAX_PER_PLAYER} foto` };
    }
    // Telefonların çektiği türler çözücüye ulaşır: JPEG, HEIC, AVIF, PNG, WebP. SVG, TIFF gibileri gereksiz saldırı yüzeyi
    const kind = sniff(body);
    if (!kind) return { ok: false, status: 415, message: 'Bu dosya açılamadı (foto değil mi?)' };
    let out: Buffer;
    let ext: Entry['ext'];
    const sharp = await this.getSharp();
    if (sharp) {
      try {
        const input = kind === 'heic'
          ? await decodeHeic(body).then((r) => sharp(r.data, { raw: { width: r.width, height: r.height, channels: 4 }, limitInputPixels: PHOTO_MAX_PIXELS }))
          : sharp(body, { failOn: 'error', limitInputPixels: PHOTO_MAX_PIXELS }).rotate();
        out = await input
          .resize({ width: PHOTO_MAX_EDGE, height: PHOTO_MAX_EDGE, fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 80 })
          .toBuffer();
        ext = 'webp';
      } catch (err) {
        this.log(`⚠️ Foto açılamadı (${kind}, ${(body.length / 1024 / 1024).toFixed(1)} MB): ${String(err).split('\n')[0]}`);
        return { ok: false, status: 415, message: 'Bu foto açılamadı, başka bir foto dene' };
      }
    } else {
      if (kind === 'heic' || kind === 'avif') return { ok: false, status: 415, message: 'Bu foto türü bu bilgisayarda açılamıyor' };
      out = body;
      ext = kind;
    }
    // Çevirme sırasında başka yükleme sınırı doldurduysa
    if (this.entries.filter((e) => e.pid === pid).length >= PHOTO_MAX_PER_PLAYER) {
      return { ok: false, status: 409, message: `En fazla ${PHOTO_MAX_PER_PLAYER} foto` };
    }
    const id = randomBytes(9).toString('base64url').toLowerCase().replace(/[^a-z0-9]/g, '0').slice(0, 12);
    // Yeri önce ayır: aynı anda gelen yüklemeler sınırı aşmasın
    const e: Entry = { id, pid, ext, at: Date.now() };
    this.entries.push(e);
    try {
      await mkdir(this.dir, { recursive: true });
      await writeFile(join(this.dir, `${id}.${ext}`), out);
    } catch (err) {
      this.entries = this.entries.filter((x) => x !== e);
      this.log(`Foto yazılamadı: ${String(err)}`);
      return { ok: false, status: 500, message: 'Foto kaydedilemedi' };
    }
    void this.save();
    return { ok: true, photo: this.info(e) };
  }

  /** Yalnızca sahibi silebilir */
  async remove(id: string, pid: string): Promise<boolean> {
    await this.ready;
    const i = this.entries.findIndex((e) => e.id === id && e.pid === pid);
    if (i < 0) return false;
    const [e] = this.entries.splice(i, 1);
    await unlink(join(this.dir, `${e!.id}.${e!.ext}`)).catch(() => undefined);
    void this.save();
    return true;
  }

  /** Bütün fotoları siler (yeni gece) */
  async clear() {
    await this.ready;
    this.entries = [];
    await this.chain;
    await rm(this.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }).catch(() => undefined);
    await this.save();
  }

  /** Servis için dosya: yoksa null */
  async file(name: string): Promise<{ body: Buffer; type: string } | null> {
    await this.ready;
    const m = /^([a-z0-9]{12})\.(webp|jpg|png)$/.exec(name);
    if (!m) return null;
    const e = this.entries.find((x) => x.id === m[1] && x.ext === m[2]);
    if (!e) return null;
    try {
      return { body: await readFile(join(this.dir, name)), type: TYPE[e.ext] };
    } catch {
      return null;
    }
  }

  /** Test paneli: renkli örnek fotolar (yatay, dikey, kare) */
  async addTestPhotos(players: { id: string; name: string }[], count: number): Promise<number> {
    const sharp = await this.getSharp();
    if (!sharp || !players.length) return 0;
    const shapes: [number, number][] = [[1600, 1200], [1200, 1600], [1400, 1400], [1920, 1080], [1080, 1920]];
    let made = 0;
    for (let i = 0; i < count; i++) {
      const p = players[i % players.length]!;
      const [w, h] = shapes[i % shapes.length]!;
      const hue = (i * 47) % 360;
      const name = p.name.replace(/[<>&"']/g, '');
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
        <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="hsl(${hue},70%,55%)"/><stop offset="1" stop-color="hsl(${(hue + 60) % 360},70%,30%)"/>
        </linearGradient></defs>
        <rect width="100%" height="100%" fill="url(#g)"/>
        <circle cx="${w * 0.75}" cy="${h * 0.3}" r="${Math.min(w, h) * 0.18}" fill="#ffffff33"/>
        <text x="50%" y="46%" font-family="sans-serif" font-size="${Math.min(w, h) * 0.11}" font-weight="bold" fill="#fff" text-anchor="middle">${name}</text>
        <text x="50%" y="60%" font-family="sans-serif" font-size="${Math.min(w, h) * 0.07}" fill="#ffffffcc" text-anchor="middle">2026 · foto ${i + 1} · ${w}×${h}</text>
      </svg>`;
      const jpg = await sharp(Buffer.from(svg)).jpeg({ quality: 85 }).toBuffer();
      const r = await this.add(p.id, jpg);
      if (r.ok) made++;
    }
    return made;
  }
}
