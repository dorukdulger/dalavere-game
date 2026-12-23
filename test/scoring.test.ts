import { describe, expect, it } from 'vitest';
import {
  applyRound, emptyScores, multiplierFor, normalizeRanking, placesFromRanking, roundPoints, standings, finalRoles,
} from '../src/host/scoring';

describe('puanlama', () => {
  it('5 kişi, beraberlik yok: 4,3,2,1,0', () => {
    expect(roundPoints([['a'], ['b'], ['c'], ['d'], ['e']])).toEqual({ a: 4, b: 3, c: 2, d: 1, e: 0 });
  });

  it('beraberlikte iki taraf birbirinden puan almaz', () => {
    expect(roundPoints([['a'], ['b', 'c'], ['d']])).toEqual({ a: 3, b: 1, c: 1, d: 0 });
    expect(roundPoints([['a', 'b', 'c']])).toEqual({ a: 0, b: 0, c: 0 });
    expect(placesFromRanking([['a'], ['b', 'c'], ['d']])).toEqual({ a: 1, b: 2, c: 2, d: 4 });
  });

  it('son 3 turda puanlar iki kat', () => {
    expect([0, 6, 7, 8, 9].map((r) => multiplierFor(r, 10))).toEqual([1, 1, 2, 2, 2]);
    expect(roundPoints([['a'], ['b'], ['c']], 2)).toEqual({ a: 4, b: 2, c: 0 });
  });

  it('kopan oyuncu sıralamada kalır; tura girmeyen 0 alır', () => {
    // d tur ortasında koptu ama mini oyun onu sıraladı; e tura hiç girmedi
    const ranking = normalizeRanking([['a'], ['d'], ['b', 'c']], ['a', 'b', 'c', 'd']);
    const s = emptyScores();
    const pts = applyRound(s, ranking, 1);
    expect(pts).toEqual({ a: 3, d: 2, b: 0, c: 0 });
    expect(s.totals.e).toBeUndefined();
    expect(standings(s, ['a', 'b', 'c', 'd', 'e']).find((r) => r.id === 'e')?.total).toBe(0);
  });

  it('mini oyunun unuttuğu katılımcıyı sona koyar, yabancıyı atar', () => {
    expect(normalizeRanking([['x'], ['a'], ['a']], ['a', 'b'])).toEqual([['a'], ['b']]);
  });

  it('final eşitliği: önce birincilik, sonra ikincilik, sonra paylaşım', () => {
    const s = emptyScores();
    applyRound(s, [['a'], ['b'], ['c']], 1); // a2 b1 c0
    applyRound(s, [['b'], ['c'], ['a']], 1); // b2 c1 a0 → a2 b3 c1
    applyRound(s, [['c'], ['a'], ['b']], 1); // c2 a1 b0 → a3 b3 c3
    let t = standings(s, ['a', 'b', 'c']);
    expect(t.map((r) => r.place)).toEqual([1, 1, 1]); // herkes 1 birincilik 1 ikincilik
    applyRound(s, [['a', 'b'], ['c']], 1); // a,b 1'er; ikisi de 1. sayılır
    t = standings(s, ['a', 'b', 'c']);
    expect(t[0]!.place).toBe(1);
    expect(t[1]!.place).toBe(1);
    expect(t[2]!.id).toBe('c');
    const s2 = emptyScores();
    applyRound(s2, [['a'], ['b'], ['c'], ['d']], 1); // a3 b2 c1 d0
    applyRound(s2, [['b'], ['c'], ['d'], ['a']], 1); // b3 c2 d1 a0 → a3 b5 c3 d1
    // a ve c 3 puan: a'nın 1 birinciliği var, c'nin yok
    const t2 = standings(s2, ['a', 'b', 'c', 'd']);
    expect(t2.map((r) => r.id)).toEqual(['b', 'a', 'c', 'd']);
    expect(t2.map((r) => r.place)).toEqual([1, 2, 3, 4]);
  });
});

import { rankByPoints as rankBy } from '../src/host/scoring';
describe('oyun bloğu sıralaması', () => {
  it('puana göre sıralar, eşitler aynı grupta', () => {
    expect(rankBy({ a: 3, b: 7, c: 3, d: 0 })).toEqual([['b'], ['a', 'c'], ['d']]);
    expect(rankBy({})).toEqual([]);
  });
});

describe('gece sonu klipleri kime', () => {
  const roles = (totals: Record<string, number>) => finalRoles(standings({ totals, places: {} }, Object.keys(totals)));

  it('herkes farklı puanda', () => {
    expect(roles({ a: 9, b: 7, c: 5, d: 1 })).toEqual({ first: ['a'], second: ['b'], secondLast: 'c', last: 'd' });
    expect(roles({ a: 9, b: 7, c: 5 })).toEqual({ first: ['a'], second: ['b'], secondLast: null, last: 'c' });
    expect(roles({ a: 9, b: 7 })).toEqual({ first: ['a'], second: [], secondLast: null, last: 'b' });
  });

  it('birinci olan sonuncu sayılmaz', () => {
    expect(roles({ a: 5, b: 5, c: 5, d: 5 })).toEqual({ first: ['a', 'b', 'c', 'd'], second: [], secondLast: null, last: null });
    expect(roles({ a: 5, b: 5 }).last).toBeNull();
    expect(roles({ a: 5, b: 5, c: 1 })).toEqual({ first: ['a', 'b'], second: [], secondLast: null, last: 'c' });
  });

  it('sonda beraberlik varsa sonuncu yok; ikinciler birlikte anılır', () => {
    expect(roles({ a: 9, b: 7, c: 1, d: 1 })).toEqual({ first: ['a'], second: ['b'], secondLast: null, last: null });
    expect(roles({ a: 9, b: 4, c: 4 })).toEqual({ first: ['a'], second: ['b', 'c'], secondLast: null, last: null });
    expect(roles({ a: 9, b: 7, c: 4, d: 4, e: 1 })).toEqual({ first: ['a'], second: ['b'], secondLast: null, last: 'e' });
  });
});
