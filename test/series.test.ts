import { describe, expect, it } from 'vitest';
import { seriesPoints, seriesRanking } from '../src/host/minigames/series';

describe('iç turlu oyunların puanı', () => {
  it('geçtiğin her kişi 1, tek birinciye +1; berabere birinciye bonus yok', () => {
    expect(seriesPoints([['a'], ['b', 'c'], ['d']])).toEqual({ a: 4, b: 1, c: 1, d: 0 });
    expect(seriesPoints([['a', 'b'], ['c']])).toEqual({ a: 1, b: 1, c: 0 });
  });

  it('toplam puan, sonra tur birinciliği; ikisi de eşitse berabere', () => {
    expect(seriesRanking(new Map([
      ['a', { points: 6, wins: 1 }], ['b', { points: 6, wins: 2 }], ['c', { points: 2, wins: 0 }], ['d', { points: 2, wins: 0 }],
    ]))).toEqual([['b'], ['a'], ['c', 'd']]);
  });
});
