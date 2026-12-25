/**
 * Klip yazıları: klip ekranda neden çıktı?
 * Kullanıcı isteği (Aralık 20): köşe klipleri yalnızca adı gösteriyordu, sebebi yazmıyordu.
 * Ad hep cümlenin öznesi: Türkçe ek (Doruk'a / Ayşe'ye) tahmin etmek gerekmesin.
 */

/** Anlık (köşe) durum → yazı. n: olayın kişisi (yoksa boş) */
const INSTANT_TEXT: Record<string, (n: string) => string> = {
  kestirme: (n) => `${n} kestirmeyi buldu`,
  purna: (n) => `${n} geriden Purna kaptı`,
  'birini-dusurme': (n) => `${n} birini düşürdü`,
  'bomba-patladi': (n) => `${n} elinde patlattı`,
  'bocek-isirdi': (n) => `${n} böceklere yem oldu`,
  kacin: () => 'Kaçın!',
  'kendi-izine': (n) => `${n} kendi izine çarptı`,
  'son-iki': () => 'Son iki motor kaldı',
  daralma: () => 'Arena daralıyor!',
  fuze: (n) => `${n} güdümlü kartopuyla vurdu`,
  'yoldan-cikardi': (n) => `${n} yoldan çıkarıldı`,
  'mor-turbo': (n) => `${n} mor turbo patlattı`,
  'roket-start': (n) => `${n} roket gibi kalktı`,
  'ters-yon': (n) => `↩️ ${n} ters yönde gidiyor`,
  cevapsiz: (n) => `${n} hiçbir şey yazmadı`,
  'son-saniye': (n) => `${n} son saniyede bildi`,
  mukemmel: (n) => `${n} rengi neredeyse tam tuttu`,
  berbat: (n) => `${n} rengi hiç tutturamadı`,
  'kart-kazandi': (n) => `${n} en çok oyu aldı`,
  'seri-dogru': (n) => `${n} üst üste bildi`,
  'yanlis-hesap': (n) => `${n} yanlış hesapladı`,
  'yakin-takip': (n) => `${n} tampona yapıştı`,
  zabita: (n) => `${n} zabıtayı çağırdı`,
  nazar: (n) => `${n} nazar boncuğunu taktı`,
  metrobus: (n) => `${n} metrobüse bindi`,
  'roket-yedi': (n) => `${n} ikinci roketi de yedi`,
};

/**
 * Köşe klibinin (ya da tur sonunda gösterilen olay fotosunun) yazısı.
 * note: oyun olayın sebebini kendisi verdiyse o (örn. "Elektrikler kesildi!"); kişinin adı başına eklenmez.
 */
export function instantCaption(situation: string, name?: string, note?: string): string {
  if (note) return note;
  const text = INSTANT_TEXT[situation];
  if (text) return text(name ?? '').replace(/\s+/g, ' ').trim();
  return name ?? '';
}

/** Yazısı olan anlık durumlar (test: her anlık durumun yazısı olsun) */
export const CAPTIONED_INSTANTS = Object.keys(INSTANT_TEXT);
