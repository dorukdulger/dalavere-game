/** Telefon, sunucu ve büyük ekran arasındaki tüm mesajlar burada tanımlıdır. */
import type { NightSave, SavedNight } from './night';
import type { PhotoInfo } from './photos';

export interface StickState { x: number; y: number }

/** Her mesaj girdinin TAM durumunu taşır; kaybolan mesaj takılı düğme bırakmaz. */
export interface PlayerInput {
  /** x: sağ +, y: yukarı + ; -1..1 */
  stick: StickState;
  buttons: Record<string, boolean>;
  /** Kaydırıcı değerleri, 0..1 */
  values?: Record<string, number>;
  /** Yazı kutusu */
  text?: string;
}

export const emptyInput = (): PlayerInput => ({ stick: { x: 0, y: 0 }, buttons: {} });

export interface PlayerInfo {
  id: string;
  name: string;
  colorIndex: number;
  hat: number;
  ready: boolean;
  connected: boolean;
  /** Yalnızca geliştirme: sahte telefon. Oyunda bot olarak sunulmaz. */
  fake: boolean;
  /** Gecenin yöneticisi: oyunu seçer, başlatır, ekranları geçer. Sunucu belirler (server/room.ts). */
  admin?: boolean;
}

/** Yöneticinin telefonundan gelen komutlar: ekranı geç · aynı oyunun lobisi · ana menü · geceyi bırak. Süren oyunu yönetici kesemez. */
export type AdminCommand = 'next' | 'again' | 'menu' | 'lobby';
export const ADMIN_COMMANDS: readonly AdminCommand[] = ['next', 'again', 'menu', 'lobby'];

/** Oyun için rahat telefon tutuşu */
export type PhoneHold = 'landscape' | 'portrait';

export interface ButtonSpec {
  id: string;
  label: string;
  /** center: iki yanın arasında ayrı sütun (ör. SOL · ZIPLA · SAĞ) */
  side: 'left' | 'right' | 'center';
  color?: string;
  /** card: cevap kartı görünümü (Dedikodu oylaması) */
  variant?: 'card';
}

export interface SliderSpec {
  id: string;
  label: string;
  /** başlangıç 0..1 */
  value?: number;
}

/** Telefon kontrol düzeni mini oyundan veri olarak gelir. Yeni oyun için telefona kod yazılmaz. */
export interface ControlLayout {
  /** Aynı key'li düzen yeniden kurulursa kaydırıcı değerleri korunur */
  key?: string;
  stick?: boolean;
  buttons: ButtonSpec[];
  /** Yalnız düğmenin kendisine dokunmak sayılır (zamanlama oyunu); yoksa bütün sütun dokunma alanıdır */
  exact?: boolean;
  /** Düğmeleri 2x2 ızgara olarak diz (şıklar) */
  grid?: boolean;
  sliders?: SliderSpec[];
  /** Kaydırıcılar h/s/b ise canlı renk önizlemesi */
  colorPreview?: boolean;
  /** Kaydırıcı "size" ise çerçeve içinde şekil önizlemesi */
  sizePreview?: 'circle' | 'bar' | 'square';
  text?: {
    placeholder: string;
    maxLength: number;
    /** Sayı klavyesi */
    numeric?: boolean;
    /** Yazarken çıkan öneri listesi (telefonda süzülür). "Ad|diğer ad": diğer adlar aranır ama satır olmaz */
    suggestions?: string[];
  };
  /** Kilitli ekranın tamamını bu renge boya (Renk Hafızası: hedef renk telefonda gösterilir) */
  fill?: string;
  /** Kilitli ekranda yan yana renk kutuları (ör. "Hedef" ve "Senin rengin") */
  swatches?: { label: string; color: string }[];
  /** Kontroller yerine mesaj (ör. "Cevabın alındı ✅") */
  locked?: string;
  /** Düğmelerin üstünde biçimli özet (ör. Dedikodu tur sonucu, altında TAMAM düğmesi) */
  summary?: Summary;
  /** Düğmelerin üstünde canlı arena (TV'den 'stream' ile gelen anlık görüntülerle çizilir) */
  arena?: 'zoomies' | 'expensive-car';
}

