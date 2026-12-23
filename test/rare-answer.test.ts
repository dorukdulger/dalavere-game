import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { suggest, suggestItems } from '../src/shared/text';
import { answerNames, buildAnswerIndex, canonicalAnswer, groupAnswers, normalizeAnswer, rankOf, sameAnswer, shareOf, startsWithLetter, worthOf } from '../src/host/minigames/rare-answer/match';

describe('Nadir Cevap eşleştirme', () => {
  it('Türkçe harf, büyük harf, noktalama ve boşluk farkını yok sayar', () => {
    expect(normalizeAnswer('  Çilek! ')).toBe('cilek');
    expect(normalizeAnswer('ISPANAK')).toBe('ispanak');
    expect(normalizeAnswer('Kadıköy')).toBe(normalizeAnswer('kadikoy'));
    expect(normalizeAnswer('Şeker  Kız   Candy')).toBe('seker kiz candy');
  });

  it('5+ harfte tek harf yazım hatasını aynı sayar, kısa kelimede saymaz', () => {
    expect(sameAnswer('karpuz', 'karpus')).toBe(true);
    expect(sameAnswer('mandalina', 'mandalna')).toBe(true);
    expect(sameAnswer('nar', 'nal')).toBe(false);
    expect(sameAnswer('elma', 'erik')).toBe(false);
  });

  it('aynı cevaplar gruplanır, boş cevap sayılmaz', () => {
    const g = groupAnswers(new Map([['a', 'Elma'], ['b', 'elma'], ['c', 'Ayva'], ['d', 'ELMA'], ['e', ''], ['f', 'ayva'], ['g', 'Yenidünya']]));
    const by = Object.fromEntries(g.map((x) => [x.key, x.players.length]));
    expect(by).toEqual({ elma: 3, ayva: 2, yenidunya: 1 });
    expect(g[0]!.key).toBe('yenidunya'); // en nadir önce
  });

  it('puan bilinirlik sırasından: en bilinen 1, en az bilinen 5; aynı cevabı yazanlar bölüşür', () => {
    const list = ['Mısır', 'Meksika', 'Malta', 'Mauritius|Morityus'];
    expect(['Mısır', 'Mauritius', 'Mars'].map((a) => rankOf(a, list))).toEqual([1, 4, 0]);
    expect(Array.from({ length: 10 }, (_, i) => worthOf(i + 1, 10))).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
    expect([worthOf(1, 63), worthOf(63, 63)]).toEqual([1, 5]);
    expect(worthOf(0, 10)).toBe(3); // listede yok ama yönetici saymış
    expect([1, 2, 3, 6].map((n) => shareOf(5, n))).toEqual([5, 2, 1, 0]);
  });

  it('listeden seçim: farklı yazılan aynı cevap tek grupta, listede olmayan işaretli', () => {
    const idx = buildAnswerIndex(['Cristiano Ronaldo|Ronaldo|CR7', 'Lionel Messi|Messi', 'Kars', 'Kar']);
    expect(canonicalAnswer('cr7', idx)).toBe('Cristiano Ronaldo');
    expect(canonicalAnswer('RONALDO', idx)).toBe('Cristiano Ronaldo');
    expect(canonicalAnswer('Mesi', idx)).toBe(null); // 4 harf: yazım hatası toleransı yok
    expect(canonicalAnswer('Lionel Mesi', idx)).toBe('Lionel Messi');
    const g = groupAnswers(new Map([['a', 'CR7'], ['b', 'Cristiano Ronaldo'], ['c', 'ronaldo'], ['d', 'Kars'], ['e', 'Kar'], ['f', 'Hagi']]), idx);
    const by = Object.fromEntries(g.map((x) => [x.display, [x.players.length, x.listed]]));
    expect(by).toEqual({ 'Cristiano Ronaldo': [3, true], Kars: [1, true], Kar: [1, true], Hagi: [1, false] });
  });

  it('harfli soruda yanlış harfle başlayan cevap ayırt edilir, Türkçe harfsiz yazan kabul edilir', () => {
    expect(startsWithLetter('Mısır', 'M')).toBe(true);
    expect(startsWithLetter('norveç', 'M')).toBe(false);
    expect(startsWithLetter('Cekya', 'Ç')).toBe(true);
    expect(startsWithLetter('ispanya', 'İ')).toBe(true);
    expect(startsWithLetter('  ', 'M')).toBe(false);
  });
});

describe('Nadir Cevap soruları (content/rare-prompts.json)', () => {
  const prompts: { prompt: string; starts?: string; answers: string[] }[] = JSON.parse(readFileSync('content/rare-prompts.json', 'utf8'));

  it('sorular dar: her birinde 10-70 geçerli cevap var, soru metni tekrarlanmaz', () => {
    for (const p of prompts) {
      expect(p.answers.length, p.prompt).toBeGreaterThanOrEqual(10);
      expect(p.answers.length, p.prompt).toBeLessThanOrEqual(70);
    }
    expect(new Set(prompts.map((p) => p.prompt)).size).toBe(prompts.length);
    expect(prompts.length).toBeGreaterThanOrEqual(50);
  });

  it('sıra ölçülen bilinirliği izler: herkesin bildiği başta, az bilinen sonda', () => {
    const place = (q: string, a: string) => {
      const list = prompts.find((p) => p.prompt === q)!.answers;
      return rankOf(a, list) / list.length;
    };
    expect(place('M ile başlayan bir ülke', 'Mısır')).toBeLessThan(0.4);
    expect(place('M ile başlayan bir ülke', 'Mikronezya')).toBeGreaterThan(0.6);
  });

  it('harfli sorularda her cevap o harfle başlar ve soru metni harfi söyler', () => {
    for (const p of prompts) {
      expect(/^.\s+ile başlayan/.test(p.prompt), p.prompt).toBe(Boolean(p.starts));
      if (!p.starts) continue;
      expect(p.prompt.startsWith(`${p.starts} ile başlayan`), p.prompt).toBe(true);
      for (const n of p.answers.flatMap((a) => a.split('|'))) expect(n[0]!.toLocaleUpperCase('tr'), `${p.prompt}: ${n}`).toBe(p.starts);
    }
  });

  it('aynı ad iki ayrı cevapta geçmez', () => {
    for (const p of prompts) {
      const names = p.answers.flatMap((a) => a.split('|').map(normalizeAnswer));
      expect(names.filter((n, i) => !n || names.indexOf(n) !== i), p.prompt).toEqual([]);
    }
  });

  it('listedeki her ad kendi cevabını bulur; öneride her cevap tek satır, eş anlamlıyla da aranır', () => {
    for (const p of prompts) {
      const idx = buildAnswerIndex(p.answers);
      for (const a of p.answers) for (const n of a.split('|')) expect(canonicalAnswer(n, idx), `${p.prompt}: ${n}`).toBe(a.split('|')[0]);
    }
    const ulke = prompts.find((p) => p.prompt === 'K ile başlayan bir ülke')!;
    expect(suggestItems(answerNames(ulke.answers), 'kktc')).toEqual([{ name: 'Kıbrıs', via: 'KKTC' }]);
    expect(suggest(answerNames(ulke.answers), 'kıb')).toEqual(['Kıbrıs']);
  });
});
