import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { History } from '../src/host/history';
import { ACTIVE_GAME_IDS, ALL_SITUATIONS, imageSeconds, lineSignature, maxSeconds, parseMemesTxt, parseRange, parseTime, parseVolume, sourceHandle, unknownSituations, videoSources } from '../src/shared/memes';

describe('memes.txt okuma', () => {
  it('zaman ve aralık', () => {
    expect(parseTime('0:03')).toBe(3);
    expect(parseTime('1:05')).toBe(65);
    expect(parseTime('12')).toBe(12);
    expect(parseTime('abc')).toBeNull();
    expect(parseRange('')).toEqual({ start: 0, end: 30 });
    expect(parseRange('0:03-0:15')).toEqual({ start: 3, end: 15 });
    expect(parseRange('00:03-00:11')).toEqual({ start: 3, end: 11 });
    expect(parseRange('0:10-1:30')).toEqual({ start: 10, end: 45 }); // en fazla 35 sn
    expect(parseRange('0:10-0:05')).toBeNull();
  });

  it('satırları, yorumları, LINK_YOK ve hataları ayırır', () => {
    const r = parseMemesTxt(`# yorum
ezici-galibiyet | messi | LINK_YOK |
son-anda | top-sov | https://x.com/a/status/1 | 0:02-0:08

bozuk satır
kestirme | Büyük Harf | LINK_YOK | 0:00-0:03
purna | p1 | https://x.com/b | 9-3`);
    expect(r.entries).toHaveLength(2);
    expect(r.entries[0]).toMatchObject({ situation: 'ezici-galibiyet', name: 'messi', link: null, start: 0, end: 30 });
    expect(r.entries[1]).toMatchObject({ situation: 'son-anda', link: 'https://x.com/a/status/1', start: 2, end: 8, line: 3 });
    expect(r.errors.map((e) => e.line)).toEqual([5, 6, 7]);
  });

  it('ses sütunu: %70 → 0.7, boş → 1; değişirse klip yeniden kesilir, boşsa eski imza aynı kalır', () => {
    expect(['%70', '70%', '70', '', '%200'].map(parseVolume)).toEqual([0.7, 0.7, 0.7, 1, 2]);
    expect(['yarım', '%0', '%300'].map(parseVolume)).toEqual([null, null, null]);
    const r = parseMemesTxt(`a | x | https://x.com/a/status/1 | 0:01-0:05 | Başlık | %70
a | y | https://x.com/a/status/2 | 0:01-0:05 | Başlık
a | z | https://x.com/a/status/3 | 0:01-0:05 | Başlık | çok`);
    expect(r.entries.map((e) => e.volume)).toEqual([0.7, 1]);
    expect(r.errors.map((e) => e.line)).toEqual([3]);
    expect(lineSignature(r.entries[1]!)).toBe('https://x.com/a/status/2|1|5');
    expect(lineSignature(r.entries[0]!)).toBe('https://x.com/a/status/1|1|5|v0.7');
  });

  it('"kes": siyah şeritler atılır, sesle birlikte ve tek başına yazılabilir; yazılmadıysa eski imza aynı kalır', () => {
    const r = parseMemesTxt(`a | x | https://x.com/a/status/1 | 0:01-0:05 | Başlık | kes
a | y | https://x.com/a/status/2 | 0:01-0:05 | Başlık | %70 | kes
a | z | https://x.com/a/status/3 | 0:01-0:05 | Başlık |
a | w | https://x.com/a/status/4 | 0:01-0:05 | Başlık | kesme`);
    expect(r.entries.map((e) => [e.crop, e.volume])).toEqual([[true, 1], [true, 0.7], [false, 1]]);
    expect(r.errors.map((e) => e.line)).toEqual([4]);
    expect(r.entries.map(lineSignature)).toEqual(['https://x.com/a/status/1|1|5|kes', 'https://x.com/a/status/2|1|5|v0.7|kes', 'https://x.com/a/status/3|1|5']);
  });

  it('gerçek content/memes.txt hatasız okunur', () => {
    const r = parseMemesTxt(readFileSync('content/memes.txt', 'utf8'));
    expect(r.errors).toEqual([]);
    expect(r.entries.length).toBeGreaterThan(20);
  });

  it('yanlış yazılan durum yakalanır; gerçek listede yok', () => {
    const r = parseMemesTxt('son-anda | a | LINK_YOK | 00:03-00:11\nson-ana | b | LINK_YOK |');
    expect(unknownSituations(r.entries).map((e) => e.line)).toEqual([2]);
    expect(unknownSituations(parseMemesTxt(readFileSync('content/memes.txt', 'utf8')).entries)).toEqual([]);
  });

  it('durum başına en uzun süre', () => {
    expect(['son-anda', 'kacin', 'tanitim-genel', 'tanitim-zoomies', 'muzik-zoomies', 'foto-sunumu'].map(maxSeconds)).toEqual([35, 15, 35, 35, 180, 180]);
  });

  it('memes.txt başındaki liste her durumu ve oyunu anlatır', () => {
    const text = readFileSync('content/memes.txt', 'utf8');
    const words = new Set(text.slice(text.indexOf('# DURUMLAR'), text.indexOf('# İYİ BİLİNMESİ')).match(/[a-z0-9]+(?:-[a-z0-9]+)*/g));
    const needed = ALL_SITUATIONS.filter((s) => s === 'tanitim-genel' || !/^(tanitim|muzik)-/.test(s));
    expect([...needed, ...ACTIVE_GAME_IDS].filter((s) => !words.has(s))).toEqual([]);
  });

  it('görsel süresi: aralık yazıldıysa kırpılmamış uzunluk (en fazla 120 sn), yoksa 10 sn', () => {
    const r = parseMemesTxt('acik-ara-sonuncu | uzun-yazi | LINK_YOK | 0:00-1:30\npurna | kisa | LINK_YOK |');
    expect(r.entries[0]).toMatchObject({ start: 0, end: 35, span: 90 });
    expect(r.entries[1]!.span).toBeNull();
    expect(imageSeconds(90)).toBe(90);
    expect(imageSeconds(null)).toBe(10);
    expect(imageSeconds(500)).toBe(120);
  });
});

