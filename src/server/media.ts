import { createReadStream } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { pipeline } from 'node:stream';
import { humanize, imageSeconds } from '../shared/memes';

async function exists(f: string): Promise<boolean> {
  try {
    return (await stat(f)).isFile();
  } catch {
    return false;
  }
}

/** seconds: yalnız görsellerde, ekranda kalma süresi */
export interface ClipInfo { name: string; url: string; kind: 'video' | 'image'; title: string; thumb?: string; seconds?: number }
export type ClipLibrary = Record<string, ClipInfo[]>;

const VIDEO = new Set(['.mp4', '.webm']);
const IMAGE = new Set(['.jpg', '.jpeg', '.png']);
const SAFE_DIR = /^[a-z0-9][a-z0-9-]*$/;
const TYPES: Record<string, string> = { '.mp4': 'video/mp4', '.webm': 'video/webm', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

/** content/<folder>/<durum>/<dosya> taraması. Elle atılan dosyalar da tanınır. */
/** titles: "durum/ad" → başlık (memes.txt'den). Küçük resimler content/.thumbs altında. */
/** spans: "durum/ad" → memes.txt'deki aralığın uzunluğu (görsellerde ekranda kalma süresi). */
export async function scanClips(root: string, folder: 'memes' | 'memes-test', titles: Record<string, string> = {}, spans: Record<string, number> = {}): Promise<ClipLibrary> {
  const base = join(root, 'content', folder);
  const out: ClipLibrary = {};
  let dirs: string[] = [];
  try {
    dirs = await readdir(base);
  } catch {
    return out;
  }
  for (const dir of dirs) {
    if (!SAFE_DIR.test(dir)) continue;
    let files: string[] = [];
    try {
      files = await readdir(join(base, dir));
    } catch {
      continue;
    }
    const clips: ClipInfo[] = [];
    for (const f of files.sort()) {
      const ext = extname(f).toLowerCase();
      if (!VIDEO.has(ext) && !IMAGE.has(ext)) continue;
      const base = f.slice(0, -ext.length);
      const thumbFile = join(root, 'content', '.thumbs', dir, `${base}.jpg`);
      const thumb = folder === 'memes' && (await exists(thumbFile)) ? `/media/thumbs/${dir}/${encodeURIComponent(base)}.jpg` : undefined;
      const kind = VIDEO.has(ext) ? 'video' : 'image';
      const seconds = kind === 'image' ? imageSeconds(spans[`${dir}/${base}`]) : undefined;
      clips.push({ name: f, url: `/media/${folder}/${dir}/${encodeURIComponent(f)}`, kind, title: titles[`${dir}/${base}`] ?? humanize(base), thumb, seconds });
    }
    if (clips.length) out[dir] = clips;
  }
  return out;
}

/** content/frames/<film>/ → kare adresleri, dosya adı sırasıyla (npm run frames; elle atılan kareler de tanınır) */
export async function scanFrames(root: string): Promise<Record<string, string[]>> {
  const base = join(root, 'content', 'frames');
  const out: Record<string, string[]> = {};
  const dirs = await readdir(base).catch(() => [] as string[]);
  await Promise.all(dirs.filter((d) => SAFE_DIR.test(d)).map(async (dir) => {
    const files = await readdir(join(base, dir)).catch(() => [] as string[]);
    const frames = files.filter((f) => IMAGE.has(extname(f).toLowerCase()) || extname(f).toLowerCase() === '.webp').sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
    if (frames.length) out[dir] = frames.map((f) => `/media/frames/${dir}/${encodeURIComponent(f)}`);
  }));
  return out;
}

/** /media/memes/... dosyalarını Range desteğiyle sunar (Safari video için Range ister). */
export async function serveMedia(root: string, pathname: string, req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const m = /^\/media\/(memes|memes-test|thumbs|frames)\/(.+)$/.exec(pathname);
  if (!m) return false;
  const base = join(root, 'content', m[1] === 'thumbs' ? '.thumbs' : m[1]!);
  const file = normalize(join(base, decodeURIComponent(m[2]!)));
  if (!file.startsWith(base + sep)) {
    res.writeHead(403);
    res.end();
    return true;
  }
  let size: number;
  try {
    const st = await stat(file);
    if (!st.isFile()) throw new Error();
    size = st.size;
  } catch {
    res.writeHead(404);
    res.end();
    return true;
  }
  const type = TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream';
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  if (range && (range[1] || range[2])) {
    let start = range[1] ? Number(range[1]) : size - Number(range[2]);
    let end = range[1] && range[2] ? Number(range[2]) : size - 1;
    start = Math.max(0, start);
    end = Math.min(size - 1, end);
    if (start > end) {
      res.writeHead(416, { 'content-range': `bytes */${size}` });
      res.end();
      return true;
    }
    res.writeHead(206, { 'content-type': type, 'content-length': end - start + 1, 'content-range': `bytes ${start}-${end}/${size}`, 'accept-ranges': 'bytes', 'cache-control': 'no-cache' });
    pipeline(createReadStream(file, { start, end }), res, () => undefined); // telefon ya da TV yarıda bırakırsa dosya da kapanır
    return true;
  }
  res.writeHead(200, { 'content-type': type, 'content-length': size, 'accept-ranges': 'bytes', 'cache-control': 'no-cache' });
  pipeline(createReadStream(file), res, () => undefined);
  return true;
}
