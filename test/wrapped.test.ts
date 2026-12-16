import { describe, expect, it } from 'vitest';
import { nightSummary, type RoundRecord } from '../src/host/wrapped';

const P = [
  { id: 'a', name: 'Ayşe', color: '#f00' },
  { id: 'b', name: 'Burak', color: '#0f0' },
  { id: 'c', name: 'Cem', color: '#00f' },
];
const round = (gameId: string, order: string[], perf: number[]): RoundRecord => ({
  gameId, title: gameId, icon: '🎮',
  ranking: order.map((x) => [x]),
  places: Object.fromEntries(order.map((x, i) => [x, i + 1])),
  performance: Object.fromEntries(order.map((x, i) => [x, perf[i]!])),
  points: Object.fromEntries(order.map((x, i) => [x, order.length - 1 - i])),
});

describe('Gecenin Özeti', () => {
  const history = [
    round('quiz', ['a', 'b', 'c'], [90, 50, 10]),
    round('quiz', ['a', 'c', 'b'], [95, 40, 30]),
    round('car', ['c', 'b', 'a'], [100, 80, 20]),
    round('car', ['c', 'a', 'b'], [100, 70, 10]),
    round('quiz', ['a', 'b', 'c'], [80, 60, 5]),
  ];
  const standings = [{ id: 'a', total: 7, place: 1 }, { id: 'c', total: 6, place: 2 }, { id: 'b', total: 2, place: 3 }];
  const s = nightSummary(history, P, standings);

  it('giriş, kral, ustalar ve ilk 5 slaytları var', () => {
    const kickers = s.slides.map((x) => x.kicker);
    expect(kickers[0]).toContain('2026');
    expect(s.slides.find((x) => x.kicker.includes('kralı'))?.big).toBe('Ayşe');
    const masters = s.slides.find((x) => x.kicker === 'Oyun ustaları')!.list!;
    expect(masters.find((m) => m.left.includes('quiz'))?.right).toBe('Ayşe');
    expect(masters.find((m) => m.left.includes('car'))?.right).toBe('Cem');
    expect(s.slides[s.slides.length - 1]!.list!.map((r) => r.left)).toEqual(['1. Ayşe', '2. Cem', '3. Burak']);
  });

  it('herkese kişisel özet: sıra, birincilik, en iyi ve en zayıf oyun', () => {
    expect(s.personal.a![0]).toContain('1. oldun');
    expect(s.personal.a!.join(' ')).toContain('3 tur birinciliği');
    expect(s.personal.c!.join(' ')).toContain('En iyi oyunun: 🎮 car');
    expect(s.personal.b!.join(' ')).toContain('Birincilik yok');
  });

  it('boş gece de çökmez', () => {
    const e = nightSummary([], P, standings);
    expect(e.slides.length).toBeGreaterThan(0);
  });
});
