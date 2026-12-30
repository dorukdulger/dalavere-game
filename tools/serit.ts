/** Klibin içindeki siyah şeritler (dikey videoya sonradan eklenen üst ve alt boşluk): yalnız memes.txt'de "kes" yazan satırlarda atılır */
import { spawnSync } from 'node:child_process';

export interface Area { w: number; h: number; x: number; y: number }

/** Bir iki karelik parlama ya da geçiş ölçüyü bozmasın: karelerin bu kadarı dışarıda kalabilir */
const FLASH = 0.03;

/** ffmpeg cropdetect çıktısından (kare başına bir satır) görüntünün kapladığı alan; ölçülemezse null */
export function pictureArea(log: string): Area | null {
  const frames = [...log.matchAll(/x1:(\d+) x2:(\d+) y1:(\d+) y2:(\d+)/g)].map((m) => m.slice(1).map(Number) as [number, number, number, number])
    .filter(([x1, x2, y1, y2]) => x2 - x1 > 16 && y2 - y1 > 16); // simsiyah kareler sayılmaz
  if (!frames.length) return null;
  const at = (i: number, share: number) => frames.map((f) => f[i]!).sort((a, b) => a - b)[Math.min(frames.length - 1, Math.floor(frames.length * share))]!;
  const even = (n: number) => n - (n % 2);
  const x = even(at(0, FLASH) + 1);
  const y = even(at(2, FLASH) + 1);
  return { x, y, w: even(at(1, 1 - FLASH) + 1 - x), h: even(at(3, 1 - FLASH) + 1 - y) };
}

/** Videonun bu aralığındaki şeritleri atan ffmpeg filtresi (sonunda virgülle); ölçülemezse boş */
export function cropFilter(file: string, start: number, seconds: number): string {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-ss', String(start), '-i', file, '-t', String(seconds), '-an', '-vf', 'cropdetect=limit=24:round=2:skip=0:reset=1', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1e8 });
  const a = pictureArea(r.stderr ?? '');
  return a ? `crop=${a.w}:${a.h}:${a.x}:${a.y},` : '';
}
