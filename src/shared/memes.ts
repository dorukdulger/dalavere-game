/** Meme sistemi: durum kimlikleri ve memes.txt okuma (saf, test edilebilir). */

export const RESULT_SITUATIONS = [
  'ust-uste-sonuncu',
  'lider-devrildi',
  'siralamada-dusus',
  /** Bir önceki turun tek sonuncusu bu turu kazandı */
  'uyanis',
  'ezici-galibiyet',
  'son-anda',
  /** Genel sıralamada 1. ile 2. puan olarak başa baş (Aralık 17) */
  'basabas-zirve',
  'acik-ara-sonuncu',
  'puan-ucurumu',
  /** Biri 4 tur üst üste genel sıralamanın ortasında (kişi başı gecede 1 kez) */
  'orta-sirada',
  /** Oyunun kendi içinde tam 4 puan toplayan */
  'dort-puan',
  /** Oyunun sıralamasında sonuncu ikili (tam 2 kişi sonda berabere) */
  'son-ikili',
  /** Her oyunun sonuncusu (özel bir durum tutmadıysa). Kendi klibi yoksa açık ara sonuncu klipleri çalar */
  'sonuncu',
  'normal-galibiyet',
] as const;

/**
 * Oyun sürerken köşede çalan anlık klipler.
 * kacin: Böcek İstilası'nda sürü, Ters Merdiven'de elektrik kesintisi ·
 * bomba-patladi: Hediye Bomba (kacin, son-iki, nazar, birini-dusurme de çalar) · kendi-izine / son-iki / daralma: Zoomies · fuze / roket-yedi / yoldan-cikardi / mor-turbo / roket-start / ters-yon: Pahalı Araba ·
 * cevapsiz / son-saniye / seri-dogru: bilgi oyunları · yanlis-hesap: Hızlı Hesap · mukemmel / berbat: Renk Hafızası · kart-kazandi: Dedikodu ·
 * yakin-takip: Pahalı Araba rüzgârlığı · zabita / nazar / metrobus: Pahalı Araba eşyaları
 */
export const INSTANT_SITUATIONS = [
  'kestirme', 'purna', 'birini-dusurme', 'bomba-patladi', 'bocek-isirdi', 'kacin',
  'kendi-izine', 'son-iki', 'daralma', 'fuze', 'roket-yedi', 'yoldan-cikardi', 'mor-turbo', 'roket-start', 'ters-yon', 'cevapsiz', 'son-saniye', 'mukemmel', 'berbat', 'kart-kazandi',
  'seri-dogru', 'yanlis-hesap', 'yakin-takip', 'zabita', 'nazar', 'metrobus',
] as const;
/** Oyunun çalabileceği anlık durumlar: klipleri oyun başlarken yüklenir ki an gelince beklemeden çalsın */
export const INSTANTS_OF_GAME: Record<string, readonly (typeof INSTANT_SITUATIONS)[number][]> = {
  'expensive-car': ['roket-start', 'yakin-takip', 'purna', 'kestirme', 'fuze', 'roket-yedi', 'yoldan-cikardi', 'mor-turbo', 'ters-yon', 'kacin', 'zabita', 'nazar', 'metrobus'],
  'reverse-escalator': ['kacin'],
  'bug-invasion': ['kacin', 'birini-dusurme', 'bocek-isirdi'],
  'gift-bomb': ['birini-dusurme', 'bomba-patladi', 'kacin', 'nazar', 'son-iki'],
  zoomies: ['birini-dusurme', 'kendi-izine', 'son-iki', 'daralma'],
  'color-memory': ['mukemmel', 'berbat'],
  midnight: ['mukemmel', 'berbat'],
  'quick-math': ['yanlis-hesap', 'cevapsiz', 'son-saniye', 'seri-dogru'],
  trivia: ['cevapsiz', 'son-saniye', 'seri-dogru'],
  'film-frame': ['cevapsiz', 'son-saniye', 'seri-dogru'],
  'rare-answer': ['cevapsiz'],
  'year-wrapped': ['mukemmel', 'berbat'],
  gossip: ['kart-kazandi'],
};
/** tanitim-genel: gecenin açılışı · jenerik-*: gecenin sonunda, kürsüden önce · foto-sunumu: 2026 foto sunumunun müziği */
export const EVENT_SITUATIONS = [
  'tanitim-genel', 'foto-sunumu', 'son-3-tur', 'son-tur', 'final-sonuncu', 'final-sondan-ikinci', 'final-cok-ikinci', 'final-birinci',
  'jenerik-temenni', 'jenerik-yapimcilar', 'jenerik-oyuncular', 'jenerik-kapanis',
] as const;

/** Oyunda AÇIK mini oyunlar (registry.ts ile aynı olmalı; test denetler) */
export const ACTIVE_GAME_IDS = [
  'expensive-car', 'reverse-escalator', 'bug-invasion', 'gift-bomb', 'zoomies', 'color-memory', 'quick-math',
  'film-frame', 'trivia', 'rare-answer', 'year-wrapped', 'gossip', 'midnight',
] as const;
/** Kapsam dışı bırakılan oyunlar (GAME_DESIGN 9): memes.txt satırları hata sayılmasın diye tanınır, klipleri çalmaz */
export const DROPPED_GAME_IDS = ['helicopter', 'ice-cream', 'dance', 'finish-the-line'] as const;
export const KNOWN_GAME_IDS = [...ACTIVE_GAME_IDS, ...DROPPED_GAME_IDS] as const;

