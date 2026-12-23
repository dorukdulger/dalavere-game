import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isCorrect, parseNumber } from '../src/host/minigames/_party/grade';
import { suggest, suggestItems, suggestionName } from '../src/shared/text';

describe('yazılı cevap değerlendirme', () => {
  it('büyük/küçük harf, Türkçe harf ve noktalama farkını yok sayar', () => {
    expect(isCorrect({ answer: 'Kayıp Balık Dori' }, 'kayip balik dori')).toBe(true);
    expect(isCorrect({ answer: 'G.O.R.A.' }, 'gora')).toBe(true); // kısaltma noktaları
    expect(isCorrect({ answer: 'A.R.O.G.' }, 'G.O.R.A.')).toBe(false);
    expect(isCorrect({ answer: 'Arif V 216' }, 'arif v 216')).toBe(true);
  });

  it('devam filmi numarası önemli: Arabalar ≠ Arabalar 2 ≠ Arabalar 3', () => {
    const q = { answer: 'Arabalar 2' };
    expect(isCorrect(q, 'Arabalar 2')).toBe(true);
    expect(isCorrect(q, 'arabalar')).toBe(false);
    expect(isCorrect(q, 'Arabalar 3')).toBe(false);
  });

  it('Roma rakamı = sayı', () => {
    expect(isCorrect({ answer: 'Rocky 4' }, 'Rocky IV')).toBe(true);
  });

  it('numaralı devam filminde alt başlık yazılmasa da olur, numarasızda olmaz', () => {
    expect(isCorrect({ answer: 'Buz Devri 3: Dinozorların Şafağı' }, 'buz devri 3')).toBe(true);
    expect(isCorrect({ answer: 'Buz Devri 3: Dinozorların Şafağı' }, 'buz devri')).toBe(false);
    expect(isCorrect({ answer: 'Avengers: Endgame' }, 'avengers')).toBe(false);
  });

  it('uzun cevapta tek harf yazım hatası kabul, kısa cevapta değil', () => {
    expect(isCorrect({ answer: 'Ahmet Hamdi Tanpınar' }, 'ahmet hamdi tanpinr')).toBe(true);
    expect(isCorrect({ answer: 'Fil' }, 'Fal')).toBe(false);
  });

  it('kabul edilen diğer yazımlar', () => {
    expect(isCorrect({ answer: 'Kanberra', accept: ['Canberra'] }, 'canberra')).toBe(true);
  });

  it('sayılar: nokta/virgül/boşluk ve tolerans', () => {
    expect(parseNumber('42.195')).toBe(42195);
    expect(parseNumber('1,5')).toBe(1.5);
    expect(parseNumber(' 300 000 ')).toBe(300000);
    expect(isCorrect({ answer: '42195', numeric: true }, '42.195')).toBe(true);
    expect(isCorrect({ answer: '8849', numeric: true, tolerance: 50 }, '8800')).toBe(true);
    expect(isCorrect({ answer: '8849', numeric: true, tolerance: 50 }, '8700')).toBe(false);
    expect(isCorrect({ answer: '529', numeric: true }, 'beşyüz')).toBe(false);
  });

  it('öneri listesi: baştan eşleşen önce, Türkçe harfsiz yazınca da bulur', () => {
    const list = ['Arabalar', 'Arabalar 2', 'Arabalar 3', 'Kayıp Balık Dori', 'Çılgın Hırsız 2'];
    expect(suggest(list, 'araba')).toEqual(['Arabalar', 'Arabalar 2', 'Arabalar 3']);
    expect(suggest(list, 'cilgin')).toEqual(['Çılgın Hırsız 2']);
    expect(suggest(list, 'dori')).toEqual(['Kayıp Balık Dori']);
  });
});

