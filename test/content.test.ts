import { roundsFor, HAND } from '../src/host/minigames/cards-against';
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
    for (const s of ['final-birinci', 'jenerik-yapimcilar', 'jenerik-oyuncular', 'muzik-expensive-car', 'basabas-zirve', 'kacin', 'orta-sirada', 'uyanis', 'son-tur', 'tanitim-zoomies', 'kendi-izine', 'fuze', 'cevapsiz', 'berbat']) expect(sits.has(s), s).toBe(true);
  });

  it('her satırın okunur bir başlığı var; müzik 35 sn sınırına takılmaz', () => {
    for (const e of entries) expect(e.title.length).toBeGreaterThan(2);
    const kuytul = entries.find((e) => e.name.startsWith('alparslan-kuytul'))!;
    expect(kuytul.end - kuytul.start).toBe(35);
    const music = entries.find((e) => e.situation === 'muzik-expensive-car')!;
    expect(music.end).toBe(180);
  });

  it('İnsanlığa Karşı Kartlar destesi: 200 benzersiz cevap, her siyah kartta boşluk, 12 kişiye 12 tur', () => {
    const d: { black: string[]; white: string[] } = JSON.parse(readFileSync('content/cah.json', 'utf8'));
    expect(d.white.length).toBeGreaterThanOrEqual(200);
    expect(new Set(d.white).size).toBe(d.white.length);
    expect(new Set(d.black).size).toBe(d.black.length);
    for (const b of d.black) expect(b).toMatch(/_{3,}/);
    for (const w of d.white) expect(w.length).toBeLessThanOrEqual(64);
    // 12 kişi: 60 kart dağıtılır + her tur 11 kart → 12 tur sığar
    expect(roundsFor(12, d.white.length)).toBe(12);
    expect(HAND * 12 + 11 * roundsFor(12, d.white.length)).toBeLessThanOrEqual(d.white.length);
    expect(roundsFor(4, d.white.length)).toBe(8);
    expect(d.black.length).toBeGreaterThanOrEqual(2 * 12);
  });
});
