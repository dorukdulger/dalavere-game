/**
 * Pahalı Araba eşyaları (Faz B): kimlikler, adlar ve sıraya göre olasılık tablosu (Mario Kart gibi).
 * Saf modül: TV, telefon ve testler kullanır.
 */

export const ITEM_IDS = [
  'purna', 'purna3', 'kartopu', 'gudumlu', 'buz', 'tos', 'nazar', 'elektrik', 'zabita', 'metrobus', 'bozukluk',
] as const;
export type ItemId = (typeof ITEM_IDS)[number];

/** Test paneli: kutudan hep bu eşya çıksın (yalnız ?debug ile okunur) */
export const ITEM_FORCE_KEY = 'yp_car_item';

export const isItemId = (v: unknown): v is ItemId => typeof v === 'string' && (ITEM_IDS as readonly string[]).includes(v);

/** Telefonda ve TV'de görünen ad */
export const ITEM_NAMES: Record<ItemId, string> = {
  purna: 'Purna',
  purna3: "3'lü Purna",
  kartopu: 'Kartopu',
  gudumlu: 'Güdümlü Kartopu',
  buz: 'Buz',
  tos: 'Tos',
  nazar: 'Nazar Boncuğu',
  elektrik: 'Elektrik Kesintisi',
  zabita: 'Zabıta',
  metrobus: 'Metrobüs',
  bozukluk: 'Bozukluk',
};

/** Ne yaptığı (telefon ipucu) */
export const ITEM_HELP: Record<ItemId, string> = {
  purna: 'kısa hızlanma',
  purna3: '3 hızlanma, her basışta bir',
  kartopu: 'dümdüz fırlar, duvardan seker',
  gudumlu: 'öndekini takip eder',
  buz: 'arkana bırakılır',
  tos: 'çarptığını yoldan çıkarır',
  nazar: '6 sn dokunulmaz ve hızlı',
  elektrik: 'öndekiler yavaşlar ve küçülür',
  zabita: 'lideri bulur, durdurur',
  metrobus: '3 sn otomatik pilot, çok hızlı',
  bozukluk: '+2 bozukluk (en yüksek hız artar)',
};

/** Kaç kez kullanılır */
export const ITEM_USES: Record<ItemId, number> = {
  purna: 1, purna3: 3, kartopu: 1, gudumlu: 1, buz: 1, tos: 1, nazar: 1, elektrik: 1, zabita: 1, metrobus: 1, bozukluk: 1,
};

type Odds = Partial<Record<ItemId, number>>;

/**
 * Sıraya göre olasılıklar (her satırın toplamı 1). frac: 0 = lider, 1 = sonuncu.
 * Öndekilere savunma ve bozukluk, ortadakilere saldırı, sondakilere yetişme eşyaları.
 */
export const ITEM_ODDS: { upTo: number; odds: Odds }[] = [
  { upTo: 0, odds: { buz: 0.3, kartopu: 0.3, bozukluk: 0.25, purna: 0.1, tos: 0.05 } },
  { upTo: 0.34, odds: { kartopu: 0.2, buz: 0.15, bozukluk: 0.1, gudumlu: 0.2, purna: 0.15, tos: 0.15, purna3: 0.05 } },
  { upTo: 0.67, odds: { gudumlu: 0.25, purna3: 0.2, tos: 0.15, purna: 0.15, kartopu: 0.1, nazar: 0.05, zabita: 0.05, elektrik: 0.03, metrobus: 0.02 } },
  { upTo: 1, odds: { purna3: 0.2, nazar: 0.18, metrobus: 0.15, gudumlu: 0.15, zabita: 0.1, purna: 0.1, elektrik: 0.07, tos: 0.05 } },
];

/** Sıra oranına göre satır */
export function oddsFor(frac: number): Odds {
  for (const row of ITEM_ODDS) if (frac <= row.upTo + 1e-9) return row.odds;
  return ITEM_ODDS[ITEM_ODDS.length - 1]!.odds;
}

/**
 * Kutudan çıkan eşya. exclude: o an verilemeyenler (ör. havada zabıta varken ikinci zabıta,
 * kısa süre önce elektrik kesildiyse yeni kesinti); olasılıkları kalanlara dağıtılır.
 */
export function rollItem(frac: number, rnd: number, exclude: ReadonlySet<ItemId> = new Set()): ItemId {
  const odds = oddsFor(frac);
  const list = (Object.entries(odds) as [ItemId, number][]).filter(([id, p]) => p > 0 && !exclude.has(id));
  if (!list.length) return 'purna';
  const total = list.reduce((a, [, p]) => a + p, 0);
  let r = rnd * total;
  for (const [id, p] of list) {
    r -= p;
    if (r < 0) return id;
  }
  return list[list.length - 1]![0];
}
