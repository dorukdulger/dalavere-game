import { describe, expect, it } from 'vitest';
import { DEFAULT_CREDITS, creditsHtml, parseCredits } from '../src/host/credits';

const html = (raw: unknown) => creditsHtml({ list: parseCredits(raw), players: [], sources: [] });

describe('jenerik', () => {
  it('dosya yoksa ya da bozuksa varsayılan ekip çıkar', () => {
    for (const raw of [null, 5, [], {}, { crew: 'x' }, { crew: [['tek']] }]) expect(parseCredits(raw)).toEqual(DEFAULT_CREDITS);
  });

  it('kendi ekibin varsayılanın yerine geçer; bozuk satır atlanır', () => {
    const own = parseCredits({ subtitle: 'bir Ayşe oyunu', crew: [['Yapımcı', 'Ayşe'], ['Eksik', ''], ['Çay', 'Mehmet']] });
    expect(own).toEqual({ subtitle: 'bir Ayşe oyunu', crew: [['Yapımcı', 'Ayşe'], ['Çay', 'Mehmet']] });
    expect(html({ subtitle: 'x', crew: [['a', 'b']] })).not.toContain('Doruk Dülger');
  });

  it('proje sahibi satırı dosyadan değiştirilemez; yazılar HTML olarak çalışmaz', () => {
    for (const raw of [null, { subtitle: '', crew: [['Proje sahibi', 'Başkası']], owner: 'Başkası' }]) {
      expect(html(raw)).toContain('Proje sahibi</div><div class="cr-grid"><span>dorukdulger</span>');
    }
    expect(html({ crew: [['<img src=x>', 'b']] })).not.toContain('<img');
  });
});