describe('meme oynatıcı: gece boyunca önce görülmemiş klip', () => {
  const lib = {
    real: {
      'normal-galibiyet': [
        { name: 'a.mp4', url: '/a', kind: 'video', title: 'A' },
        { name: 'b.mp4', url: '/b', kind: 'video', title: 'B' },
        { name: 'c.mp4', url: '/c', kind: 'video', title: 'C' },
      ],
      'final-birinci': [{ name: 'b.mp4', url: '/fb', kind: 'video', title: 'B' }],
      'muzik-expensive-car': [{ name: 'm.mp4', url: '/m', kind: 'video', title: 'M' }],
    },
    test: {},
  };

  async function manager() {
    vi.stubGlobal('fetch', async () => ({ json: async () => lib }));
    const { MemeManager } = await import('../src/host/memes');
    const m = new MemeManager({ setVolume() {} } as never, false);
    await m.refresh();
    return m as unknown as { take(s: string): { name: string } | null; hasUnseen(s: string): boolean; unseen(): { name: string }[]; newNight(): void };
  }

  it('her klip bir kez oynamadan hiçbiri tekrar etmez, aynısı üst üste gelmez; bakılan klip çalan kliptir', async () => {
    const m = await manager();
    const peek = m as unknown as { pick(s: string, kind: undefined, remove: boolean): { name: string } };
    let last = '';
    for (let turn = 0; turn < 40; turn++) {
      const names: string[] = [];
      for (let i = 0; i < 3; i++) {
        const next = peek.pick('normal-galibiyet', undefined, false).name;
        names.push(m.take('normal-galibiyet')!.name);
        expect(names[i]).toBe(next);
        expect(next).not.toBe(last);
        last = next;
      }
      expect(names.sort()).toEqual(['a.mp4', 'b.mp4', 'c.mp4']);
    }
    vi.unstubAllGlobals();
  });

  it('başka durumda görülen dosya sona kalır; hepsi görülünce haklar yenilenir', async () => {
    const m = await manager();
    expect(m.take('final-birinci')!.name).toBe('b.mp4');
    expect(m.hasUnseen('final-birinci')).toBe(false);
    const first = [m.take('normal-galibiyet')!.name, m.take('normal-galibiyet')!.name].sort();
    expect(first).toEqual(['a.mp4', 'c.mp4']);
    expect(m.hasUnseen('normal-galibiyet')).toBe(false);
    expect(m.take('normal-galibiyet')).not.toBeNull();
    expect(m.unseen()).toEqual([]); // müzik sayılmaz
    m.newNight();
    expect(m.unseen().map((c) => c.name).sort()).toEqual(['a.mp4', 'b.mp4', 'c.mp4']);
    vi.unstubAllGlobals();
  });
});

