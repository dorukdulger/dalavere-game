import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isCorrect } from '../src/host/minigames/_party/grade';
import { letterCount, openLetters, wordCells } from '../src/host/minigames/_party/word';

const read = <T>(f: string): T => JSON.parse(readFileSync(`content/${f}.json`, 'utf8'));

describe('kelime sorusu kutuları', () => {
  it('harf sayar; boşluk sayılmaz, Türkçe harf tek harftir', () => {
    expect(letterCount('çeyiz')).toBe(5);
    expect(letterCount('kardan adam')).toBe(10);
  });

  it('harfler geç açılmaya başlar, en az iki harf hep kapalı kalır, açılan kapanmaz', () => {
    for (const n of [2, 3, 5, 12]) {
      expect(openLetters(n, 0.3)).toBe(0);
      expect(openLetters(n, 1)).toBe(n - 2);
      let prev = 0;
      for (let t = 0; t <= 1; t += 0.01) {
        const k = openLetters(n, t);
        expect(k).toBeGreaterThanOrEqual(prev);
        prev = k;
      }
    }
  });

  it('kutular kelimelere bölünür, büyük harf Türkçe, yalnız açılanlar görünür', () => {
    expect(wordCells('çeyiz', [3, 0, 1, 2, 4], 2)).toEqual([['Ç', null, null, 'İ', null]]);
    expect(wordCells('ışık at', [5, 0, 1, 2, 3, 4], 2)).toEqual([['I', null, null, null], [null, 'T']]);
  });
});

describe('Bilgi Yarışması içeriği', () => {
  const words = read<{ q: string; a: string; accept?: string[]; first?: boolean }[]>('trivia-words');
  const choices = read<{ q: string; a: string; wrong: string[]; level: number }[]>('trivia-choice');

  it('kelimeler: 3-12 harf, tekrar yok, ipucu cevabı içermez, diğer doğrular aynı uzunlukta', () => {
    expect(words.length).toBeGreaterThanOrEqual(60);
    expect(new Set(words.map((w) => w.a)).size).toBe(words.length);
    for (const w of words) {
      const n = letterCount(w.a);
      expect(n, w.a).toBeGreaterThanOrEqual(3);
      expect(n, w.a).toBeLessThanOrEqual(12);
      expect(w.q.toLocaleLowerCase('tr').split(/[^\p{L}]+/u), w.q).not.toContain(w.a);
      expect(isCorrect({ answer: w.a, accept: w.accept }, w.a.toLocaleUpperCase('tr'))).toBe(true);
      for (const x of w.accept ?? []) expect(letterCount(x), x).toBe(n);
    }
  });

  it('gelin promosyonu gecenin ilk kelime sorusu', () => {
    expect(words.filter((w) => w.first)).toMatchObject([{ q: 'Gelin promosyonu', a: 'çeyiz' }]);
  });

  it('ters köşe: dört farklı şık, kısa espri, şıklılarla aynı soru yok (varsa özel dosya dahil)', () => {
    type Twist = { q: string; a: string; wrong: string[]; note?: string; all?: boolean };
    const twists = read<Twist[]>('trivia-ters');
    expect(twists.length).toBeGreaterThanOrEqual(40);
    const all = [...twists, ...(existsSync('content/trivia-ozel.json') ? read<Twist[]>('trivia-ozel') : [])];
    expect(new Set([...all, ...choices].map((t) => t.q)).size).toBe(all.length + choices.length);
    for (const t of all) {
      expect(new Set([t.a, ...t.wrong]).size, t.q).toBe(4);
      expect(Math.max(...[t.a, ...t.wrong].map((o) => o.length)), t.q).toBeLessThanOrEqual(36);
      expect(t.q.length, t.q).toBeLessThanOrEqual(200);
      expect((t.note ?? '').length, t.q).toBeLessThanOrEqual(90);
    }
  });

  it('şıklı sorular: dört farklı şık, tek doğru, her zorluktan yeterli', () => {
    expect(new Set(choices.map((c) => c.q)).size).toBe(choices.length);
    for (const c of choices) {
      expect(new Set([c.a, ...c.wrong]).size, c.q).toBe(4);
      expect(Math.max(...[c.a, ...c.wrong].map((o) => o.length)), c.q).toBeLessThanOrEqual(36);
    }
    for (const l of [1, 2, 3]) expect(choices.filter((c) => c.level === l).length).toBeGreaterThanOrEqual(20);
  });
});
