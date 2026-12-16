import { describe, expect, it } from 'vitest';
import { LOBBY_DROP_MS, MAX_PLAYERS } from '../src/shared/constants';
import { Room, cleanName } from '../src/server/room';

let n = 0;
const room = () => new Room(() => `p${++n}`);

describe('Room', () => {
  it('12 kişiyi alır, 13.yü anlaşılır mesajla reddeder', () => {
    const r = room();
    for (let i = 0; i < MAX_PLAYERS; i++) expect(r.join(undefined, 0).ok).toBe(true);
    const res = r.join(undefined, 0);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.message).toContain('Oda dolu');
  });

  it('aynı kimlikle dönen aynı oyuncu olur, oda doluyken bile', () => {
    const r = room();
    const first = r.join(undefined, 0);
    if (!first.ok) throw new Error();
    for (let i = 1; i < MAX_PLAYERS; i++) r.join(undefined, 0);
    r.disconnect(first.player.id, 10);
    expect(r.get(first.player.id)?.connected).toBe(false);
    const back = r.join(first.player.id, 20);
    expect(back.ok && back.resumed && back.player.id === first.player.id).toBe(true);
    expect(r.get(first.player.id)?.connected).toBe(true);
    expect(r.size).toBe(MAX_PLAYERS);
  });

  it('renkler ve şapkalar benzersiz atanır, dolu renk seçilemez', () => {
    const r = room();
    const a = r.join(undefined, 0);
    const b = r.join(undefined, 0);
    if (!a.ok || !b.ok) throw new Error();
    expect(a.player.colorIndex).not.toBe(b.player.colorIndex);
    expect(a.player.hat).not.toBe(b.player.hat);
    expect(r.setProfile(b.player.id, { colorIndex: a.player.colorIndex })).toBe(false);
    expect(r.setProfile(b.player.id, { colorIndex: 7 })).toBe(true);
  });

  it('isimleri temizler ve benzersiz yapar', () => {
    expect(cleanName('  <b>Ali</b>   Veli  ')).toBe('bAli/b Veli');
    expect(cleanName('çok uzun bir isim burada')).toHaveLength(12);
    const r = room();
    const a = r.join(undefined, 0);
    const b = r.join(undefined, 0);
    if (!a.ok || !b.ok) throw new Error();
    r.setProfile(a.player.id, { name: 'Doruk' });
    r.setProfile(b.player.id, { name: 'doruk' });
    expect(r.get(b.player.id)?.name).toBe('doruk 2');
  });

  it('lobide uzun süre kopuk kalanı siler, oyun sırasında silmez', () => {
    const r = room();
    const a = r.join(undefined, 0);
    if (!a.ok) throw new Error();
    r.disconnect(a.player.id, 0);
    r.phase = 'game';
    expect(r.prune(LOBBY_DROP_MS + 1)).toEqual([]);
    r.phase = 'lobby';
    expect(r.prune(LOBBY_DROP_MS + 1)).toEqual([a.player.id]);
  });
});
