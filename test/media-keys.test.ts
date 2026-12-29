import { describe, expect, it } from 'vitest';
import { ignoreMediaKeys } from '../src/host/media-keys';

describe('medya tuşları klipleri durdurmaz', () => {
  it('duraklat ve durdur komutlarını oyun üstlenir', () => {
    const owned = new Map<string, unknown>();
    ignoreMediaKeys({ setActionHandler: (a, h) => void owned.set(a, h) });
    expect(typeof owned.get('pause')).toBe('function');
    expect(typeof owned.get('stop')).toBe('function');
  });

  it('komutlardan birini tanımayan tarayıcıda ötekiler yine üstlenilir', () => {
    const owned: string[] = [];
    ignoreMediaKeys({
      setActionHandler: (a) => {
        if (a === 'play') throw new TypeError('tanınmıyor');
        owned.push(a);
      },
    });
    expect(owned).toEqual(['pause', 'stop']);
  });
});
