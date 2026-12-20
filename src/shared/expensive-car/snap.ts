import type { ItemId } from './items';
import type { ThemeId } from './themes';
/**
 * Pahalı Araba TV → telefon canlı durum paketi. Simülasyonun yetkilisi TV'dir; telefon parkuru aynı tohumdan
 * kendi kurar, arabaları bu paketlerden alıp aradaki kareleri aynı fizikle (physics.ts) tahmin eder.
 */

/** Telefona saniyede kaç paket */
export const CAR_SNAP_HZ = 15;

export interface CarSnapCar {
  id: string;
  /** ad, renk, şapka (sürücü karakteri) */
  n: string;
  ci: number;
  ht: number;
  x: number;
  z: number;
  /** yön (radyan) */
  h: number;
  vx: number;
  vz: number;
  /** direksiyon −1..1 (diğer arabalar bununla tahmin edilir) */
  st: number;
  /** drift: yön, süre; basılı tutma süresi ve yönü; karşı yöne basma süresi (tahmin aynı devam etsin) */
  dr: number;
  dt: number;
  hd: number;
  hdr: number;
  ct: number;
  /** kalkış: 1 roket start, −1 boğuldu, 0 yok (yarışın ilk anında) */
  sf: number;
  /** rüzgârlıkta (arkasındakinin hızlanmasına yaklaşıyor) */
  df: 0 | 1;
  /** ters yönde gidiyor */
  ww: 0 | 1;
  /** pist noktası, tur içi mesafe, tur */
  i: number;
  s: number;
  l: number;
  /** kalan süreler: hızlanma, yavaşlama, savrulma, buz */
  b: number;
  sl: number;
  sp: number;
  sd: number;
  ic: number;
  /** hayalet (yanıp söner), tos aktif, bitirdi, bağlı */
  g: 0 | 1;
  r: 0 | 1;
  f: 0 | 1;
  a: 0 | 1;
  /** elindeki eşya ('' = yok), kalan kullanım (3'lü Purna), eşya ruleti kalan süresi */
  it: ItemId | '';
  iu: number;
  ro: number;
  /** eşya etkileri: nazar, metrobüs, elektrik (küçülme) kalan süreleri; bozukluk sayısı */
  nz: number;
  mb: number;
  sk: number;
  cn: number;
  /** rampadan zıplamış: havada kalan süre */
  ar: number;
  /** canlı sıra (1'den) */
  pl: number;
}

export interface CarSnap {
  g: 'expensive-car';
  /** parkur tohumu: telefon createCourse(seed, th) ile aynı parkuru kurar */
  seed: number;
  /** pist teması (Faz C) */
  th: ThemeId;
  laps: number;
  ph: 'preview' | 'count' | 'race' | 'done';
  /** geri sayım (sn) */
  cd: number;
  /** kalan süre (sn) */
  tl: number;
  /** TV saati (ms): telefon paketin yaşını hesaplasın */
  ts: number;
  /** yarış saati (sn): TV kare kaçırıp yavaşlarsa telefon tahmini de aynı hızda gitsin */
  gt: number;
  p: CarSnapCar[];
  /** kutuların görünürlüğü, course.boxes sırasıyla ('1' görünür) */
  bx: string;
  /** havadaki kartopları x,y,z,... ve yerdeki buzlar x,z,... */
  bl: number[];
  ice: number[];
  /** uçan zabıtalar x,y,z,... */
  zb: number[];
  /** yoldaki bozuklukların görünürlüğü, course.coins sırasıyla ('1' görünür) */
  cv: string;
  /** elektrik kesintisi: ekran kararması kalan süresi (sn) */
  ek: number;
}

export const r2 = (v: number) => Math.round(v * 100) / 100;
export const r3 = (v: number) => Math.round(v * 1000) / 1000;