describe('favori klipler (★)', () => {
  it('başlıktaki ★ okunur ama ekranda görünmez; gerçek listede her favori birden çok durumda', () => {
    const r = parseMemesTxt('son-anda | a | LINK_YOK | | ★ Başlık\nson-anda | b | LINK_YOK | | Başlık');
    expect(r.entries.map((e) => [e.title, e.favorite])).toEqual([['Başlık', true], ['Başlık', false]]);
    const { entries } = parseMemesTxt(readFileSync('content/memes.txt', 'utf8'));
    for (const name of new Set(entries.filter((e) => e.favorite).map((e) => e.name))) expect(entries.filter((e) => e.name === name).length, name).toBeGreaterThan(1);
  });

  it('favori 12 klip sonra yeniden hak kazanır, daha önce kazanmaz; favori olmayan kazanmaz', async () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
    const clip = (name: string) => ({ name: `${name}.mp4`, url: `/${name}`, kind: 'video', title: name });
    const other = Array.from({ length: 12 }, (_, i) => clip(`x${i}`));
    vi.stubGlobal('fetch', async () => ({ json: async () => ({ real: { uyanis: [clip('fav')], 'son-ikili': [clip('duz')], 'normal-galibiyet': other }, test: {}, favorites: ['fav'] }) }));
    const { MemeManager } = await import('../src/host/memes');
    const m = new MemeManager({ setVolume() {} } as never, false) as unknown as { refresh(): Promise<void>; take(s: string): { name: string }; hasUnseen(s: string): boolean };
    await m.refresh();
    m.take('son-ikili');
    m.take('uyanis');
    for (let i = 0; i < 11; i++) m.take('normal-galibiyet');
    expect(m.hasUnseen('uyanis')).toBe(false);
    m.take('normal-galibiyet');
    expect(m.hasUnseen('uyanis')).toBe(true);
    expect(m.hasUnseen('son-ikili')).toBe(false);
    m.take('uyanis');
    expect(m.hasUnseen('uyanis')).toBe(false);
    vi.unstubAllGlobals();
  });

  it('reklam arası ve kesilen sahneler köşe için kısaltılmış hali değil tam klibi alır', async () => {
    const clip = (url: string) => ({ name: 'a.mp4', url, kind: 'video', title: 'A' });
    vi.stubGlobal('fetch', async () => ({ json: async () => ({ real: { 'bomba-patladi': [clip('/kisa')], 'ust-uste-sonuncu': [clip('/tam')] }, test: {} }) }));
    const { MemeManager } = await import('../src/host/memes');
    const m = new MemeManager({ setVolume() {} } as never, false);
    await m.refresh();
    expect(m.unseen().map((c) => c.url)).toEqual(['/tam']);
    vi.unstubAllGlobals();
  });
});

describe('geceler arası hafıza', () => {
  const store = new Map<string, string>();
  const stub = () => vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });

  it('en az çıkan önce gelir, yeniden açılınca hatırlanır, bozuk kayıt sorun olmaz', () => {
    stub();
    const h = new History('t');
    h.mark('a');
    h.mark('a');
    h.mark('b');
    const again = new History('t');
    expect(again.sort(['a', 'b', 'c'], (x) => x)).toEqual(['c', 'b', 'a']);
    expect(again.least(['a', 'b'], (x) => x)).toEqual(['b']);
    store.set('bozuk', '{');
    expect(new History('bozuk').count('a')).toBe(0);
    vi.unstubAllGlobals();
  });

  it('yeni gecede ilk gelen klip, önceki gecelerde görülmemiş olandır', async () => {
    store.clear();
    stub();
    const clip = (name: string) => ({ name, url: `/${name}`, kind: 'video', title: name });
    vi.stubGlobal('fetch', async () => ({ json: async () => ({ real: { 'son-anda': ['a', 'b', 'c', 'd'].map(clip) }, test: {} }) }));
    const { MemeManager } = await import('../src/host/memes');
    const seen: string[] = [];
    for (let night = 0; night < 4; night++) {
      const m = new MemeManager({ setVolume() {} } as never, false) as unknown as { refresh(): Promise<void>; take(s: string): { name: string }; newNight(): void };
      await m.refresh();
      m.newNight();
      seen.push(m.take('son-anda').name);
    }
    expect(seen.sort()).toEqual(['a', 'b', 'c', 'd']);
    vi.unstubAllGlobals();
  });
});

describe('jenerik: video kaynakları', () => {
  it('linkten hesap adı', () => {
    expect(sourceHandle('https://x.com/yalcdb/status/2077483104692744593')).toBe('@yalcdb');
    expect(sourceHandle('https://twitter.com/Virtuoz_arsiv/status/1')).toBe('@Virtuoz_arsiv');
    expect(sourceHandle('https://www.tiktok.com/@mahir._721/video/7660757748866485520')).toBe('@mahir._721');
    expect(sourceHandle('https://example.com/video')).toBeNull();
  });

  it('memes.txt kaynakları: çok kullanılan önce, tekrarsız', () => {
    const list = videoSources([{ link: 'https://x.com/b/status/1' }, { link: 'https://x.com/a/status/2' }, { link: 'https://x.com/b/status/3' }, { link: null }]);
    expect(list).toEqual(['@b', '@a']);
    const real = videoSources(parseMemesTxt(readFileSync('content/memes.txt', 'utf8')).entries);
    expect(real[0]).toBe('@yalcdb');
    expect(new Set(real).size).toBe(real.length);
  });
});