/** Telefonda biçimli özet kartı: büyük başlık, etiketli satırlar (renkli isim etiketleri ya da not kâğıdı), alt satır */
export interface Summary {
  /** Büyük başlık (ör. "+2 puan") */
  big?: string;
  /** Başlık sönük mü (ör. "Bu tur puan yok") */
  dim?: boolean;
  rows?: {
    label: string;
    text?: string;
    /** text sarı not kâğıdı gibi (cevap) */
    quote?: boolean;
    /** Oyuncu renginde isim etiketleri */
    chips?: { label: string; color: string }[];
    /** İkincil satır: küçük ve sönük */
    small?: boolean;
  }[];
  /** En altta küçük satır (ör. toplam puan, bekleme durumu) */
  foot?: string;
}

export type PhoneView =
  | { screen: 'wait'; title: string; message?: string }
  | {
      screen: 'controls'; title: string; /** zemin rengi (shared/theme.css) */ game?: string; /** Tanıtımda gösterilen kontrol satırları */ legend?: string[]; hint?: string; layout: ControlLayout; practice?: boolean;
      /** Kırmızı alarm: titrer, bu yazı kocaman çıkar (Hediye Bomba: hediye sende) */
      alarm?: string;
      /** Telefonu nasıl tutsun (tanıtımda gösterilir) */
      hold?: PhoneHold;
      /** Tanıtımda "Hazırım": me = bu telefon hazır mı, n/total = kaç kişi hazır */
      ready?: { me: boolean; n: number; total: number; /** Çoğunluk hazır, geri sayım başladı */ soon?: boolean };
      /** Kaç cevabı geri çevrildi: artınca telefon yazı kutusunu boşaltır (cevap TV'ye ulaşmadan silinmesin) */
      refused?: number;
    }
  /** intro: tanıtım ekranı açık; yönetici bu turu izliyorsa da "Beklemeden başla" diyebilsin */
  | { screen: 'spectate'; title: string; message?: string; intro?: boolean }
  /** kicker: neyin sonucu (oyunun adı ya da "Genel sıralama"). small: büyük sayının altındaki yazı. place yoksa yalnız başlık */
  | { screen: 'result'; kicker: string; title: string; place: number | null; big: string; small: string }
  | { screen: 'watch' }
  /** Tek büyük düğme (Game Show: selam ver, hazırım) ya da oyun seçimi. once: basınca söner */
  | { screen: 'press'; kicker?: string; title: string; button?: string; small?: string; once?: boolean; /** Tek düğme yerine oyun seçimi (Game Show) */ options?: { id: string; label: string; note: string }[] }
  /** 2026 foto sunumu için foto yükleme (gecenin başında) */
  | { screen: 'photos'; max: number }
  | { screen: 'final'; title: string; place: number; total: number; lines?: string[]; /** Kürsü ekranı: gece bitti, yönetici yeni oyuna geçebilir */ over?: boolean };

export type Phase = 'lobby' | 'game';

export interface NetAddress { name: string; ip: string; recommended: boolean }

export type PhoneToServer =
  /** key: 'welcome' ile gelen gizli anahtar; kimlik ancak onunla geri alınır */
  | { type: 'hello'; playerId?: string; key?: string; fake?: boolean }
  | { type: 'profile'; name?: string; colorIndex?: number; hat?: number }
  | { type: 'ready'; ready: boolean }
  | { type: 'input'; seq: number; state: PlayerInput }
  | { type: 'emoji'; emoji: string }
  /** Oyun tanıtımında "Hazırım" */
  | { type: 'intro_ready' }
  /** 'press' ekranındaki düğme */
  | { type: 'press'; choice?: string }
  /** Yalnız yöneticiden kabul edilir */
  | { type: 'admin'; command: AdminCommand }
  | { type: 'set_admin'; playerId: string }
  /** Oyuncuyu çıkar: yalnız yöneticiden ve yalnız lobide kabul edilir */
  | { type: 'kick'; playerId: string }
  /** Foto adımında "Bitti" ya da "Fotoğrafım yok, geç" */
  | { type: 'photos_done' }
  /** Bağlantı gerçekten yaşıyor mu (uykudan dönen telefonda ölü soket açık görünebilir) */
  | { type: 'ping' };

export type ServerToPhone =
  | { type: 'pong' }
  | { type: 'welcome'; playerId: string; key: string; resumed: boolean }
  | { type: 'rejected'; reason: 'room_full'; message: string }
  | { type: 'players'; players: PlayerInfo[]; phase: Phase }
  | { type: 'view'; view: PhoneView | null }
  /** Canlı oyun durumu (ör. Zoomies arenası); saklanmaz, yalnızca bağlı telefonlara iletilir */
  | { type: 'stream'; data: unknown }
  /** Foto yükleme açık mı, bu telefonun yüklediği fotolar */
  | { type: 'photos'; open: boolean; max: number; mine: PhotoInfo[] };

