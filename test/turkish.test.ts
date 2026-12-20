import { describe, expect, it } from 'vitest';
import { withSuffix } from '../src/shared/turkish';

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
});
