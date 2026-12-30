import { describe, expect, it } from 'vitest';
import { pictureArea } from '../tools/serit';

const frame = (x1: number, x2: number, y1: number, y2: number) => `[Parsed_cropdetect_0 @ 0] x1:${x1} x2:${x2} y1:${y1} y2:${y2} w:0 h:0 x:0 y:0 pts:1 t:0.1 limit:0.09 crop=0:0:0:0`;

describe('siyah şerit ölçümü', () => {
  it('görüntünün kapladığı alanı bulur, boyutlar çift sayı olur', () => {
    expect(pictureArea(Array(50).fill(frame(0, 479, 213, 829)).join('\n'))).toEqual({ x: 0, y: 214, w: 480, h: 616 });
  });

  it('görüntü boyu değişiyorsa en genişini alır, tek karelik parlamayı ve siyah kareleri saymaz', () => {
    const log = [...Array(60).fill(frame(0, 479, 300, 699)), ...Array(38).fill(frame(0, 479, 200, 799)), frame(0, 479, 0, 1039), frame(479, 0, 1039, 0)].join('\n');
    expect(pictureArea(log)).toEqual({ x: 0, y: 200, w: 480, h: 600 });
  });

  it('ölçü yoksa kesmez', () => {
    expect(pictureArea('')).toBeNull();
  });
});
