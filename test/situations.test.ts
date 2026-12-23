import { describe, expect, it } from 'vitest';
import { clipPlan, clipSlot, freshMemory, isNightWide, MAX_CLIPS_BETWEEN, markPlayed, pickSituations, type RoundFacts } from '../src/host/situations';
import { RESULT_SITUATIONS } from '../src/shared/memes';

const P = ['a', 'b', 'c', 'd', 'e', 'f'];
const zeros = Object.fromEntries(P.map((p) => [p, 0]));

function facts(over: Partial<RoundFacts>): RoundFacts {
  return {
    round: 1,
    ranking: P.map((p) => [p]),
    performance: { a: 90, b: 80, c: 70, d: 60, e: 50, f: 40 },
    totalsBefore: zeros,
    totalsAfter: zeros,
    players: P,
    maxPossible: 5,
    ...over,
  };
}
const ids = (f: RoundFacts, mem = freshMemory()) => pickSituations(f, mem).picks.map((p) => p.id);

describe('durum seçimi', () => {
  it('hiçbir şey tutmazsa normal-galibiyet, özne kazanan', () => {
    const r = pickSituations(facts({}), freshMemory());
    expect(r.picks).toEqual([{ id: 'sonuncu', subject: 'f' }, { id: 'normal-galibiyet', subject: 'a' }]);
  });

  it('1. ust-uste-sonuncu: aynı kişi 3 tur tek başına sonuncu, sonra sayaç sıfırlanır', () => {
    let mem = freshMemory();
    for (let i = 0; i < 2; i++) {
      const r = pickSituations(facts({}), mem);
      expect(r.picks.map((p) => p.id)).not.toContain('ust-uste-sonuncu');
      mem = r.memory;
    }
    const third = pickSituations(facts({}), mem);
    expect(third.picks[0]).toEqual({ id: 'ust-uste-sonuncu', subject: 'f' });
    expect(third.memory.lastAlone).toBeNull();
    // berabere sonunculuk seriyi bozar
    const tie = pickSituations(facts({ ranking: [['a'], ['b'], ['c'], ['d'], ['e', 'f']] }), { lastAlone: { id: 'f', streak: 2 }, cliffUsed: false });
    expect(tie.memory.lastAlone).toBeNull();
  });

  it('2. lider-devrildi: 4. turdan itibaren', () => {
    const before = { ...zeros, a: 10, b: 8 };
    const after = { ...zeros, a: 10, b: 12 };
    expect(ids(facts({ round: 3, totalsBefore: before, totalsAfter: after }))).not.toContain('lider-devrildi');
    const r = pickSituations(facts({ round: 4, totalsBefore: before, totalsAfter: after }), freshMemory());
    expect(r.picks[0]).toEqual({ id: 'lider-devrildi', subject: 'b' });
    // eşitliğe yakalamak devirmek değildir
    expect(ids(facts({ round: 4, totalsBefore: before, totalsAfter: { ...after, b: 10 } }))).not.toContain('lider-devrildi');
  });

  it('3. siralamada-dusus: 6 kişide 3 basamak, 5 kişide 2 basamak', () => {
    const before = { a: 10, b: 9, c: 8, d: 7, e: 6, f: 5 };
    const after = { a: 11, b: 9, c: 13, d: 12, e: 10, f: 5 }; // b: 2. → 5. (3 düştü)
    const r = pickSituations(facts({ round: 4, totalsBefore: before, totalsAfter: after }), freshMemory());
    expect(r.picks.map((p) => p.id)).toContain('siralamada-dusus');
    expect(r.picks.find((p) => p.id === 'siralamada-dusus')?.subject).toBe('b');
    expect(ids(facts({ round: 3, totalsBefore: before, totalsAfter: after }))).not.toContain('siralamada-dusus');
    const five = ['a', 'b', 'c', 'd', 'e'];
    const r5 = pickSituations(
      facts({ round: 4, players: five, ranking: five.map((p) => [p]), totalsBefore: { a: 5, b: 4, c: 3, d: 2, e: 1 }, totalsAfter: { a: 5, b: 4, c: 6, d: 7, e: 1 } }),
      freshMemory(),
    );
    expect(r5.picks.map((p) => p.id)).toContain('siralamada-dusus'); // a ve b 2'şer düştü
  });

  it('4. ezici-galibiyet: performans farkı 25+ ya da yarışta 5+ sn', () => {
    expect(ids(facts({ performance: { a: 100, b: 75, c: 10, d: 9, e: 8, f: 7 } }))[0]).toBe('ezici-galibiyet');
    expect(ids(facts({ performance: { a: 100, b: 76, c: 10, d: 9, e: 8, f: 7 } }))).not.toContain('ezici-galibiyet');
    expect(ids(facts({ marginSeconds: 5 }))[0]).toBe('ezici-galibiyet');
    expect(ids(facts({ marginSeconds: 4.9 }))).not.toContain('ezici-galibiyet');
  });

  it('5. son-anda: fark 3 ya da daha az, yarışta 0,5 sn ya da daha az, birincilikte beraberlik', () => {
    expect(ids(facts({ performance: { a: 90, b: 87, c: 50, d: 40, e: 30, f: 0 } }))).toContain('son-anda');
    expect(ids(facts({ marginSeconds: 0.5 }))).toContain('son-anda');
    expect(ids(facts({ marginSeconds: 0.6 }))).not.toContain('son-anda');
    expect(ids(facts({ ranking: [['a', 'b'], ['c'], ['d'], ['e'], ['f']] }))).toContain('son-anda');
  });

  it('6. acik-ara-sonuncu: sondan ikinci ile sonuncu arası 25+', () => {
    const r = pickSituations(facts({ performance: { a: 90, b: 80, c: 70, d: 60, e: 50, f: 25 } }), freshMemory());
    expect(r.picks.find((p) => p.id === 'acik-ara-sonuncu')?.subject).toBe('f');
    expect(ids(facts({ performance: { a: 90, b: 80, c: 70, d: 60, e: 50, f: 26 } }))).not.toContain('acik-ara-sonuncu');
  });

  it('7. puan-ucurumu: 5. turdan itibaren, %60, oyun başına 1 kez', () => {
    const after = { a: 30, b: 20, c: 10, d: 5, e: 2, f: 0 };
    const f = facts({ round: 5, totalsAfter: after, totalsBefore: after, maxPossible: 50 }); // 30 >= 0.6*50
    expect(ids(f)).toContain('puan-ucurumu');
    expect(ids({ ...f, round: 4 })).not.toContain('puan-ucurumu');
    expect(ids({ ...f, maxPossible: 51 })).not.toContain('puan-ucurumu');
    expect(ids(f, markPlayed(freshMemory(), 'puan-ucurumu'))).not.toContain('puan-ucurumu');
  });

  it('5b. basabas-zirve: genel 1. ile 2. arası 6 puan ya da daha az, 3. turdan itibaren', () => {
    const after = { a: 50, b: 44, c: 25, d: 14, e: 12, f: 0 };
    const r = pickSituations(facts({ round: 3, totalsBefore: after, totalsAfter: after }), freshMemory());
    expect(r.picks.find((p) => p.id === 'basabas-zirve')).toEqual({ id: 'basabas-zirve', subject: 'a', subject2: 'b' });
    expect(ids(facts({ round: 2, totalsBefore: after, totalsAfter: after }))).not.toContain('basabas-zirve');
    const far = { ...after, b: 43 };
    expect(ids(facts({ round: 3, totalsBefore: far, totalsAfter: far }))).not.toContain('basabas-zirve');
    // büyük puanlarda oran: 200'e 190 başa baş sayılır
    const big = { a: 200, b: 190, c: 10, d: 0, e: 0, f: 0 };
    expect(ids(facts({ round: 6, totalsBefore: big, totalsAfter: big, maxPossible: 500 }))).toContain('basabas-zirve');
  });

  it('öncelik: birden çok durum tutarsa 4.1 sırasıyla dizilir', () => {
    const mem = { lastAlone: { id: 'f', streak: 2 }, cliffUsed: false };
    const before = { a: 10, b: 30, c: 8, d: 7, e: 6, f: 0 };
    const after = { a: 40, b: 30, c: 8, d: 7, e: 6, f: 0 };
    const r = pickSituations(
      facts({ round: 6, totalsBefore: before, totalsAfter: after, maxPossible: 60, performance: { a: 100, b: 60, c: 50, d: 40, e: 30, f: 0 } }),
      mem,
    );
    expect(r.picks.map((p) => p.id)).toEqual([
      'ust-uste-sonuncu', 'lider-devrildi', 'ezici-galibiyet', 'acik-ara-sonuncu', 'puan-ucurumu', 'sonuncu', 'normal-galibiyet',
    ]);
  });

  it('sonuncu: herkes berabereyse ya da sonda kalabalık varsa yok; iki üç kişilikse adları birlikte', () => {
    expect(ids(facts({ ranking: [P] }))).not.toContain('sonuncu');
    expect(ids(facts({ ranking: [['a', 'b'], ['c', 'd', 'e', 'f']] }))).not.toContain('sonuncu');
    const r = pickSituations(facts({ ranking: [['a'], ['b'], ['c'], ['d', 'e', 'f']] }), freshMemory());
    expect(r.picks.find((p) => p.id === 'sonuncu')).toEqual({ id: 'sonuncu', subject: 'd', tied: ['d', 'e', 'f'] });
  });

  it('her sonuç durumunun oyun sonunda bir yeri var: olay, sonuncu ya da birinci', () => {
    const by = (s: string) => RESULT_SITUATIONS.filter((id) => clipSlot(id) === s);
    expect(by('last')).toEqual(['ust-uste-sonuncu', 'acik-ara-sonuncu', 'son-ikili', 'sonuncu']);
    expect(by('winner')).toEqual(['uyanis', 'ezici-galibiyet', 'son-anda', 'normal-galibiyet']);
    expect(by('event')).toEqual(['lider-devrildi', 'siralamada-dusus', 'basabas-zirve', 'puan-ucurumu', 'orta-sirada', 'dort-puan']);
  });

  it('orta-sirada: 4 tur üst üste ortada kalan, kişi başı 1 kez (çalınca)', () => {
    const t = { a: 50, b: 40, c: 30, d: 20, e: 10, f: 0 };
    let mem = freshMemory();
    for (let round = 1; round <= 3; round++) {
      const r = pickSituations(facts({ round, totalsBefore: t, totalsAfter: t }), mem);
      expect(r.picks.map((p) => p.id)).not.toContain('orta-sirada');
      mem = r.memory;
    }
    const r4 = pickSituations(facts({ round: 4, totalsBefore: t, totalsAfter: t }), mem);
    expect(r4.picks.find((p) => p.id === 'orta-sirada')).toEqual({ id: 'orta-sirada', subject: 'b' });
    // Çalmadıysa (daha öncelikli klip çaldı) aynı kişi sonraki turda yine aday
    const again = pickSituations(facts({ round: 5, totalsBefore: t, totalsAfter: t }), r4.memory);
    expect(again.picks.find((p) => p.id === 'orta-sirada')?.subject).toBe('b');
    // Çaldıysa sıradaki kişi
    const played = markPlayed(r4.memory, 'orta-sirada', 'b');
    const next = pickSituations(facts({ round: 5, totalsBefore: t, totalsAfter: t }), played);
    expect(next.picks.find((p) => p.id === 'orta-sirada')?.subject).toBe('c');
    // Lider ya da sonuncu ortada sayılmaz; 1. olunca seri sıfırlanır
    const flip = { ...t, b: 60 };
    const r6 = pickSituations(facts({ round: 6, totalsBefore: t, totalsAfter: flip }), r4.memory);
    expect(r6.memory.mid!.b).toBe(0);
  });

  it('son-ikili: oyunun sıralamasında sonda tam 2 kişi berabere', () => {
    const r = pickSituations(facts({ ranking: [['a'], ['b'], ['c'], ['d'], ['e', 'f']] }), freshMemory());
    expect(r.picks.find((p) => p.id === 'son-ikili')).toEqual({ id: 'son-ikili', subject: 'e', subject2: 'f' });
    expect(ids(facts({ ranking: [['a'], ['b'], ['c'], ['d', 'e', 'f']] }))).not.toContain('son-ikili');
    expect(ids(facts({ ranking: [['a'], ['b', 'c']], players: ['a', 'b', 'c'] }))).toContain('son-ikili');
    // iki kişilik oyunda berabere = son-anda, son-ikili değil
    expect(ids(facts({ ranking: [['a', 'b']], players: ['a', 'b'] }))).not.toContain('son-ikili');
  });

  it('dort-puan: oyunun kendi içinde tam 4 puan', () => {
    const gameScores = { a: 6, b: 4, c: 3, d: 2, e: 1, f: 0 };
    expect(pickSituations(facts({ gameScores }), freshMemory()).picks.find((p) => p.id === 'dort-puan')).toEqual({ id: 'dort-puan', subject: 'b' });
    expect(ids(facts({ gameScores: { ...gameScores, b: 5 } }))).not.toContain('dort-puan');
    expect(ids(facts({}))).not.toContain('dort-puan');
  });

  it('iki oyun arasında en fazla 3 video, sıradaki oyunun tanıtımı dahil; birincinin yeri hep var', () => {
    for (const ahead of [0, 1, 2]) for (const ev of [true, false]) for (const last of [true, false]) for (const first of [true, false]) {
      const p = clipPlan(ahead, ev, last, first);
      expect(p.events + Number(p.last) + 1 + ahead).toBeLessThanOrEqual(MAX_CLIPS_BETWEEN);
      expect(p.events).toBeGreaterThanOrEqual(0);
    }
    expect(clipPlan(0, true, true, true)).toEqual({ events: 1, last: true });
    // tek yer: sırayla sonuncu ya da olay
    expect(clipPlan(1, true, true, true)).toEqual({ events: 0, last: true });
    expect(clipPlan(1, true, true, false)).toEqual({ events: 1, last: false });
    expect(clipPlan(1, false, true, false)).toEqual({ events: 0, last: true });
    expect(clipPlan(2, true, true, true)).toEqual({ events: 0, last: false });
  });

  it('sonuncu ve birinci klipleri biten oyunu, gidişat klipleri genel sıralamayı anlatır', () => {
    const night = RESULT_SITUATIONS.filter(isNightWide);
    expect(night).toEqual(['lider-devrildi', 'siralamada-dusus', 'basabas-zirve', 'puan-ucurumu', 'orta-sirada']);
    expect(night.every((id) => clipSlot(id) === 'event')).toBe(true);
  });

  it('uyanis: önceki turun tek sonuncusu bu turu kazandı', () => {
    const mem = { ...freshMemory(), lastAlone: { id: 'f', streak: 1 } };
    const ranking = [['f'], ['a'], ['b'], ['c'], ['d'], ['e']];
    const r = pickSituations(facts({ ranking, performance: { f: 90, a: 80, b: 70, c: 60, d: 50, e: 40 } }), mem);
    expect(r.picks.find((p) => p.id === 'uyanis')).toEqual({ id: 'uyanis', subject: 'f' });
    expect(ids(facts({}), mem)).not.toContain('uyanis');
  });
});
