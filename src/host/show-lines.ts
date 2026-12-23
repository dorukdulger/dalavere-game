/** Sunucunun sözleri. Ad cümlenin öznesidir ya da ekini turkish.ts verir. */
import { withSuffix } from '../shared/turkish';

export const WELCOME = [
  'İyi akşamlar! Bu gece dostluklar sınanacak, puanlar dağıtılacak.',
  'Yılın son yarışmasına hoş geldiniz! Kaybedenler bulaşığa bakar.',
  'Herkes yerini aldıysa başlıyoruz. Yarışmacıları sahneye alalım!',
];

/** Yarışmacı tanıtımı, şapkaya göre (constants.ts HAT_NAMES sırasıyla) */
export const BY_HAT = [
  'Hediye getirmedi ama şapkası hazır.',
  'Bu kadar şıklığa yazık olabilir.',
  'Tacı takmış, tahtı arıyor.',
  'Üşümesin diye geldi, ısınmadan gitmez.',
  'Kafası rüzgârlı, planı yok.',
  'Boynuzlar dekor, hırs gerçek.',
  'Partiye geldi, yarışma çıktı.',
  'Bu gece mutfakta değil, sahnede pişiyor.',
  'Masum duruyor. Kanmayın.',
  'Uzaklardan geldi, yağmaya hazır.',
  'Bu kasaba ikimize dar diyor.',
  'Fiyonk süs değil, uyarı işareti.',
];

export const READY = ['Kadro tamam. Telefonlar elde, gözler ekranda!', 'Bu kadrodan bir şampiyon çıkacak. Mecburen.', 'Alkış bedava, puan değil. Başlıyoruz!'];

export const SECTION = [
  'Yavaştan alıyoruz. Bahaneler için henüz erken.',
  'Isındık. Artık "deneme turuydu" diyemezsiniz.',
  'Bundan sonrası karakter meselesi.',
  'Yan yana oturanlar birbirine güvenmesin.',
  'Bitiş göründü. Hesap yapan yapsın.',
];
export const FINAL = 'Her şey hâlâ mümkün. Sonuncular, bu sizin şansınız!';

export const PICK_FIRST = (name: string) => `İlk seçim kurayla ${withSuffix(name, 'in')}. Seçen, o oyunda bir buçuk kat puan alır!`;
export const PICK = [
  (name: string) => `Sonunculuğun tek güzel yanı: koz ${withSuffix(name, 'de')}.`,
  (name: string) => `${name}, puan yok ama koz var. En iyi olduğun oyunu seç!`,
  (name: string) => `Söz ${withSuffix(name, 'de')}. Hangi oyunda bir buçuk kat istersin?`,
];
export const PICKED = ['Cesur seçim. Göreceğiz.', 'İtirazlar yazılı olarak alınır.', 'Kendine güveniyor, belli.', 'Bunu bekleyen vardı.', 'Kaçış yok, bu oynanacak.'];
export const TIMEOUT = 'Karar veremedi, kurayı ben çektim.';
export const ONLY_ONE = (name: string) => `Geriye tek oyun kaldı. Koz yine de ${withSuffix(name, 'de')}!`;

export const COUNTING = 'Bakalım bu bölüm kime yaramış. Sondan başlıyoruz!';
export const STAR = [
  (name: string, pts: number) => `Bölümün yıldızı ${name}: ${pts} puan topladı.`,
  (name: string, pts: number) => `Bu bölümde kimse ${name} kadar toplamadı: ${pts} puan.`,
];
export const BREAK = 'Çaylar tazelensin, kimse uzağa gitmesin.';
/** Reklam arasında dönen "reklamlar" */
export const ADS = [
  'Bu bölüm, son sarmayı kimin yediğini hâlâ itiraf etmeyenlerin katkılarıyla sunuldu.',
  'Telefonunuz %20 mi? Priz yarışı ayrı kategoride değerlendirilir.',
  'Kumandayı kaybettiniz mi? Üstüne oturuyorsunuz.',
  'Yılbaşı diyeti: ocakta başlar, hep ocakta başlar.',
  'Mandalina kabuğunu masada bırakanlar kameralarımıza takıldı.',
  'Çekirdek: bir tane yiyip bırakabilen olmadı.',
  'Komşular aradı, onları da bekliyorlarmış.',
];
export const THE_END = 'Yarışma bitti! Puanlar kilitlendi, sonuç bende. Ama önce geceye bir bakalım.';