export const MUSIC_PREFIX = 'muzik-';
/** Gecenin sonundaki 2026 foto sunumunun müziği */
export const PHOTO_SHOW_MUSIC = 'foto-sunumu';

/** Müzik durumu mu (uzun aralık alır; kartlarda ve kesilen sahnelerde çıkmaz) */
export function isMusicSituation(s: string): boolean {
  return s.startsWith(MUSIC_PREFIX) || s === PHOTO_SHOW_MUSIC;
}

export const ALL_SITUATIONS: string[] = [
  ...RESULT_SITUATIONS,
  ...INSTANT_SITUATIONS,
  ...EVENT_SITUATIONS,
  ...KNOWN_GAME_IDS.map((g) => `tanitim-${g}`),
  ...ACTIVE_GAME_IDS.map((g) => `${MUSIC_PREFIX}${g}`),
];

/** Bu durumdaki klip oyunda gerçekten çalar mı? (yazılmamış oyunların tanıtımı çalmaz) */
export function isPlayedSituation(s: string): boolean {
  if ((RESULT_SITUATIONS as readonly string[]).includes(s)) return true;
  if ((INSTANT_SITUATIONS as readonly string[]).includes(s)) return true;
  if ((EVENT_SITUATIONS as readonly string[]).includes(s)) return true;
  const game = s.startsWith('tanitim-') ? s.slice(8) : s.startsWith(MUSIC_PREFIX) ? s.slice(MUSIC_PREFIX.length) : null;
  return game !== null && (ACTIVE_GAME_IDS as readonly string[]).includes(game);
}

/** Aralık boşsa alınan süre */
export const DEFAULT_CLIP_SECONDS = 30;
/** Kullanıcı kararı (Aralık 17): Kuytul klibi için 30 → 35 */
export const MAX_CLIP_SECONDS = 35;
/** Oyun sırasında döngüde çalan müzik */
export const MAX_MUSIC_SECONDS = 180;
/** Kullanıcı kararları: 3 sn anlaşılmıyordu → 8 (Aralık 16); lo siento yarıda kesiliyordu → 12 (Aralık 16); Azrail klibi → 15 (Aralık 23) */
export const MAX_INSTANT_SECONDS = 15;
/** Kullanıcı kararı (Aralık 25; önceden en fazla 15'ti): tanıtım klipleri en az 15 sn; kısa klip baştan oynar */
export const MIN_INTRO_SECONDS = 15;
/** Görseller (okunması gereken fotolar) bu kadar ekranda kalır */
export const IMAGE_SECONDS = 10;
/** memes.txt'de görsele aralık yazılırsa (uzun yazı) en fazla bu kadar */
export const MAX_IMAGE_SECONDS = 120;

export interface MemeLine {
  line: number;
  situation: string;
  name: string;
  link: string | null;
  start: number;
  end: number;
  /** Meme Kartları'nda görünen ad */
  title: string;
  /** Başlık ★ ile başlıyorsa: kullanıcının favorisi, gecede birden çok çalabilir */
  favorite: boolean;
  /** Yazılan aralığın kırpılmamış uzunluğu (sn); aralık boşsa null. Görsellerde ekranda kalma süresi. */
  span: number | null;
  /** Ses çarpanı (memes.txt'de "%70" → 0.7); yazılmadıysa 1 */
  volume: number;
  /** Satırda "kes" yazıyorsa: videonun içindeki siyah şeritler atılır */
  crop: boolean;
  raw: string;
}

export interface ParseResult {
  entries: MemeLine[];
  errors: { line: number; message: string }[];
}

/** "1:05" → 65, "12" → 12, "0:03.5" → 3.5 */
export function parseTime(t: string): number | null {
  const s = t.trim();
  if (!/^\d+(:\d{1,2})*(\.\d+)?$/.test(s)) return null;
  return s.split(':').reduce((acc, part) => acc * 60 + Number(part), 0);
}

/** Ses sütunu: "%70", "70%", "70" → 0.7; boş → 1; geçersiz → null (en fazla %200) */
export function parseVolume(raw: string): number | null {
  const s = raw.trim();
  if (!s) return 1;
  const m = /^%?\s*(\d{1,3})\s*%?$/.exec(s);
  if (!m) return null;
  const pct = Number(m[1]);
  return pct > 0 && pct <= 200 ? pct / 100 : null;
}

/** "0:03-0:15" → [3, 15]. Boşsa ilk 30 sn (müzikte tamamı). Üst sınırı aşan aralık kırpılır. */
export function parseRange(raw: string, cap = MAX_CLIP_SECONDS, empty = DEFAULT_CLIP_SECONDS): { start: number; end: number } | null {
  const s = raw.trim();
  if (!s) return { start: 0, end: empty };
  const m = s.split('-');
  if (m.length !== 2) return null;
  const start = parseTime(m[0]!);
  const end = parseTime(m[1]!);
  if (start === null || end === null || end <= start) return null;
  return { start, end: Math.min(end, start + cap) };
}

