import { castSize, countOrder, okCountdown, renderPrompt, roundsFor, tallyVotes, topAnswers } from '../src/host/minigames/gossip';
import { makeRng } from '../src/shared/rng';
import { SUFFIXES } from '../src/shared/turkish';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ACTIVE_GAME_IDS, isPlayedSituation, parseMemesTxt } from '../src/shared/memes';

describe('meme listesi ve oyunlar', () => {
  const { entries } = parseMemesTxt(readFileSync('content/memes.txt', 'utf8'));

  it('açık oyun listesi registry ile aynı', async () => {
    const { MINI_GAMES } = await import('../src/host/minigames/registry');
    expect([...MINI_GAMES.map((g) => g.id)].sort()).toEqual([...ACTIVE_GAME_IDS].sort());
  });

  it('kullanılmayan klip yok: her linkli satır oyunda çalan bir durumda (ya da aynı link başka çalan satırda)', () => {
    const played = new Set(entries.filter((e) => e.link && isPlayedSituation(e.situation)).map((e) => e.link));
    const unused = entries.filter((e) => e.link && !played.has(e.link)).map((e) => `${e.situation}/${e.name}`);
    expect(unused).toEqual([]);
  });

  it('final-birinci, jenerik ve araba müziği tanımlı', () => {
    const sits = new Set(entries.filter((e) => e.link).map((e) => e.situation));
    for (const s of ['final-birinci', 'jenerik-temenni', 'jenerik-yapimcilar', 'jenerik-oyuncular', 'muzik-expensive-car', 'basabas-zirve', 'kacin', 'orta-sirada', 'uyanis', 'son-tur', 'tanitim-zoomies', 'kendi-izine', 'fuze', 'cevapsiz', 'berbat', 'seri-dogru', 'yanlis-hesap', 'yakin-takip', 'foto-sunumu', 'roket-yedi', 'dort-puan', 'son-ikili', 'ters-yon', 'zabita', 'nazar']) expect(sits.has(s), s).toBe(true);
  });

  it('her satırın okunur bir başlığı var; müzik 35 sn sınırına takılmaz', () => {
    for (const e of entries) expect(e.title.length).toBeGreaterThan(2);
    const kuytul = entries.find((e) => e.name.startsWith('alparslan-kuytul'))!;
    expect(kuytul.end - kuytul.start).toBe(35);
    const music = entries.find((e) => e.situation === 'muzik-expensive-car')!;
    expect(music.end).toBe(180);
    // Foto sunumu müziği 2,5 dk (sunumun üst sınırı)
    const show = entries.find((e) => e.situation === 'foto-sunumu')!;
    expect(show.end - show.start).toBe(150);
  });

  it('yeni klipler doğru durumlarda: baldız tanıtımı, Abdullah Avcı serisi, Fatih Tekke, bro cookin', () => {
    const where = (name: string) => entries.filter((e) => e.name === name).map((e) => e.situation);
    expect(where('gelin-promosyonu-baldiz')).toEqual(['tanitim-trivia']);
    expect(where('abdullah-avci-bilgi-tecrube')).toEqual(['dort-puan', 'seri-dogru', 'mukemmel']);
    expect(where('fatih-tekke-basarisizliktan-korkuyor')).toEqual(['acik-ara-sonuncu', 'cevapsiz', 'final-sondan-ikinci']);
    expect(where('bro-cookin-alevler-icinde')).toEqual(['bomba-patladi', 'kart-kazandi']);
    // Hediye Bomba'nın her anında en az 2 klip var
    for (const s of ['tanitim-gift-bomb', 'bomba-patladi', 'birini-dusurme', 'kacin', 'nazar', 'son-iki']) expect(entries.filter((e) => e.situation === s && e.link).length, s).toBeGreaterThan(1);
    expect(entries.filter((e) => e.situation === 'kart-kazandi')).toHaveLength(4);
  });

  it('Dedikodu cümleleri: tek boşluk, en az bir oyuncu adı, yuvalar sıralı, ekler geçerli', () => {
    const d: { prompts: string[] } = JSON.parse(readFileSync('content/gossip.json', 'utf8'));
    expect(new Set(d.prompts).size).toBe(d.prompts.length);
    for (const p of d.prompts) {
      expect(p.match(/_{3,}/g), p).toHaveLength(1);
      const n = castSize(p);
      // en az bir ad; en fazla 3 (oyun en az 3 kişiyle açılır)
      expect(n, p).toBeGreaterThanOrEqual(1);
      expect(n, p).toBeLessThanOrEqual(3);
      // {1}..{n} hepsi kullanılmış, başka süslü parantez yok
      for (let k = 1; k <= n; k++) expect(p, p).toMatch(new RegExp(`\\{${k}(:[a-z]+)?\\}`));
      for (const m of p.matchAll(/\{([^}]*)\}/g)) {
        const [, suffix] = m[1]!.split(':');
        if (suffix !== undefined) expect(SUFFIXES as readonly string[], p).toContain(suffix);
      }
      expect(p.replace(/\{\d(:[a-z]+)?\}/g, ''), p).not.toMatch(/[{}]/);
    }
    // 3 kişilik gecede de iki oyunluk cümle olsun
    expect(d.prompts.filter((p) => castSize(p) <= 3).length).toBeGreaterThanOrEqual(2 * 12);
    // Oyunda 5 cümle; cümle azsa kısılır
    expect(roundsFor(d.prompts.length)).toBe(5);
    expect(roundsFor(3)).toBe(3);
  });

  it('Dedikodu oyları: herkes başkasına oy verir, kendine verilen ve geçersiz oy sayılmaz', () => {
    const authors = ['ali', 'ece', 'can'];
    const votes = new Map([['ali', 1], ['ece', 0], ['can', 1], ['deniz', 1], ['mert', 2], ['zeynep', 9]]);
    votes.set('can', 2); // can kendi cevabına oy vermeye çalıştı
    const t = tallyVotes(authors, votes);
    expect(t.get('ece')).toEqual(['ali', 'deniz']);
    expect(t.get('ali')).toEqual(['ece']);
    expect(t.get('can')).toEqual(['mert']);
  });

  it('Dedikodu oy sayımı: her oy bir kez düşer, son oy hep kazananın', () => {
    const { shuffle } = makeRng(7);
    for (let i = 0; i < 50; i++) {
      const order = countOrder([1, 3, 0, 2], shuffle);
      expect([...order].sort()).toEqual([0, 1, 1, 1, 3, 3]);
      expect(order.at(-1)).toBe(1);
    }
    expect(topAnswers([2, 0, 2])).toEqual([0, 2]);
    expect([0, 2]).toContain(countOrder([2, 0, 2], shuffle).at(-1));
    // Oy yoksa kazanan da yok
    expect(topAnswers([0, 0])).toEqual([]);
    expect(countOrder([0, 0], shuffle)).toEqual([]);
    expect(countOrder([], shuffle)).toEqual([]);
  });

  it('Dedikodu cümlesi kurulur: adlar ekleriyle, boşluk cevapla; TV sürümünde HTML kaçışı', () => {
    const cast = [{ name: 'Doruk', color: '#f00' }, { name: 'Ece', color: '#0f0' }];
    expect(renderPrompt('{1}, {2:in} ____ hareketinden nefret ediyor.', cast, { html: false })).toBe("Doruk, Ece'nin ____ hareketinden nefret ediyor.");
    expect(renderPrompt('{1:den} ____ isteme.', cast, { html: false, answer: 'para' })).toBe("Doruk'tan para isteme.");
    // küçük harfli ad cümle başında büyür, ortada olduğu gibi kalır
    const odd = [{ name: 'ayak yalarım', color: '' }, { name: 'kanye west', color: '' }];
    expect(renderPrompt('{1}, {2:in} ____ hareketinden nefret ediyor.', odd, { html: false })).toBe("Ayak yalarım, kanye west'in ____ hareketinden nefret ediyor.");
    const html = renderPrompt('{1} ____', [{ name: '<b>', color: '#f00' }], { html: true, answer: 'a&b' });
    expect(html).toBe('<span class="gossip-who" style="--c:#f00">&#60;b&#62;</span> <b class="fill">a&#38;b</b>');
  });
});

describe('Dedikodu sonuç ekranı', () => {
  it('geri sayım bağlıların yarısı TAMAM deyince ya da çok beklenince başlar', () => {
    expect(okCountdown(0, 6, 10)).toBe(false);
    expect(okCountdown(2, 6, 10)).toBe(false);
    expect(okCountdown(3, 6, 10)).toBe(true);
    expect(okCountdown(0, 6, 90)).toBe(true);
    expect(okCountdown(0, 0, 10)).toBe(false);
  });
});
