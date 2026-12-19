import { describe, expect, it } from 'vitest';
import { CAPTIONED_INSTANTS, instantCaption } from '../src/host/captions';
import { INSTANT_SITUATIONS } from '../src/shared/memes';

describe('köşe klibi yazıları: klip neden çıktı', () => {
  it('her anlık durumun kendi yazısı var', () => {
    for (const s of INSTANT_SITUATIONS) expect(CAPTIONED_INSTANTS, s).toContain(s);
  });

  it('kişinin adı ve sebep birlikte yazılır', () => {
    expect(instantCaption('kendi-izine', 'Ayşe')).toBe('🤦 Ayşe kendi izine çarptı');
    expect(instantCaption('kestirme', 'Cem')).toContain('kestirme');
  });

  it('oyunun verdiği sebep hazır yazının yerine geçer', () => {
    expect(instantCaption('kacin', undefined, '⚡ Elektrikler kesildi, kaçın!')).toBe('⚡ Elektrikler kesildi, kaçın!');
  });

  it('kişisiz olayda boşluk kalmaz, bilinmeyen durumda ad', () => {
    expect(instantCaption('daralma')).toBe('🧱 Arena daralıyor!');
    expect(instantCaption('bilinmeyen', 'Burak')).toBe('Burak');
  });
});