/** Video linkinden kaynak hesap (jenerik için): "https://x.com/yalcdb/status/1" → "@yalcdb" */
export function sourceHandle(link: string): string | null {
  const m = /^https?:\/\/(?:www\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]+)\/status\//i.exec(link) ?? /^https?:\/\/(?:www\.)?tiktok\.com\/@([A-Za-z0-9_.]+)/i.exec(link);
  return m ? `@${m[1]}` : null;
}

/** memes.txt satırlarından kaynak hesaplar: çok kullanılandan aza, eşitse alfabetik */
export function videoSources(entries: { link: string | null }[]): string[] {
  const count = new Map<string, number>();
  for (const e of entries) {
    const h = e.link ? sourceHandle(e.link) : null;
    if (h) count.set(h, (count.get(h) ?? 0) + 1);
  }
  return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([h]) => h);
}

/** "ali-riza-bey-top-sov" → "Ali riza bey top sov" (başlık yazılmamışsa) */
export function humanize(name: string): string {
  const t = name.replace(/\.[a-z0-9]+$/i, '').replace(/-/g, ' ');
  return t.charAt(0).toLocaleUpperCase('tr') + t.slice(1);
}

const SAFE = /^[a-z0-9][a-z0-9-]*$/;

export function parseMemesTxt(text: string): ParseResult {
  const entries: MemeLine[] = [];
  const errors: ParseResult['errors'] = [];
  text.split(/\r?\n/).forEach((rawLine, i) => {
    const line = i + 1;
    const raw = rawLine.trim();
    if (!raw || raw.startsWith('#')) return;
    const parts = raw.split('|').map((p) => p.trim());
    if (parts.length < 3) {
      errors.push({ line, message: 'Biçim: durum | ad | link | başlangıç-bitiş | başlık | ses | kes' });
      return;
    }
    const [situation = '', name = '', link = '', range = '', title = '', ...rest] = parts;
    // Başlıktan sonrası: ses ve "kes", hangi sırayla yazılırsa yazılsın
    const crop = rest.some((p) => p.toLowerCase() === 'kes');
    const vol = rest.filter((p) => p && p.toLowerCase() !== 'kes').join(' ');
    if (!SAFE.test(situation)) return void errors.push({ line, message: `Geçersiz durum: "${situation}"` });
    if (!SAFE.test(name)) return void errors.push({ line, message: `Geçersiz ad (küçük harf, rakam, tire): "${name}"` });
    const music = isMusicSituation(situation);
    const r = music ? parseRange(range, MAX_MUSIC_SECONDS, MAX_MUSIC_SECONDS) : parseRange(range);
    if (!r) return void errors.push({ line, message: `Geçersiz aralık: "${range}" (örnek 0:03-0:15)` });
    const isLink = /^https?:\/\//i.test(link);
    if (!isLink && link !== 'LINK_YOK') return void errors.push({ line, message: `Geçersiz link: "${link}"` });
    const volume = parseVolume(vol);
    if (volume === null) return void errors.push({ line, message: `Geçersiz ses: "${vol}" (örnek %70)` });
    const full = range ? parseRange(range, Infinity) : null;
    const span = full ? full.end - full.start : null;
    entries.push({ line, situation, name, link: isLink ? link : null, start: r.start, end: r.end, title: title.replace(/^★\s*/, '') || humanize(name), favorite: title.startsWith('★'), span, volume, crop, raw });
  });
  return { entries, errors };
}

/** Bu durumda bir video en fazla kaç saniye çalar */
export function maxSeconds(situation: string): number {
  if (isMusicSituation(situation)) return MAX_MUSIC_SECONDS;
  return (INSTANT_SITUATIONS as readonly string[]).includes(situation) ? MAX_INSTANT_SECONDS : MAX_CLIP_SECONDS;
}

/** Durumu yanlış yazılmış satırlar: klip iner ama oyunda hiç çalmaz */
export function unknownSituations(entries: MemeLine[]): MemeLine[] {
  return entries.filter((e) => !ALL_SITUATIONS.includes(e.situation));
}

/** Görselin ekranda kalma süresi: aralık yazıldıysa o (en fazla 120 sn), yoksa 10 sn */
export function imageSeconds(span: number | null | undefined): number {
  return span ? Math.min(span, MAX_IMAGE_SECONDS) : IMAGE_SECONDS;
}

/** İşlenmiş klibin değişip değişmediğini anlamak için satır imzası (başlık değişince yeniden kesilmez) */
export function lineSignature(e: MemeLine): string {
  // Ses ve şerit kesme yalnız yazıldıysa imzaya girer: eski satırlar yeniden kesilmez
  return `${e.link}|${e.start}|${e.end}${e.volume !== 1 ? `|v${e.volume}` : ''}${e.crop ? '|kes' : ''}`;
}
