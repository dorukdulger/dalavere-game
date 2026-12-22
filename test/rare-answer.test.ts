import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { answerNames, buildAnswerIndex, canonicalAnswer, groupAnswers, normalizeAnswer, pointsFor, rarityOf, sameAnswer, startsWithLetter } from '../src/host/minigames/rare-answer/match';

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

  it('puan nadirliğe göre: yaygın 1, az bilinen 3, nadir 5; aynı cevabı yazanlar bölüşür', () => {
    const list = ['Mısır', 'Meksika', 'Malta', 'Mauritius|Morityus'];
    expect(['Mısır', 'Meksika', 'Malta', 'Mauritius'].map((a) => rarityOf(a, true, list, [1, 2]))).toEqual([0, 1, 1, 2]);
    expect(rarityOf('Mars', false, list, [1, 2])).toBe(1); // listede yok ama yönetici saymış
    expect([1, 2, 3, 6].map((n) => pointsFor(2, n))).toEqual([5, 2, 1, 0]);
    expect([1, 2, 3].map((n) => pointsFor(1, n))).toEqual([3, 1, 1]);
    expect([1, 2].map((n) => pointsFor(0, n))).toEqual([1, 0]);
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
  const prompts: { prompt: string; starts?: string; answers: string[]; tiers: [number, number] }[] = JSON.parse(readFileSync('content/rare-prompts.json', 'utf8'));

  it('sorular dar: her birinde 10-70 geçerli cevap var, soru metni tekrarlanmaz', () => {
    for (const p of prompts) {
      expect(p.answers.length, p.prompt).toBeGreaterThanOrEqual(10);
      expect(p.answers.length, p.prompt).toBeLessThanOrEqual(70);
    }
    expect(new Set(prompts.map((p) => p.prompt)).size).toBe(prompts.length);
    expect(prompts.length).toBeGreaterThanOrEqual(50);
  });

  it('her soruda üç nadirlik kademesi de var; yaygınlar listenin yarısını geçmez', () => {
    for (const p of prompts) {
      const [common, mid] = p.tiers;
      const rare = p.answers.length - common - mid;
      expect(Math.min(common, mid, rare), p.prompt).toBeGreaterThanOrEqual(2);
      expect(common, p.prompt).toBeLessThanOrEqual(p.answers.length / 2);
    }
  });

  it('harfli sorularda her cevap o harfle başlar ve soru metni harfi söyler', () => {
    for (const p of prompts) {
      expect(/^.\s+ile başlayan/.test(p.prompt), p.prompt).toBe(Boolean(p.starts));
      if (!p.starts) continue;
      expect(p.prompt.startsWith(`${p.starts} ile başlayan`), p.prompt).toBe(true);
      for (const n of answerNames(p.answers)) expect(n[0]!.toLocaleUpperCase('tr'), `${p.prompt}: ${n}`).toBe(p.starts);
    }
  });

  it('aynı ad iki ayrı cevapta geçmez', () => {
    for (const p of prompts) {
      const names = p.answers.flatMap((a) => a.split('|').map(normalizeAnswer));
      expect(names.filter((n, i) => !n || names.indexOf(n) !== i), p.prompt).toEqual([]);
    }
  });

  it('listedeki her ad kendi cevabını bulur; öneriler eş anlamlıları içerir', () => {
    for (const p of prompts) {
      const idx = buildAnswerIndex(p.answers);
      for (const a of p.answers) for (const n of a.split('|')) expect(canonicalAnswer(n, idx), `${p.prompt}: ${n}`).toBe(a.split('|')[0]);
    }
    const ulke = prompts.find((p) => p.prompt === 'K ile başlayan bir ülke')!;
    expect(answerNames(ulke.answers)).toContain('KKTC');
  });
});
