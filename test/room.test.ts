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

describe('Yönetici', () => {
  const join = (r: Room, fake = false) => {
    const res = r.join(undefined, 0, fake);
    if (!res.ok) throw new Error();
    return res.player.id;
  };
  const admins = (r: Room) => r.list().filter((p) => p.admin).map((p) => p.id);

  it('boş odada yok; yalnız sahteler varsa ilk sahte; gerçek biri gelince o', () => {
    const r = room();
    expect(admins(r)).toEqual([]);
    const f1 = join(r, true);
    join(r, true);
    expect(admins(r)).toEqual([f1]);
    const real = join(r);
    expect(admins(r)).toEqual([real]);
  });

  it('birden fazla gerçek oyuncuda ilk giren; listeden seçilen devralır; sahteye verilmez', () => {
    const r = room();
    const f = join(r, true);
    const a = join(r);
    const b = join(r);
    expect(admins(r)).toEqual([a]);
    expect(r.setAdmin(b)).toBe(true);
    expect(admins(r)).toEqual([b]);
    expect(r.setAdmin(b)).toBe(false);
    expect(r.setAdmin(f)).toBe(false);
    expect(r.setAdmin('yok')).toBe(false);
    expect(admins(r)).toEqual([b]);
  });

  it('seçilen kopunca geçici olarak başkası olur, dönünce geri alır; gerçek kalmazsa sahteye düşer', () => {
    const r = room();
    const a = join(r);
    const b = join(r);
    const f = join(r, true);
    r.setAdmin(b);
    r.disconnect(b, 0);
    expect(admins(r)).toEqual([a]);
    expect(r.setAdmin(b)).toBe(false);
    r.disconnect(a, 0);
    expect(admins(r)).toEqual([f]);
    r.join(b, 10);
    expect(admins(r)).toEqual([b]);
  });

  it('yalnız yönetici, yalnız lobide, kendisi dışında birini çıkarır; dönen eski adıyla gelir', () => {
    const r = room();
    const a = join(r);
    const b = join(r);
    r.setProfile(b, { name: 'Ece' });
    r.setReady(b, true);
    expect(r.kick(b, a)).toBe(false);
    expect(r.kick(a, a)).toBe(false);
    expect(r.kick(a, 'yok')).toBe(false);
    r.phase = 'game';
    expect(r.kick(a, b)).toBe(false);
    r.phase = 'lobby';
    expect(r.kick(a, b)).toBe(true);
    expect(r.list().map((p) => p.id)).toEqual([a]);
    expect(r.join(b, 10)).toMatchObject({ ok: true, player: { id: b, name: 'Ece', ready: false } });
  });
});
