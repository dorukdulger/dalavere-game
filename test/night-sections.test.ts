import { describe, expect, it } from 'vitest';
import { PICK_CHOICES, pickChooser, pickOptions, sectionAt, sectionsOf, takeFirst } from '../src/host/night-sections';
import { planNight } from '../src/host/night-plan';
import { multiplierFor } from '../src/host/scoring';
import { MINI_GAMES } from '../src/host/minigames/registry';
import { BY_HAT } from '../src/host/show-lines';
import { HAT_NAMES, ROUND_OPTIONS } from '../src/shared/constants';
import { makeRng } from '../src/shared/rng';

describe('Game Show bölümleri', () => {
  it('bölümler geceyi boşluksuz kaplar, final 2 kat puanlı son 3 oyundur', () => {
    for (let total = 4; total <= 40; total++) {
      const list = sectionsOf(total);
      expect(list[0]!.from).toBe(0);
      list.slice(1).forEach((s, i) => expect(s.from).toBe(list[i]!.to));
      expect(list.at(-1)!.to).toBe(total);
      for (let r = 0; r < total; r++) expect(sectionAt(r, total).final, `${r}/${total}`).toBe(multiplierFor(r, total) === 2);
    }
  });

  it('13, 20 ve 26 oyunluk gecede bölümler', () => {
    expect(ROUND_OPTIONS.map((n) => sectionsOf(n).map((s) => s.to - s.from))).toEqual([[5, 5, 3], [5, 4, 4, 4, 3], [6, 6, 6, 5, 3]]);
  });

  it('çok kısa gece tek bölümdür ve 2 kat demez', () => {
    for (const n of [1, 2, 3]) {
      expect(sectionsOf(n)).toHaveLength(1);
      expect(sectionsOf(n)[0]!.sub).not.toContain('2 kat');
    }
  });
});

it('en kısa gece oyun sayısı kadardır: her oyuna sıra gelir', () => {
  expect(ROUND_OPTIONS[0]).toBe(MINI_GAMES.length);
});

describe('oyunu kim, neyin arasından seçer', () => {
  it('sonuncu seçer, aynı kişi arka arkaya seçmez', () => {
    const rng = makeRng(1);
    const totals = { a: 50, b: 10, c: 0 };
    expect(pickChooser(totals, ['a', 'b', 'c'], null, rng)).toBe('c');
    expect(pickChooser(totals, ['a', 'b', 'c'], 'c', rng)).toBe('b');
    expect(pickChooser(totals, ['c'], 'c', rng)).toBe('c');
    expect(pickChooser({}, [], null, rng)).toBeNull();
    const first = new Set(Array.from({ length: 60 }, () => pickChooser({}, ['a', 'b', 'c'], null, rng)));
    expect(first.size).toBe(3);
  });

  it('hangi seçim yapılırsa yapılsın 13 oyunluk gecede her oyun tam bir kez oynanır', () => {
    const kindOf = (id: string) => MINI_GAMES.find((g) => g.id === id)!.kind;
    for (let seed = 0; seed < 200; seed++) {
      const rng = makeRng(seed);
      let bag = planNight(MINI_GAMES.length, MINI_GAMES, rng);
      const played = new Set<string>();
      let last: string | null = null;
      while (bag.length) {
        const options = pickOptions(bag, played, kindOf, last, rng);
        expect(options).toHaveLength(Math.min(PICK_CHOICES, bag.length));
        for (const id of options) expect(played.has(id)).toBe(false);
        bag = takeFirst(bag, rng.pick(options));
        last = bag.shift()!;
        played.add(last);
      }
      expect(played.size).toBe(MINI_GAMES.length);
    }
  });

  it('az önceki oyun seçenek olmaz, tek oyun kaldıysa o gelir', () => {
    expect(pickOptions(['x', 'y'], new Set(['x', 'y']), () => 'quick', 'x', makeRng(2))).toEqual(['y']);
    expect(pickOptions(['x'], new Set(['x']), () => 'quick', 'x', makeRng(2))).toEqual(['x']);
  });
});

it('her şapkanın bir tanıtım sözü var', () => {
  expect(BY_HAT).toHaveLength(HAT_NAMES.length);
});
