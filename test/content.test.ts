import { roundsFor } from '../src/host/minigames/cards-against';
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
    for (const s of ['final-birinci', 'jenerik-yapimcilar', 'jenerik-oyuncular', 'muzik-expensive-car', 'basabas-zirve', 'kacin', 'orta-sirada', 'uyanis', 'son-tur', 'tanitim-zoomies', 'kendi-izine', 'fuze', 'cevapsiz', 'berbat', 'seri-dogru', 'yakin-takip', 'foto-sunumu', 'roket-yedi', 'dort-puan', 'son-ikili', 'ters-yon', 'zabita', 'nazar']) expect(sits.has(s), s).toBe(true);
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
    expect(where('abdullah-avci-bilgi-tecrube')).toEqual(['seri-dogru']);
    expect(where('fatih-tekke-basarisizliktan-korkuyor')).toEqual(['acik-ara-sonuncu']);
    expect(where('bro-cookin-alevler-icinde')).toEqual(['kart-kazandi']);
    expect(entries.filter((e) => e.situation === 'kart-kazandi')).toHaveLength(3);
  });

  it('İnsanlığa Karşı Kartlar destesi: her siyah kartta boşluk, herkes hakem olacak kadar tur', () => {
    const d: { black: string[] } = JSON.parse(readFileSync('content/cah.json', 'utf8'));
    expect(new Set(d.black).size).toBe(d.black.length);
    for (const b of d.black) expect(b).toMatch(/_{3,}/);
    expect(d.black.length).toBeGreaterThanOrEqual(2 * 12);
    // 12 oyuncu: tur sayısı oyuncu sayısına eşit olmalı ki herkes bir kez hakem olsun
    expect(roundsFor(12, d.black.length)).toBe(12);
    expect(roundsFor(10, d.black.length)).toBe(10);
    // Az oyuncuda en az 8 tur (hakem birden fazla kez döner, kimse dışarıda kalmaz)
    expect(roundsFor(4, d.black.length)).toBe(8);
  });
});