describe('içerik dosyaları', () => {
  type Film = { tr: string; en?: string; aka?: string[]; series?: string; isSeries?: boolean };
  const films: Film[] = JSON.parse(readFileSync('content/films.json', 'utf8'));
  const qs: { answer: string; accept?: string[]; series?: boolean }[] = JSON.parse(readFileSync('content/emoji-films.json', 'utf8'));
  const names = (f: Film) => [f.tr, ...(f.en ? [f.en] : []), ...(f.aka ?? [])];
  const asQuestion = (f: Film) => ({ answer: f.tr, accept: names(f).slice(1) });

  it('her emoji sorusunun cevabı film listesinde; Türkçe, İngilizce ve diğer adlarıyla doğru', () => {
    for (const q of qs) {
      const f = films.find((x) => x.tr === q.answer);
      expect(f, q.answer).toBeTruthy();
      for (const n of names(f!)) expect(isCorrect(asQuestion(f!), n), `${n} → ${q.answer}`).toBe(true);
    }
  });

  it('İngilizce ad kabul: "Cars 2" = Arabalar 2, ama "Cars" ve "Cars 3" değil', () => {
    const f = films.find((x) => x.tr === 'Arabalar 2')!;
    expect(isCorrect(asQuestion(f), 'cars 2')).toBe(true);
    expect(isCorrect(asQuestion(f), 'Cars')).toBe(false);
    expect(isCorrect(asQuestion(f), 'Cars 3')).toBe(false);
    const hp = films.find((x) => x.tr === 'Harry Potter ve Azkaban Tutsağı')!;
    expect(isCorrect(asQuestion(hp), 'harry potter and the prisoner of azkaban')).toBe(true);
    expect(isCorrect(asQuestion(hp), 'Harry Potter 3')).toBe(true);
    expect(isCorrect(asQuestion(hp), 'Harry Potter 4')).toBe(false);
  });

  it('seri sorusunda serinin her filmi doğru (Recep İvedik 3 = Recep İvedik)', () => {
    const q = qs.find((x) => x.answer === 'Recep İvedik')!;
    expect(q.series).toBe(true);
    const f = films.find((x) => x.tr === q.answer)!;
    const all = films.filter((x) => x.series === f.series).flatMap(names);
    const accept = [...names(f).slice(1), ...all];
    expect(isCorrect({ answer: q.answer, accept }, 'Recep İvedik 3')).toBe(true);
    const hp = films.find((x) => x.tr === 'Harry Potter')!;
    const hpAll = films.filter((x) => x.series === hp.series).flatMap(names);
    expect(isCorrect({ answer: 'Harry Potter', accept: hpAll }, 'Harry Potter and the Half-Blood Prince')).toBe(true);
    expect(isCorrect({ answer: 'Harry Potter', accept: hpAll }, 'half-blood prince')).toBe(true);
  });

  it('veritabanındaki BAŞKA hiçbir filmin hiçbir adı, bir sorunun doğru cevabı sayılmaz', () => {
    for (const q of qs) {
      const f = films.find((x) => x.tr === q.answer)!;
      for (const other of films) {
        if (other === f) continue;
        if (q.series && other.series && other.series === f.series) continue; // seri sorusunda seri filmleri doğru
        for (const n of names(other)) expect(isCorrect(asQuestion(f), n), `${n} (${other.tr}) → ${f.tr}`).toBe(false);
      }
    }
  });

  it('seri kısmi puanı yalnızca aynı serinin filmlerine', async () => {
    const { seriesSiblings } = await import('../src/host/minigames/_party/films');
    const f = films.find((x) => x.tr === 'Arabalar 2')!;
    const sib = seriesSiblings(films, f);
    expect(sib).toContain('Cars');
    expect(sib).toContain('Arabalar 3');
    expect(sib).not.toContain('Arabalar 2');
    expect(sib.some((n) => n.includes('Nemo'))).toBe(false);
  });

  it('bilgi yarışması cevapları kendi kabul kurallarıyla doğru', () => {
    const tq: { a: string; kind: string; accept?: string[]; tol?: number }[] = JSON.parse(readFileSync('content/trivia.json', 'utf8'));
    for (const q of tq) expect(isCorrect({ answer: q.a, accept: q.accept, numeric: q.kind === 'number' || q.kind === 'year', tolerance: q.tol }, q.a)).toBe(true);
  });
});

