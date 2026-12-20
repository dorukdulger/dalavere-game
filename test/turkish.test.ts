import { describe, expect, it } from 'vitest';
import { capitalizeFirst, numberTail, withSuffix } from '../src/shared/turkish';

describe('Türkçe isim ekleri', () => {
  it('ilgi hâli (-in): ünlü uyumu ve kaynaştırma', () => {
    expect(withSuffix('Ali', 'in')).toBe("Ali'nin");
    expect(withSuffix('Doruk', 'in')).toBe("Doruk'un");
    expect(withSuffix('Ayşe', 'in')).toBe("Ayşe'nin");
    expect(withSuffix('Burak', 'in')).toBe("Burak'ın");
    expect(withSuffix('Gül', 'in')).toBe("Gül'ün");
    expect(withSuffix('Oya', 'in')).toBe("Oya'nın");
    expect(withSuffix('Umut', 'in')).toBe("Umut'un");
  });

  it('belirtme, yönelme, bulunma, ayrılma, vasıta', () => {
    expect(withSuffix('Ece', 'i')).toBe("Ece'yi");
    expect(withSuffix('Mert', 'i')).toBe("Mert'i");
    expect(withSuffix('Selin', 'e')).toBe("Selin'e");
    expect(withSuffix('Kaya', 'e')).toBe("Kaya'ya");
    expect(withSuffix('Selin', 'de')).toBe("Selin'de");
    expect(withSuffix('Doruk', 'de')).toBe("Doruk'ta");
    expect(withSuffix('Mert', 'den')).toBe("Mert'ten");
    expect(withSuffix('Ozan', 'den')).toBe("Ozan'dan");
    expect(withSuffix('Ayşe', 'le')).toBe("Ayşe'yle");
    expect(withSuffix('Can', 'le')).toBe("Can'la");
  });

  it('büyük harf ve Türkçe I/İ', () => {
    expect(withSuffix('IŞIK', 'in')).toBe("IŞIK'ın");
    expect(withSuffix('İPEK', 'e')).toBe("İPEK'e");
  });

  it('her türlü ad: birden çok kelime, küçük harf, yabancı, sayı, emoji, kısaltma', () => {
    expect(withSuffix('Kanye West', 'in')).toBe("Kanye West'in");
    expect(withSuffix('Kanye West', 'de')).toBe("Kanye West'te");
    expect(withSuffix('ayak yalarım', 'in')).toBe("ayak yalarım'ın");
    expect(withSuffix('ayak yalarim', 'e')).toBe("ayak yalarim'e");
    expect(withSuffix('Tony', 'in')).toBe("Tony'nin");
    expect(withSuffix('Ay', 'in')).toBe("Ay'ın");
    expect(withSuffix('José', 'e')).toBe("José'ye");
    expect(withSuffix('Max', 'de')).toBe("Max'ta");
    // aynı adı seçenlere sunucu sayı ekler: "Ali 2"
    expect(withSuffix('Ali 2', 'in')).toBe("Ali 2'nin");
    expect(withSuffix('Ali 3', 'in')).toBe("Ali 3'ün");
    expect(withSuffix('Ece 6', 'den')).toBe("Ece 6'dan");
    expect(withSuffix('Bond 007', 'i')).toBe("Bond 007'yi");
    expect(withSuffix('Doruk 🎅', 'in')).toBe("Doruk 🎅'un");
    expect(withSuffix('Doruk ❤️', 'in')).toBe("Doruk ❤️'un");
    expect(withSuffix('BMW', 'in')).toBe("BMW'nin");
    expect(withSuffix('🎅', 'in')).toBe("🎅'nin");
  });

  it('sayının okunuşundaki son kelime', () => {
    expect(['0', '3', '10', '40', '100', '2000', '15000', '1000000', '1001000'].map(numberTail))
      .toEqual(['sıfır', 'üç', 'on', 'kırk', 'yüz', 'bin', 'bin', 'milyon', 'bin']);
  });

  it('cümle başındaki ad büyük harfle', () => {
    expect(capitalizeFirst('ayak yalarım')).toBe('Ayak yalarım');
    expect(capitalizeFirst('ilker')).toBe('İlker');
  });
});