export type HostToServer =
  | { type: 'host_hello' }
  | { type: 'phase'; phase: Phase }
  | { type: 'view'; to: string; view: PhoneView }
  | { type: 'view_all'; view: PhoneView }
  | { type: 'stream'; data: unknown }
  | { type: 'dev_add_fakes'; count: number }
  | { type: 'dev_remove_fakes' }
  /** TV'deki listeden tek tıkla yönetici yap */
  | { type: 'set_admin'; playerId: string }
  /** Her turdan sonra gecenin kaydı; null: kayıt silinsin (gece bitti ya da vazgeçildi) */
  | { type: 'save_night'; night: NightSave | null }
  /** Foto yüklemeyi aç/kapat; reset: önceki gecenin fotolarını sil (yeni gecenin foto adımı) */
  | { type: 'photos_open'; open: boolean; reset?: boolean }
  /** Test paneli: sahte oyuncular adına örnek fotolar üret / bütün fotoları sil */
  | { type: 'dev_test_photos'; count: number }
  | { type: 'dev_clear_photos' };

export type ServerToHost =
  | { type: 'host_welcome'; addresses: NetAddress[]; port: number; players: PlayerInfo[]; phase: Phase; saved: SavedNight | null }
  | { type: 'players'; players: PlayerInfo[] }
  | { type: 'input'; playerId: string; state: PlayerInput }
  | { type: 'emoji'; playerId: string; emoji: string }
  | { type: 'intro_ready'; playerId: string }
  | { type: 'press'; playerId: string; choice?: string }
  | { type: 'admin'; command: AdminCommand }
  | { type: 'photos_done'; playerId: string }
  /** Oyuncunun foto sayısı değişti (yükleme/silme) */
  | { type: 'photo_count'; playerId: string; count: number };

export const WS_PHONE_PATH = '/ws/phone';
export const WS_HOST_PATH = '/ws/host';
export const CLOSE_REPLACED = 4001;
export const CLOSE_ROOM_FULL = 4002;
/** Büyük ekranı açma izni yok (server/access.ts) */
export const CLOSE_NOT_TV = 4003;
/** Yönetici lobide çıkardı: telefon kendiliğinden geri bağlanmaz */
export const CLOSE_KICKED = 4004;
/** Foto yükleyen ve silen telefon anahtarını bu başlıkla yollar */
export const PLAYER_KEY_HEADER = 'x-player-key';

const clamp1 = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0;

/** Ağdan gelen girdiyi doğrular; bozuksa null. */
export function sanitizeInput(raw: unknown): PlayerInput | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as { stick?: unknown; buttons?: unknown };
  const stick = (r.stick && typeof r.stick === 'object' ? r.stick : {}) as Record<string, unknown>;
  const buttons: Record<string, boolean> = {};
  if (r.buttons && typeof r.buttons === 'object') {
    let n = 0;
    for (const [k, v] of Object.entries(r.buttons as Record<string, unknown>)) {
      if (n++ >= 8 || k.length > 16) break;
      buttons[k] = v === true;
    }
  }
  const out: PlayerInput = { stick: { x: clamp1(stick.x), y: clamp1(stick.y) }, buttons };
  const rv = (raw as { values?: unknown }).values;
  if (rv && typeof rv === 'object') {
    const values: Record<string, number> = {};
    let n = 0;
    for (const [k, v] of Object.entries(rv as Record<string, unknown>)) {
      if (n++ >= 6 || k.length > 16) break;
      if (typeof v === 'number' && Number.isFinite(v)) values[k] = Math.max(0, Math.min(1, v));
    }
    out.values = values;
  }
  const rt = (raw as { text?: unknown }).text;
  if (typeof rt === 'string') out.text = rt.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 60);
  return out;
}

export function parseJson(data: unknown): unknown {
  try {
    return JSON.parse(String(data));
  } catch {
    return null;
  }
}

/** Boyut Hafızası: kaydırıcı (0..1) → çerçeveye oranla boyut. Telefon ve büyük ekran aynı formülü kullanır. */
export const SIZE_MIN = 0.08;
export const SIZE_SPAN = 0.84;
