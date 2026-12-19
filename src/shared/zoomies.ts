/**
 * Zoomies (ışık motoru) için TV → telefon canlı durum paketi.
 * Simülasyon yalnızca TV'de çalışır; telefonlar bu anlık görüntülerden kendi ekranlarını çizer.
 */

/** 0 = kuzey (−z), 1 = doğu (+x), 2 = güney (+z), 3 = batı (−x). SAĞ = +1, SOL = −1. */
export const DIRS: readonly (readonly [number, number])[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

export const turnDir = (d: number, delta: number) => (((d + delta) % 4) + 4) % 4;

/** Telefona saniyede kaç paket */
export const SNAP_HZ = 12;

export interface ZoomRider {
  id: string;
  /** renk */
  c: string;
  /** ad */
  n: string;
  x: number;
  z: number;
  d: number;
  /** canlı mı */
  a: 0 | 1;
  /** hayalet (çarpmaz) */
  g: 0 | 1;
  /** anlık hız (birim/sn) */
  s: number;
  /** bu turda yaptığı dönüş sayısı (telefondaki tahmin bununla eşleşir) */
  t: number;
  /** kalan dash hakkı */
  b: number;
  /** şu an dash atıyor mu */
  o: 0 | 1;
  /** kalan kalkan */
  k: number;
  /** iz dibi: 0 yok · 1 başkasının izinin dibinde, doluyor · 2 hızlandı */
  gr: 0 | 1 | 2;
  /** iz köşeleri: x0,z0,x1,z1,... (baş hariç; son köşeden başa çizgi çekilir) */
  tr: number[];
}

export interface ZoomSnap {
  g: 'zoomies';
  /** tur (1'den) / toplam */
  r: number;
  rs: number;
  /** ters kontrol turu: SOL sağa, SAĞ sola döndürür (telefon tahmini de ters döner) */
  rv: 0 | 1;
  ph: 'count' | 'play' | 'over';
  /** geri sayım (sn) */
  cd: number;
  /** güvenli alanın yarı genişliği (daralır) */
  h: number;
  /** arenanın tam yarı genişliği */
  H: number;
  /** TV saati (ms): telefon Wi-Fi dalgalanmasında doğru yere tahmin etsin */
  ts: number;
  /** tur kazananı (over) */
  w?: string;
  p: ZoomRider[];
}

export const r1 = (v: number) => Math.round(v * 10) / 10;
export const r2 = (v: number) => Math.round(v * 100) / 100;
