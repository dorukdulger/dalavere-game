import type { ControlLayout, PlayerInfo, PlayerInput } from '../../shared/protocol';
import type { Sfx } from '../sfx';
import type { MediaClip } from '../memes';
import type { Stage } from '../stage';

export interface GameContext {
  /** Bu tura katılanlar (tur başında bağlı olanlar). */
  players: PlayerInfo[];
  seed: number;
  /** İçinde tur olan oyunda (series.ts) kaçıncı tur, 1'den */
  round?: number;
  /** İlk turun tohumu: turlar arasında tekrar etmesin diye (araba temaları) */
  firstSeed?: number;
  /** Game Show: tek oyun ayarları (seçili pist gibi) geçmez, çeşit olsun */
  free?: boolean;
  stage: Stage;
  sfx: Sfx;
  /** Mini oyunun kendi DOM katmanı (HUD). dispose'da temizlenir. */
  hud: HTMLElement;
  isConnected(playerId: string): boolean;
  /** Gecenin yöneticisi mi (oyun içi hakem kararları onun telefonunda çıkar) */
  isAdmin?(playerId: string): boolean;
  /**
   * Olay yayar. Mini oyun puan ve meme bilmez. Örn: emit("shortcut_found", id)
   * note: klip yazısı olarak olayın sebebi (verilmezse olaya göre hazır yazı)
   */
  emit(event: string, playerId?: string, note?: string): void;
  /** Telefondaki ipucu satırını günceller. refused: yazdığı cevap geri çevrildi, yazı kutusu boşalsın */
  setHint(playerId: string, hint: string, refused?: boolean): void;
  /** Oyuncunun telefon kontrollerini değiştirir (ör. her soruda yeni şıklar). */
  setControls(playerId: string, layout: ControlLayout, hint?: string): void;
  /** Meme kütüphanesi (Meme Kartları): klipleri listele ve tam ekran oynat */
  media: {
    clips(): MediaClip[];
    play(clip: MediaClip, opts?: { caption?: string; maxSeconds?: number; imageSeconds?: number }): Promise<boolean>;
    skip(): void;
  };
  /** Canlı durumu tüm telefonlara yayınla (ör. Zoomies arenası). Saklanmaz; sık çağrılabilir. */
  stream(data: unknown): void;
  /** Arkadaki oyun müziğinin hızı (1 normal; Pahalı Araba son turda hızlandırır) */
  musicRate?(rate: number): void;
  /** Oyuncunun işi bitti: telefonu seyirci/emoji ekranına geçer. */
  markDone(playerId: string, title: string): void;
  /** Telefon alarmı: ekran kırmızı yanar, titrer, kocaman bu yazı çıkar (kontroller yerinde kalır). null: kapat */
  setAlarm?(playerId: string, text: string | null): void;
  /** Kendi içinde tur oynayan oyunun (series.ts) ara sıralaması: biten turun telefon ekranları */
  roundOver?(title: string, rows: { id: string; place: number; points: number; total: number }[]): void;
  /** Sonraki iç tur başlıyor: herkes yeniden kumandada */
  roundStart?(): void;
}

export interface MiniGameResult {
  /** [["a"], ["b","c"], ["d"]] = b ve c berabere */
  ranking: string[][];
  /** 0-100 */
  performance: Record<string, number>;
  /** Oyunun kendi içindeki puan (gecenin puanı değil): doğru cevaplar, oylar, iç turların toplamı */
  scores?: Record<string, number>;
  /** yalnızca yarış: 1. ve 2. arası saniye */
  marginSeconds?: number;
  /** Sonuç tablosunda ismin yanındaki küçük not (ör. "3 turda 14") */
  notes?: Record<string, string>;
}

export interface MiniGame {
  id: string;
  title: string;
  /** tek cümle */
  rule: string;
  layout: ControlLayout;
  /** Tanıtım ekranında gösterilecek kontrol özeti */
  controlsLegend: string[];
  isAvailable(ctx: Pick<GameContext, 'players'>): boolean;
  init(ctx: GameContext): Promise<void>;
  start(): void;
  onInput(playerId: string, input: PlayerInput): void;
  update(dt: number): void;
  isFinished(): boolean;
  /** "Geç": oyunun içindeki bekleme ekranı (ara sıralama) hemen kapansın */
  skip?(): void;
  getResult(): MiniGameResult;
  /** sahne, dinleyici ve GPU kaynakları temizlenir */
  dispose(): void;
  /** YALNIZCA GELİŞTİRME: sahte telefonlar için otomatik pilot. Oyunda bot olarak sunulmaz. */
  devAutopilot?(playerId: string, dt: number): PlayerInput;
}