describe('renk', () => {
  it('telefon ve büyük ekran aynı rengi üretir; açıklık 1 = beyaz, 0,5 = saf renk', async () => {
    const { css } = await import('../src/host/minigames/color-memory');
    const { hslToCss } = await import('../src/shared/color');
    for (let i = 0; i < 50; i++) {
      const c = { h: Math.random(), s: Math.random(), l: Math.random() };
      expect(css(c)).toBe(hslToCss(c));
    }
    expect(hslToCss({ h: 0, s: 1, l: 0.5 })).toBe('rgb(255,0,0)');
    expect(hslToCss({ h: 1 / 3, s: 1, l: 0.5 })).toBe('rgb(0,255,0)');
    expect(hslToCss({ h: 0.6, s: 1, l: 1 })).toBe('rgb(255,255,255)');
    expect(hslToCss({ h: 0.6, s: 1, l: 0 })).toBe('rgb(0,0,0)');
  });
});

describe('arama ve İngilizce', () => {
  it('kelime sırası önemsiz, diğer adlar aranır, baştaki The yazılmasa da olur', async () => {
    const { filmSuggestions } = await import('../src/host/minigames/_party/films');
    const films = JSON.parse(readFileSync('content/films.json', 'utf8'));
    const names = filmSuggestions(films);
    expect(suggest(names, 'half blood prince')).toEqual(['Harry Potter ve Melez Prens']);
    expect(suggest(names, 'prince half')).toEqual(['Harry Potter ve Melez Prens']);
    expect(suggest(names, 'revenant')).toEqual(['Diriliş']);
    // Her film tek satır: "Buz Devri 1", "Ice Age 2" ayrı seçenek değil, aynı filme götürür
    expect(suggest(names, 'buz devri')).toEqual(['Buz Devri', 'Buz Devri 2: Erime Başlıyor', 'Buz Devri 3: Dinozorların Şafağı', 'Buz Devri 4: Kıtalar Ayrılıyor', 'Buz Devri 5: Büyük Çarpışma']);
    expect(suggest(names, 'ice age')).toHaveLength(5);
    expect(suggestItems(names, 'ice age 2')).toEqual([{ name: 'Buz Devri 2: Erime Başlıyor', via: 'Ice Age 2' }]);
    expect(suggest(names, 'buz devri 1')).toEqual(['Buz Devri']);
    expect(names.map(suggestionName)).toHaveLength(new Set(names.map(suggestionName)).size);
    // Serinin geneli film değil
    expect(suggest(names, 'örümcek adam serisi')).toEqual([]);
    expect(suggest(filmSuggestions(films, true), 'yıldız savaşları')).toEqual(['Yıldız Savaşları']);
    expect(isCorrect({ answer: 'Diriliş', accept: ['The Revenant'] }, 'revenant')).toBe(true);
    expect(isCorrect({ answer: 'Diriliş', accept: ['The Revenant'] }, 'Diriliş: Ertuğrul')).toBe(false);
  });
});

describe('üst üste doğru serisi (seri-dogru köşe klibi)', () => {
  it('3. doğru cevapta bir kez tetiklenir, yanlış seriyi sıfırlar', async () => {
    const { advanceStreaks, STREAK_MEME } = await import('../src/host/minigames/_party/typed-quiz');
    expect(STREAK_MEME).toBe(3);
    const s = new Map<string, number>();
    const ids = ['a', 'b'];
    const round = (okIds: string[]) => advanceStreaks(s, ids, (p) => okIds.includes(p));
    expect(round(['a', 'b'])).toBeUndefined();
    expect(round(['a'])).toBeUndefined(); // b sıfırlandı
    expect(round(['a', 'b'])).toBe('a'); // a: 3
    expect(round(['a', 'b'])).toBeUndefined(); // a: 4 (tam 3 değil), b: 2
    expect(round(['b'])).toBe('b'); // b: 3
    expect(s.get('a')).toBe(0);
  });
});
