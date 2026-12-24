import { describe, expect, it } from 'vitest';
import { chooseSpot, clearance, cornerBox, covered, hides, SMALL, type Actor, type Spot } from '../src/host/corner-spot';

const screen = { w: 1920, h: 1080 };
const size = { w: 480, h: 330 };
const gap = 27;
const at = (x: number, y: number): Actor => ({ x, y, r: 40 });
const pick = (actors: Actor[], blocks = [] as Parameters<typeof chooseSpot>[4], now: Spot | null = null) => chooseSpot(size, screen, gap, actors, blocks, now);
const boxOf = (s: Spot) => cornerBox(s.corner, size.w * s.scale, size.h * s.scale, screen, gap);

describe('köşe klibinin yeri', () => {
  it('oyuncuların en uzağındaki boş köşede, tam boy açılır', () => {
    expect(pick([at(1800, 1000), at(1700, 900), at(1700, 200)], [])).toMatchObject({ scale: 1, ghost: false });
    expect(pick([at(1800, 1000), at(1700, 200)]).corner[1]).toBe('l');
    expect(pick([at(100, 100)]).corner).toBe('br');
  });

  it('köşesi boşken yerinden oynamaz, biri yaklaşınca geçer', () => {
    const now: Spot = { corner: 'br', scale: 1, ghost: false };
    expect(pick([at(960, 540), at(1200, 300)], [], now)).toBe(now);
    const next = pick([at(1390, 900)], [], now);
    expect(next.corner).not.toBe('br');
    expect(hides(boxOf(next), [at(1390, 900)])).toBe(false);
  });

  it('oyuncu listesinin ve yazıların üstüne binmez', () => {
    const list = { x: 20, y: 20, w: 300, h: 900 };
    const s = pick([at(1800, 1000)], [list]);
    expect(s.corner).toBe('tr');
    expect(covered(boxOf(s), [list])).toBe(0);
  });

  it('orta boya da yer yoksa en küçüğe iner', () => {
    const near = [at(480, 300), at(1440, 300), at(480, 780), at(1440, 780)];
    expect(pick(near)).toMatchObject({ scale: SMALL, ghost: false });
  });

  it('biraz dar yerde en küçüğe inmez, sığan en büyük boyu seçer', () => {
    // Her köşede, tam boy kutunun iç kenarının hemen dibinde biri var
    const near = [at(530, 380), at(1390, 380), at(530, 700), at(1390, 700)];
    const s = pick(near);
    expect(s).toMatchObject({ scale: 0.85, ghost: false });
    expect(hides(boxOf(s), near)).toBe(false);
  });

  it('dört köşe de doluysa saydamlaşır, en az kişiyi örten köşede', () => {
    const s = pick([at(100, 100), at(200, 200), at(1800, 100), at(1700, 90), at(100, 1000), at(1800, 1000), at(1700, 1000)]);
    expect(s).toEqual({ corner: 'bl', scale: SMALL, ghost: true });
  });

  it('uzaklık: kutunun içindeki oyuncu eksi, dışındaki artı', () => {
    const box = cornerBox('br', 480, 330, screen, gap);
    expect(clearance(box, at(1700, 900))).toBeLessThan(0);
    expect(clearance(box, at(1000, 900))).toBeGreaterThan(300);
  });
});
