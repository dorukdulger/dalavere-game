import { avatarSvg } from '../shared/avatar';
import { HOLD_TEXT, MIN_PLAYERS, PLAYER_COLORS } from '../shared/constants';
import { INSTANTS_OF_GAME, MAX_INTRO_SECONDS, PHOTO_SHOW_MUSIC, RESULT_SITUATIONS } from '../shared/memes';
import { PHOTO_MAX_PER_PLAYER, PHOTO_STEP_SECONDS, type PhotoInfo } from '../shared/photos';
import { playPhotoShow, preloadPhotos, type ShowHandle, type ShowPhoto } from './photo-show';
import type { AdminCommand, ControlLayout, PhoneView, PlayerInfo, PlayerInput } from '../shared/protocol';
import type { NightSave } from '../shared/night';
import type { HostApp } from './app';
import type { ClipScope } from './memes';
import { DEFAULT_CREDITS, creditsRoll, loadCredits, type Credits } from './credits';
import { tvUrl } from './net';
import { PICK_BONUS, pickChooser, pickOptions, sectionAt, sectionsOf, takeFirst, type Section } from './night-sections';
import { NightShow, type StandingRow } from './show';
import { FinalScene } from './final';
import { gameById, innerRounds, makeGame, winPoints } from './minigames/registry';
import type { GameContext, MiniGame } from './minigames/types';
import { makeRng } from '../shared/rng';
import { markHtml } from '../shared/mark';
import { withSuffix } from '../shared/turkish';
import {
  applyRound, emptyScores, multiplierFor, normalizeRanking, placesFromRanking, rankByPoints, scoreboard, standings,
  finalRoles,
} from './scoring';
import { clipPlan, clipSlot, freshMemory, isNightWide, markPlayed, pickSituations, type ClipSlot, type SituationPick } from './situations';
import { planNight } from './night-plan';
import { boardHtml, escapeHtml, moveArrow, settleBoard, type BoardRow } from './board';
import { INTRO_WAIT, mostReady } from './ready';
import { SkipGuard } from './skip-guard';
import { musicEnabled } from './settings';
import { nightSummary, playSlides, type SlideDeck, type RoundRecord, type Slide } from './wrapped';
import { instantCaption } from './captions';

type Step = 'waiting' | 'announce' | 'clip' | 'photos' | 'show' | 'intro' | 'play' | 'result' | 'blockboard' | 'scoreboard' | 'wrapped' | 'final';

/**
 * Oyun bloğu (kullanıcı isteği, Aralık 20): aynı oyunun art arda oynanan turları. Tur aralarında yalnız
 * tur sonucu; blok bitince o oyunun toplam puanına göre klip → o oyunun sıralaması → genel puan tablosu.
 */
interface Block {
  gameId: string;
  title: string;
  icon: string;
  rounds: number;
  points: Record<string, number>;
  /** Oyunun kendi içindeki puanlar, turların toplamı */
  scores?: Record<string, number>;
  perf: Record<string, number[]>;
  totalsBefore: Record<string, number>;
  margin?: number;
}
/** single: tek oyun (test) · mixed: Game Show · custom: Özel Seçim. Foto adımı ve sunumu yalnızca parti modlarında. */
export type NightMode = 'single' | 'mixed' | 'custom';

const WATCHING = { title: 'Bu turu izliyorsun', message: 'Bir sonraki turda katılacaksın. Tepki gönder:' };
const DUR = { announce: 4, result: 5, scoreboard: 6, failed: 4 };
/** Game Show'da tablolar biraz daha uzun durur */
const SHOW_DUR = { result: 7, scoreboard: 8 };
/** Herkes hazır olduktan sonra "Herkes hazır" yazısının kalma süresi */
const INTRO_GO = 1;

/** Mini oyun olayı → anlık meme durumu */
const INSTANT_FOR_EVENT: Record<string, string> = {
  shortcut_found: 'kestirme',
  purna: 'purna',
  'birini-dusurme': 'birini-dusurme',
  'bomba-patladi': 'bomba-patladi',
  'bocek-isirdi': 'bocek-isirdi',
  kacin: 'kacin',
  'kendi-izine': 'kendi-izine',
  'son-iki': 'son-iki',
  daralma: 'daralma',
  fuze: 'fuze',
  'roket-yedi': 'roket-yedi',
  'yoldan-cikardi': 'yoldan-cikardi',
  'mor-turbo': 'mor-turbo',
  'roket-start': 'roket-start',
  'ters-yon': 'ters-yon',
  cevapsiz: 'cevapsiz',
  'son-saniye': 'son-saniye',
  mukemmel: 'mukemmel',
  berbat: 'berbat',
  'kart-kazandi': 'kart-kazandi',
  'seri-dogru': 'seri-dogru',
  'yakin-takip': 'yakin-takip',
  zabita: 'zabita',
  nazar: 'nazar',
  metrobus: 'metrobus',
};

/**
 * Kesilen sahneler: bu kadar turluk gecelerde, Wrapped'den sonra hâlâ görülmemiş klipler kısa kısa gösterilir.
 * Kapatmak için minRounds'u çok büyük yap.
 */
const OUTTAKES = { minRounds: 10, maxClips: 15, maxSeconds: 8, imageSeconds: 6, longImage: 12 };
/** Köşe doluyken gelen anlık olay en fazla bu kadar bekler: geç gelen klip olaydan kopuk duruyor (kullanıcı, Aralık 22) */
const PENDING_INSTANT_SECONDS = 1.5;
/** Bir oyunda köşede en fazla bu kadar klip; içinde birkaç tur olan oyunda tur başına (kullanıcı, Aralık 22: 2 azdı) */
const CORNER_CLIPS = { game: 4, round: 3 };
/** Kayan jenerik süresi: mutlu son klibiyle (en fazla 35 sn) aşağı yukarı aynı */
const CREDITS_SECONDS = 34;

interface ClipReq { id: string; caption?: string; scope?: ClipScope; max?: number; kind?: 'video' | 'image' }
const GENEL: ClipScope = { text: 'Genel sıralama' };
/** pick: klip çalınca hatırlanacak durum (markPlayed) */
interface ResultReq extends ClipReq { pick?: SituationPick }
/** Kendi klipleri bitince (ya da hiç yoksa) bu durumların klipleri de uyar */
const CLIP_POOL: Record<string, string[]> = {
  sonuncu: ['acik-ara-sonuncu', 'ust-uste-sonuncu', 'berbat', 'siralamada-dusus'],
  'normal-galibiyet': ['ezici-galibiyet', 'son-anda', 'kart-kazandi', 'mukemmel'],
};
/** Yalnız olduğu anda anlamlı olaylar: oyun sonunda anılmaz */
const MOMENT_ONLY = ['kacin', 'son-iki', 'daralma'];

/** Akış yöneticisi: Tanıtım → Mini oyun → Sonuç → Meme → Puan tablosu, N tur, sonra Final. */
export class Flow {
  private stepNow: Step = 'waiting';
  /** Her yeni ekran kısa süre "Geç"e kapalı: çift dokunma ya da geç gelen komut onu atlamasın */
  private skipGuard = new SkipGuard();
  private get step(): Step {
    return this.stepNow;
  }
  private set step(s: Step) {
    this.stepNow = s;
    this.skipGuard.block(performance.now());
  }
  private timer = 0;
  private paused = false;
  private round = 0;
  private scores = emptyScores();
  private prevTotals: Record<string, number> = {};
  private lastPoints: Record<string, number> = {};
  private bag: string[] = [];
  private block: Block | null = null;
  /** Bu tur oyunun son turu mu (klip + oyun sıralaması + genel tablo gelir) */
  private blockEnds = true;
  private lastGameId: string | null = null;
  private game: MiniGame | null = null;
  private participants: string[] = [];
  private done = new Set<string>();
  private hints = new Map<string, string>();
  /** Oyuncu → geri çevrilen cevap sayısı (telefon kutuyu boşaltır) */
  private refused = new Map<string, number>();
  private layouts = new Map<string, ControlLayout>();
  private alarms = new Map<string, string>();
  /** Oyunun iki iç turu arası: telefonlarda ara sıralama durur, yeni turun ipuçları yalnız saklanır */
  private between = false;
  private playStarted = 0;
  private initDone = false;
  /** Tanıtımda "Hazırım" diyenler */
  private introReady = new Set<string>();
  /** Herkes hazır: kısa "Herkes hazır" sonrası oyun başlar */
  private introGo = false;
  /** Foto adımında "Bitti"/"Geç" diyenler */
  private photosDone = new Set<string>();
  private photoClock = -1;
  /** Gece sonu foto sunumu (oynarken) ve önden indirilen fotolar */
  private photoShow: ShowHandle | null = null;
  private photosPreload: Promise<ShowPhoto[]> | null = null;
  private announcedLast3 = false;
  private announcedLast = false;
  /** Kesilen sahneler oynuyor (Escape hepsini geçer) */
  private outtakes = false;
  private seenIntro = new Set<string>();
  private memory = freshMemory();
  private maxPossible = 0;
  /** Süren oyunun birincisine verdiği puan (2 kat hariç) */
  private win = 0;
  private pendingPicks: SituationPick[] = [];
  /** Oyunda olup köşede çalamayan olaylar (köşe doluydu ya da klibi okunması gereken foto): oyun sonunda tam ekran */
  private missed = new Map<string, ResultReq>();
  private history: RoundRecord[] = [];
  private slides: SlideDeck | null = null;
  private everyone = new Map<string, PlayerInfo>();
  private known = new Set<string>();
  private screen: HTMLElement;
  private hud: HTMLElement;
  private pausedEl: HTMLElement | null = null;
  private stopTicker: () => void;
  private finalScene: FinalScene | null = null;
  /** Game Show: oyunların arasındaki yarışma programı (kullanıcı isteği, Aralık 23) */
  private show: NightShow | null = null;
  private showOpened = false;
  /** Oyunu en son seçen: arka arkaya aynı kişi olmasın */
  private lastChooser: string | null = null;
  /** Bu oyunun kozu kimde: puanı PICK_BONUS katı */
  private koz: string | null = null;
  private clipToken = 0;
  private destroyed = false;
  /** Oyunlar bitti: özet, final, jenerik, kürsü */
  private ended = false;
  private rng = makeRng(Date.now() & 0xffffffff);
  private onKey = (e: KeyboardEvent) => this.key(e);
  /** Test paneli: bir sonraki karede mini oyun hata fırlatmış gibi davran. */
  crashNext = false;

  constructor(private app: HostApp, private totalRounds: number, private gameIds: string[], private mode: NightMode = 'single', saved?: NightSave) {
    this.screen = document.createElement('div');
    document.getElementById('overlay')!.append(this.screen);
    this.hud = document.getElementById('hud')!;
    if (saved) this.restore(saved);
    // Yeni gece: yarım kalan eskisi, ilk oyunda TV yenilenirse geri gelmesin
    else if (totalRounds > 1) app.saveNight(null);
    for (const p of app.players()) {
      this.everyone.set(p.id, p);
      // Lobide kopup hiç dönmeyen, gecenin tablosuna 0 puanlı sonuncu olarak girmesin
      if (p.connected) this.known.add(p.id);
    }
    if (mode === 'mixed') this.show = new NightShow(app, this.rng, (id) => this.everyone.get(id));
    this.stopTicker = app.stage.addTicker((dt) => this.tick(dt));
    window.addEventListener('keydown', this.onKey);
    void loadCredits().then((list) => (this.creditList = list));
    app.net.send({ type: 'phase', phase: 'game' });
    app.memes.newNight();
    if (saved) this.openPhotos();
    void app.memes.refresh().then(() => app.memes.preload([...RESULT_SITUATIONS, ...gameIds.map((g) => `tanitim-${g.split('*')[0]}`)]));
    this.beginRound();
  }

  destroy() {
    this.destroyed = true;
    this.pausedEl?.remove();
    this.app.memes.setPaused(false);
    this.show?.close();
    this.slides?.stop();
    this.credits?.stop();
    this.photoShow?.stop();
    this.photoShow = null;
    this.app.memes.stopMusic();
    this.clipToken++;
    this.app.memes.skip();
    this.app.memes.stopInstant();
    this.disposeGame();
    this.finalScene?.dispose();
    this.finalScene = null;
    this.stopTicker();
    window.removeEventListener('keydown', this.onKey);
    this.screen.remove();
    this.holdEl?.remove();
  }

  // ------------------------------------------------------------ dış olaylar
  onPlayers(players: PlayerInfo[]) {
    for (const p of players) {
      // Aynı nesne güncellenir: süren oyun da yeni adı görür
      const old = this.everyone.get(p.id);
      if (old) Object.assign(old, p);
      else this.everyone.set(p.id, p);
      if (!this.known.has(p.id) && p.connected) {
        // Sonradan gelen: tanıtımdaysa bu oyuna (tick), değilse sıradakine 0 puanla katılır.
        this.known.add(p.id);
        if (this.ended) this.app.view(p.id, { screen: 'watch' });
        else if (this.step === 'photos') this.app.view(p.id, { screen: 'photos', max: PHOTO_MAX_PER_PLAYER });
        else this.app.view(p.id, { screen: 'spectate', title: 'Hoş geldin!', message: 'Bir sonraki turda katılacaksın. O zamana kadar tepki gönder:', intro: this.step === 'intro', playing: this.step === 'play' });
      }
    }
    if (this.step === 'photos') this.renderPhotoStep();
    // Tanıtımda biri koparsa hazır sayılır (beklemeyelim)
    if (this.step === 'intro') this.refreshReady();
  }

  /** Telefon foto adımında "Bitti" ya da "Geç" dedi */
  onPhotosDone(pid: string) {
    if (this.step !== 'photos' || this.photosDone.has(pid)) return;
    this.photosDone.add(pid);
    this.app.view(pid, { screen: 'wait', title: 'Teşekkürler!', message: 'Diğerleri bekleniyor… Gecenin özetine kadar foto eklemeye devam edebilirsin.' });
    this.renderPhotoStep();
  }

  /** Bir oyuncunun foto sayısı değişti */
  onPhotoCount() {
    if (this.step === 'photos') this.renderPhotoStep();
  }

  /** Telefon tanıtımda "Hazırım"a bastı */
  onIntroReady(pid: string) {
    if (this.step !== 'intro' || !this.game || !this.participants.includes(pid) || this.introReady.has(pid)) return;
    this.introReady.add(pid);
    this.refreshReady();
  }

  /** Telefondaki tek büyük düğme (yarışma programı) */
  onPress(pid: string, choice?: string) {
    if (this.step === 'show' && !this.paused) this.show?.press(pid, choice);
  }

  onInput(id: string, input: PlayerInput) {
    if (this.step !== 'play' || !this.game || this.paused) return;
    if (!this.participants.includes(id)) return;
    if (this.everyone.get(id)?.fake) return; // sahte telefonu otopilot sürer
    try {
      this.game.onInput(id, input);
    } catch (err) {
      this.fail(err);
    }
  }

  // ------------------------------------------------------------ döngü
  private tick(dt: number) {
    if (this.paused) return;
    if (this.step === 'waiting') {
      if (this.connectedIds().length >= MIN_PLAYERS) this.afterWait();
      return;
    }
    if (this.step === 'play' && this.game) {
      if (this.allGone()) return;
      try {
        if (this.crashNext) {
          this.crashNext = false;
          throw new Error('Test: yapay mini oyun hatası');
        }
        if (this.game.devAutopilot) {
          for (const id of this.participants) {
            if (this.everyone.get(id)?.fake) this.game.onInput(id, this.game.devAutopilot(id, dt));
          }
        }
        this.game.update(dt);
        this.retryInstant(dt);
        if (this.game.isFinished()) this.finishGame();
      } catch (err) {
        this.fail(err);
      }
      return;
    }
    if (this.step === 'final' || this.step === 'clip' || this.step === 'wrapped') return;
    if (this.step === 'show') {
      try {
        this.show?.update(dt);
      } catch (err) {
        // Sahnedeki hata geceyi kilitlemesin: o adım geçilir
        console.error('Yarışma programı hatası:', err);
        this.show?.skip();
      }
      return;
    }
    if (this.step === 'photos') {
      this.timer -= dt;
      const clock = Math.max(0, Math.ceil(this.timer));
      if (clock !== this.photoClock) {
        this.photoClock = clock;
        this.renderPhotoStep();
      }
      if (this.timer <= 0 || this.photosAllDone()) this.endPhotoStep();
      return;
    }
    if (this.step === 'intro') {
      // Süre yok: oyun hazır ve herkes "Hazırım" deyince (sahte ve kopuk oyuncular hazır sayılır) başlar
      if (!this.initDone) return;
      if (!this.introGo) {
        // Seçim anında kopuk olan ya da yeni gelen bu oyunu kaçırmasın: oyun onunla yeniden kurulur
        if (this.connectedIds().some((id) => !this.participants.includes(id))) return this.setUpGame(this.turn, true);
        if (!this.allReady()) return this.waitRest(dt);
        this.introGo = true;
        this.timer = INTRO_GO;
        this.renderReady();
      }
    }
    this.timer -= dt;
    if (this.timer <= 0) this.advance();
  }

  /** Çoğunluk hazırken kalanları bekleme süresi (sn); işlemiyorsa Infinity */
  private introLeft = Infinity;

  /** Telefonunu bırakan biri (yönetici de olabilir) tanıtımı kilitlemesin: çoğunluk hazırsa geri sayımla başlar */
  private waitRest(dt: number) {
    const on = this.participants.filter((id) => this.everyone.get(id)?.connected);
    const real = on.filter((id) => !this.everyone.get(id)?.fake);
    if (on.length < MIN_PLAYERS || !mostReady(real.filter((id) => this.introReady.has(id)).length, real.length)) {
      if (this.introLeft === Infinity) return;
      this.introLeft = Infinity;
      return this.refreshReady();
    }
    if (this.introLeft === Infinity) {
      this.introLeft = INTRO_WAIT;
      return this.refreshReady();
    }
    const before = Math.ceil(this.introLeft);
    this.introLeft -= dt;
    if (this.introLeft <= 0) return this.readyAll();
    if (Math.ceil(this.introLeft) !== before) this.renderWait();
  }

  private readyAll() {
    this.participants.forEach((pid) => this.introReady.add(pid));
    this.refreshReady();
  }

  private advance() {
    switch (this.step) {
      case 'announce':
        this.prepareGame();
        break;
      case 'intro':
        this.startGame();
        break;
      case 'result':
        // Oyunun turları sürüyorsa klip ve tablo yok: doğrudan sonraki tur
        if (this.blockEnds) this.playResultMemes();
        else this.nextRound();
        break;
      case 'blockboard':
        this.showScoreboard();
        break;
      case 'scoreboard':
        this.nextRound();
        break;
      default:
        break;
    }
  }

  /** Gecenin kaydı (tur puanlanır puanlanmaz): TV yenilenirse sıradaki turdan sürer. Tek turluk deneme oyunu kaydedilmez. */
  private save(nextRound: number) {
    if (this.totalRounds < 2) return;
    this.app.saveNight({
      v: 1,
      round: nextRound,
      totalRounds: this.totalRounds,
      mode: this.mode,
      gameIds: this.gameIds,
      bag: this.bag,
      lastGameId: this.lastGameId,
      scores: this.scores,
      players: [...this.everyone.values()],
      extra: {
        block: this.block,
        memory: this.memory,
        maxPossible: this.maxPossible,
        history: this.history,
        announcedLast3: this.announcedLast3,
        announcedLast: this.announcedLast,
        seenIntro: [...this.seenIntro],
      },
    });
  }

  private restore(s: NightSave) {
    // Kopya: kayıt lobide de duruyor, oyun üstüne yazmasın
    const c = structuredClone(s);
    const x = c.extra as Partial<{ block: Block | null; memory: ReturnType<typeof freshMemory>; maxPossible: number; history: RoundRecord[]; announcedLast3: boolean; announcedLast: boolean; seenIntro: string[] }>;
    this.openingPlayed = true;
    this.round = c.round;
    this.bag = c.bag;
    this.lastGameId = c.lastGameId;
    this.scores = c.scores;
    this.prevTotals = { ...c.scores.totals };
    this.block = x.block ?? null;
    this.memory = { ...freshMemory(), ...x.memory };
    this.maxPossible = x.maxPossible ?? 0;
    this.history = x.history ?? [];
    this.announcedLast3 = x.announcedLast3 ?? false;
    this.announcedLast = x.announcedLast ?? false;
    this.seenIntro = new Set(x.seenIntro);
    for (const p of c.players) {
      this.everyone.set(p.id, { ...p, connected: false });
      this.known.add(p.id);
    }
  }

  private nextRound() {
    this.disposeGame();
    this.round++;
    this.save(this.round);
    this.beginRound();
  }

  /** Klipten sonra: oyun birden çok tur oynandıysa önce o oyunun sıralaması, sonra genel tablo */
  private afterMeme() {
    if (this.show && !this.sectionLeft()) return this.endSection();
    if (this.block && this.block.rounds > 1) this.showBlockBoard();
    else this.showScoreboard();
  }

  // ------------------------------------------------------------ yarışma programı (Game Show)
  private section(): Section {
    return sectionAt(this.round, this.totalRounds);
  }

  /** Bu oyundan sonra bölümde kalan oyun */
  private sectionLeft() {
    return this.section().to - this.round - 1;
  }

  /** Sahnedeki adım: bitince sıradaki. Her adım "Geç"i kısa süre kapatır (step) */
  private onShow(run: (show: NightShow, next: () => void) => void, next: () => void) {
    this.step = 'show';
    this.setScreen('');
    run(this.show!, next);
  }

  /** Açılış (gecede bir kez) → bölüm kartı → final / son oyun klibi → oyun seçimi → oyun */
  private beginShowRound() {
    const s = this.section();
    const ids = this.connectedIds();
    const play = () => {
      this.show!.close();
      this.prepareGame();
    };
    const choose = () => {
      this.koz = null;
      const all = this.gameIds.filter((id) => gameById(id));
      const chooser = this.chooser(ids);
      if (all.length < 2 || !chooser) return play();
      this.fillBag(all, this.totalRounds - this.round);
      const played = new Set(this.history.map((h) => h.gameId));
      const games = pickOptions(this.bag, played, (id) => gameById(id)?.kind ?? '', this.lastGameId, this.rng);
      this.lastChooser = chooser;
      this.step = 'show';
      this.setScreen('');
      this.show!.choose(ids, { chooser, first: this.round === 0, games, label: `${s.title} · ${this.round - s.from + 1}. oyun` }, (gameId) => {
        this.bag = takeFirst(this.bag, gameId);
        this.koz = chooser;
        play();
      });
    };
    /** Klip varsa sahne kapanır, klipten sonra yeniden kurulur */
    const clip = (req: ClipReq, next: () => void) => {
      if (!this.app.memes.has(req.id)) return next();
      this.show!.close();
      if (!this.playClips([req], next)) next();
    };
    const lastGame = () => {
      if (!this.lastAt(this.round)) return choose();
      this.announcedLast = true;
      clip({ id: 'son-tur', caption: 'SON OYUN' }, choose);
    };
    const card = () => {
      if (this.round !== s.from) return lastGame();
      const index = sectionsOf(this.totalRounds).findIndex((x) => x.from === s.from);
      this.onShow((show, next) => show.section(ids, s, index, next), () => {
        if (!this.last3At(this.round)) return lastGame();
        this.announcedLast3 = true;
        clip({ id: 'son-3-tur', caption: this.callCaption('BÜYÜK FİNAL') }, lastGame);
      });
    };
    if (this.round > 0 || this.showOpened) return card();
    this.showOpened = true;
    this.onShow((show, next) => show.opening(ids, next), card);
  }

  /** Oyunu seçecek kişi; gerçek telefon varken sahteler sıraya girmez */
  private chooser(ids: string[]): string | null {
    const real = ids.filter((id) => !this.everyone.get(id)?.fake);
    return pickChooser(this.scores.totals, real.length ? real : ids, this.lastChooser, this.rng);
  }

  /** Bölüm bitti: sondan başa puanlar → reklam arası. Son bölümde tablo yok: şampiyon finalde belli olur */
  private endSection() {
    const s = this.section();
    // Oyunun sahnesi önce sökülür: sonra sökülürse ekranı boşaltır, stüdyo görünmez
    this.disposeGame();
    if (s.final) return this.onShow((show, next) => show.theEnd([...this.known], next), () => {
      this.show!.close();
      this.showFinal();
    });
    const ids = [...this.known];
    const gained: Record<string, number> = {};
    const before: Record<string, number> = { ...this.scores.totals };
    for (const h of this.history.filter((x, i) => (x.round ?? i) >= s.from)) {
      for (const [id, p] of Object.entries(h.points)) {
        gained[id] = (gained[id] ?? 0) + p;
        before[id] = (before[id] ?? 0) - p;
      }
    }
    const from = new Map(scoreboard({ totals: before, places: {} }, ids).map((r) => [r.id, r.place]));
    const rows = scoreboard(this.scores, ids).map((r): StandingRow => ({ ...r, gain: gained[r.id] ?? 0, from: from.get(r.id) ?? r.place }));
    const next = sectionAt(s.to, this.totalRounds);
    this.onShow((show, then) => show.standings(ids, rows, s, `${this.totalRounds - s.to} oyun kaldı`, then), () => {
      this.onShow((show, then) => show.breakTime(this.connectedIds(), next.title, then), () => this.nextRound());
    });
  }

  /** O oyunun (bloğun) toplam puan sıralaması */
  private showBlockBoard() {
    const block = this.block!;
    this.step = 'blockboard';
    this.timer = DUR.scoreboard;
    const ranking = rankByPoints(block.points);
    const places = placesFromRanking(ranking);
    this.setScreen(boardHtml(`${block.title} sıralaması`, `${block.rounds} turun toplamı`, ranking.flat().map((id, index) => ({
      info: this.everyone.get(id), place: places[id]!, total: block.points[id] ?? 0, index,
    })), { scope: 'Bu oyun', gameId: block.gameId }));
    for (const id of this.known) {
      const place = places[id] ?? null;
      this.app.view(id, { screen: 'result', kicker: `Bu oyun · ${block.title}`, title: `${block.rounds} turun toplamı`, place, big: `+${block.points[id] ?? 0}`, small: 'puan' });
    }
  }

  private key(e: KeyboardEvent) {
    // Basılı tutulan tuş ekranları art arda geçmesin
    if (e.repeat) {
      if (e.key === ' ') e.preventDefault();
      return;
    }
    if (e.key === 'p' || e.key === 'P') {
      this.paused = !this.paused;
      if (this.paused) this.app.sfx.engine(false);
      this.app.memes.setPaused(this.paused);
      this.show?.setPaused(this.paused);
      this.slides?.pause(this.paused);
      this.credits?.pause(this.paused);
      this.photoShow?.pause(this.paused);
      if (this.paused) {
        this.pausedEl = document.createElement('div');
        this.pausedEl.className = 'paused';
        this.pausedEl.textContent = 'Duraklatıldı (P)';
        document.body.append(this.pausedEl);
      } else {
        this.pausedEl?.remove();
        this.pausedEl = null;
      }
    } else if (e.key === ' ') {
      e.preventDefault();
      if (this.paused) return;
      // Tanıtımda Boşluk oyunu başlatmaz: herkes "Hazırım" demeli (kopuk oyuncular zaten hazır sayılır; takılırsa Escape)
      this.skipStep();
    } else if (e.key === 'Escape') {
      if (this.outtakes) {
        this.outtakes = false;
        this.app.memes.skip();
        return;
      }
      if (this.photoShow) {
        this.photoShow.end();
        return;
      }
      if ((this.step === 'play' || this.step === 'intro') && confirm('Bu turu iptal edip puansız geçelim mi?')) {
        this.cancelRound();
      }
    }
  }

  /** Ekrandaki klibi, özeti ya da tabloyu geç (Boşluk ve yöneticinin telefonundaki "Geç") */
  private skipStep() {
    // Jenerikte hepsi birden geçer (klip + kayan yazı)
    this.credits?.skip();
    if (this.step === 'clip' || (this.step === 'play' && this.app.memes.playing)) this.app.memes.skip();
    else if (this.photoShow) this.photoShow.skip();
    else if (this.step === 'show') this.show?.skip();
    else if (this.step === 'wrapped') this.slides?.skip();
    else if (this.step === 'photos') this.endPhotoStep();
    else if (this.step === 'play') this.game?.skip?.();
    else if (['announce', 'result', 'blockboard', 'scoreboard'].includes(this.step)) this.timer = 0;
  }

  /** Yöneticinin telefonu: bilgisayara dokunmadan geceyi yürütür */
  onAdmin(command: AdminCommand) {
    if (command === 'lobby') {
      // Foto adımı ve tanıtımdaki "Lobiye dön": geç kalan dokunuş oyunun ortasını kesmesin
      if (this.step === 'photos' || this.step === 'intro') this.app.toLobby(false);
      return;
    }
    if (this.paused) return;
    if (command === 'cancel') {
      if (this.step === 'play') this.cancelRound();
    } else if (command === 'next') {
      if (!this.skipGuard.pass(performance.now())) return;
      if (this.step === 'intro') {
        // "Beklemeden başla": telefonunu bırakan biri geceyi tutmasın
        this.readyAll();
      } else if (this.step === 'play') this.game?.skip?.();
      else this.skipStep();
    } else if (this.step === 'final') this.app.toLobby(command === 'again');
  }

  // ------------------------------------------------------------ klipler
  /** Listeden oynatılacak durum: bu gece görülmemiş klibi olan ilki, yoksa klibi olan ilki. */
  private chooseClip<T extends { id: string }>(list: T[]): T | undefined {
    const { memes } = this.app;
    const least = Math.min(...list.map((c) => memes.plays(c.id)));
    return Number.isFinite(least) ? list.find((c) => memes.plays(c.id) === least) : undefined;
  }

  /** Listeden bir durumu (görülmemiş klibi olan önce) oynatır; hiçbirinin klibi yoksa false (aşama atlanır). */
  private playClips(list: ClipReq[], then: () => void): boolean {
    const req = this.chooseClip(list);
    if (!req) return false;
    this.step = 'clip';
    this.app.viewAll({ screen: 'watch' });
    const token = ++this.clipToken;
    void this.app.memes.playFull(req.id, { caption: req.caption, scope: req.scope, maxSeconds: req.max, kind: req.kind }).then(() => {
      if (token !== this.clipToken || this.destroyed) return;
      then();
    });
    return true;
  }

  // ------------------------------------------------------------ tur adımları
  private connectedIds(): string[] {
    return [...this.everyone.values()].filter((p) => p.connected).map((p) => p.id);
  }

  private openingPlayed = false;

  /** Parti modu mu (Game Show / Özel Seçim): foto adımı ve sunumu yalnızca bunlarda */
  private get party(): boolean {
    return this.mode !== 'single';
  }

  // ------------------------------------------------------------ 2026 foto adımı
  /** Gecenin başında herkes 2026 özeti için en fazla 10 foto yükler (parti modlarında) */
  private startPhotoStep(): void {
    if (!this.party) return this.beginRound();
    this.step = 'photos';
    this.timer = PHOTO_STEP_SECONDS;
    this.photoClock = -1;
    this.photosDone.clear();
    this.app.photoCounts.clear();
    // Yeni gece: önceki gecenin fotoları silinir, yükleme açılır (Wrapped'e kadar açık kalır)
    this.openPhotos(true);
    for (const pid of this.known) this.app.view(pid, { screen: 'photos', max: PHOTO_MAX_PER_PLAYER });
    this.renderPhotoStep();
  }

  /** Foto yükleme açık mı (Wrapped'e kadar) */
  private photosOpen = false;

  private openPhotos(reset = false) {
    if (!this.party) return;
    this.photosOpen = true;
    this.app.net.send({ type: 'photos_open', open: true, reset });
  }

  /** Sunucu yeniden açıldı: yükleme kapalı başlar */
  onServerBack() {
    if (this.photosOpen) this.openPhotos();
  }

  /** Bekleme gereken oyuncular: bağlı gerçek telefonlar (sahteler foto koymadan geçer) */
  private photoWaitIds(): string[] {
    return [...this.known].filter((id) => {
      const p = this.everyone.get(id);
      return p && p.connected && !p.fake;
    });
  }

  private photosAllDone(): boolean {
    // Ekran bir an görünsün diye en az 1,5 sn
    if (this.timer > PHOTO_STEP_SECONDS - 1.5) return false;
    return this.photoWaitIds().every((id) => this.photosDone.has(id));
  }

  private renderPhotoStep() {
    if (this.step !== 'photos') return;
    const chips = [...this.known]
      .map((id) => {
        const p = this.everyone.get(id);
        const n = this.app.photoCounts.get(id) ?? 0;
        const ok = this.photosDone.has(id) || !!p?.fake || !p?.connected;
        return `<span class="chip${ok ? ' ok' : ''}">${avatarSvg(p)}${n ? `<b>${n}</b>` : ''}</span>`;
      })
      .join('');
    const total = [...this.app.photoCounts.values()].reduce((a, b) => a + b, 0);
    const t = Math.max(0, Math.ceil(this.timer));
    this.setScreen(`
      <div class="photo-step">
        <div class="k">2026 özeti</div>
        <h1>Yılın fotoğraflarını yükleyin</h1>
        <p>Telefonunuzdan en fazla ${PHOTO_MAX_PER_PLAYER} foto seçin. Gecenin sonunda hep birlikte izleyeceğiz.</p>
        <div class="chips">${chips}</div>
        <div class="clock">${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}</div>
        <div class="hint">${total ? `Şimdiye kadar ${total} foto · ` : ''}Herkes "Bitti" deyince başlıyoruz · Foto koymak zorunlu değil · Boşluk: hemen başla</div>
      </div>`);
  }

  private endPhotoStep() {
    if (this.step !== 'photos') return;
    this.step = 'announce';
    this.timer = 0;
    this.setScreen('');
    this.beginRound();
  }

  private beginRound(): void {
    if (this.round >= this.totalRounds) return this.showFinal();
    // Gecenin açılışı: ilk turdan önce bir kez (klip yoksa atlanır)
    if (!this.openingPlayed) {
      this.openingPlayed = true;
      if (this.playClips([{ id: 'tanitim-genel', caption: 'Yılbaşı Partisi başlıyor!', max: MAX_INTRO_SECONDS }], () => this.startPhotoStep())) return;
      return this.startPhotoStep();
    }
    // Daha ilk oyun bitmeden TV yenilenirse gece baştan sürsün
    if (this.round === 0) this.save(0);
    if (this.tooFew(() => this.beginRound())) return;
    if (this.show) return this.beginShowRound();
    if (this.last3At(this.round)) {
      this.announcedLast3 = true;
      this.app.emit('son-3-tur');
      this.app.sfx.fanfare();
      this.setScreen(`<div class="banner dim"><h1>Son 3 ${this.unit}!</h1><p>Puanlar artık 2 kat</p></div>`);
      this.app.viewAll({ screen: 'watch' });
      const played = this.playClips([{ id: 'son-3-tur', caption: this.callCaption(this.party ? 'SON 3 OYUN' : 'SON 3 TUR') }], () => this.prepareGame());
      if (!played) {
        this.step = 'announce';
        this.timer = DUR.announce;
      }
      return;
    }
    // Son tura girerken (klip varsa)
    if (this.lastAt(this.round) && this.app.memes.has('son-tur')) {
      this.announcedLast = true;
      this.app.emit('son-tur');
      this.app.sfx.fanfare();
      this.setScreen(`<div class="banner dim"><h1>Son ${this.unit}!</h1><p>Her şey şimdi belli olacak</p></div>`);
      if (this.playClips([{ id: 'son-tur', caption: this.party ? 'SON OYUN' : 'SON TUR' }], () => this.prepareGame())) return;
    }
    this.prepareGame();
  }

  private afterWait: () => void = () => this.beginRound();

  /** Yeterli kişi yoksa bekleme ekranı; tamamlanınca then */
  private tooFew(then: () => void): boolean {
    if (this.connectedIds().length >= MIN_PLAYERS) return false;
    this.afterWait = then;
    this.step = 'waiting';
    this.setScreen(`<div class="banner dim"><h1>Bekliyoruz</h1><p>En az ${MIN_PLAYERS} kişi gerekli.<br>Kopan telefonlar geri gelince devam ediyoruz.</p></div>`);
    this.app.viewAll({ screen: 'wait', title: `En az ${MIN_PLAYERS} kişi gerekli`, message: 'Birileri geri bağlanınca devam ediyoruz.' });
    return true;
  }

  private holdEl: HTMLElement | null = null;

  /** Oyunda bütün telefonlar birden koptuysa (Wi-Fi gitti) oyun durur, biri dönünce sürer */
  private allGone(): boolean {
    const real = this.participants.filter((id) => !this.everyone.get(id)?.fake);
    const gone = real.length > 0 && real.every((id) => !this.everyone.get(id)?.connected);
    if (gone && !this.holdEl) {
      this.app.sfx.engine(false);
      this.holdEl = document.createElement('div');
      this.holdEl.className = 'paused';
      this.holdEl.innerHTML = '<div>Telefonlar koptu<small>Biri geri bağlanınca oyun kaldığı yerden sürer</small></div>';
      document.body.append(this.holdEl);
    } else if (!gone && this.holdEl) {
      this.holdEl.remove();
      this.holdEl = null;
    }
    return gone;
  }

  /** Son üç oyunun klibi: sonuncudan birinciye mesaj. Sonuncu ya da birinci tek kişi değilse yalnız puan duyurusu */
  private callCaption(title: string): string {
    return `${this.lastToFirst()}${title}, puanlar 2 kat!`;
  }

  /** "Can'dan Ece'ye · ": gecenin sonuncusundan birincisine */
  private lastToFirst(): string {
    const { first, last } = finalRoles(standings(this.scores, [...this.known]));
    return last && first.length === 1 ? `${withSuffix(this.name(last), 'den')} ${withSuffix(this.name(first[0]!), 'e')} · ` : '';
  }

  private last3At(round: number) {
    return !this.announcedLast3 && this.totalRounds > 3 && round === this.totalRounds - 3;
  }

  private lastAt(round: number) {
    return !this.announcedLast && this.totalRounds >= 3 && round === this.totalRounds - 1;
  }

  /** Tanıtım klibi: oyunun ilk gelişinde, ve tanıtım klipleri arasında görülmemiş kaldıkça (ör. 2 tanıtımı olan oyun ikinci gelişinde ötekini) */
  private introDue(gameId: string) {
    return !this.seenIntro.has(gameId) || this.app.memes.hasUnseen(`tanitim-${gameId}`);
  }

  /** Bu oyun bitti: sıradaki oyun başlayana kadar kaç duyuru ve tanıtım klibi çalacak */
  private clipsAhead(): number {
    const next = this.round + 1;
    if (next >= this.totalRounds) return 0;
    const { memes } = this.app;
    const id = gameById(this.peekNextGameId() ?? '')?.id;
    const intro = (g: string) => memes.has(`tanitim-${g}`) && this.introDue(g);
    return [
      this.last3At(next) && memes.has('son-3-tur'),
      this.lastAt(next) && memes.has('son-tur'),
      // Game Show'da oyun henüz seçilmedi: gelebilecek herhangi birinin tanıtımı için yer ayrılır
      this.show ? this.bag.some(intro) : !!id && intro(id),
    ].filter(Boolean).length;
  }

  private nextGameId(): string {
    const ids = this.gameIds.filter((id) => gameById(id));
    if (ids.length === 1) return ids[0]!;
    this.fillBag(ids, this.totalRounds - this.round);
    return this.bag.shift()!;
  }

  /** Sıradaki turun oyunu (torbadan almadan) */
  private peekNextGameId(): string | undefined {
    const ids = this.gameIds.filter((id) => gameById(id));
    if (ids.length === 1) return ids[0];
    this.fillBag(ids, this.totalRounds - this.round - 1);
    return this.bag[0];
  }

  /** left: torbanın dolduracağı tur sayısı */
  private fillBag(ids: string[], left: number) {
    if (this.bag.length) return;
    // Özel seçim: host'un belirlediği sırayla, karıştırmadan. Game Show: kalan turların tamamı baştan planlanır.
    this.bag = this.mode === 'custom' ? [...ids] : planNight(Math.max(1, left), ids.map((id) => gameById(id)!), this.rng, this.lastGameId);
  }

  /** Partide sıradaki her şey bir "oyun"; tek oyun denemesinde "tur" */
  private get unit() {
    return this.party ? 'oyun' : 'tur';
  }

  private turn = '';

  private prepareGame(): void {
    if (this.tooFew(() => this.prepareGame())) return;
    this.setUpGame(this.nextGameId());
  }

  /** again: tanıtım ekranı açıkken aynı oyun, yeni gelenlerle baştan kurulur (Hazırım diyenler hazır kalır) */
  private setUpGame(turn: string, again = false): void {
    const before = again ? this.participants : [];
    if (again) this.disposeGame();
    this.turn = turn;
    this.participants = [...new Set([...before, ...this.connectedIds()])];
    const players = this.participants.map((id) => this.everyone.get(id)!);
    const entry = gameById(turn);
    if (!entry) return this.skipRound('Uygun mini oyun yok');
    let game: MiniGame;
    try {
      game = makeGame(turn);
      if (!game.isAvailable({ players })) return this.skipRound(`${entry.title} şu an oynanamıyor`);
    } catch (err) {
      return this.fail(err);
    }
    this.lastGameId = entry.id;
    this.game = game;
    this.win = winPoints(turn);
    this.pendingInstant = null;
    this.cornerClips = 0;
    this.cornerLimit = Math.max(CORNER_CLIPS.game, innerRounds(turn) * CORNER_CLIPS.round);
    this.app.memes.preload(INSTANTS_OF_GAME[entry.id] ?? [], 'video');
    this.done.clear();
    this.hints.clear();
    this.refused.clear();
    this.layouts.clear();
    this.alarms.clear();
    this.between = false;
    this.missed.clear();
    this.initDone = false;
    this.hud.innerHTML = '';
    const hudEl = document.createElement('div');
    this.hud.append(hudEl);
    const ctx: GameContext = {
      players,
      seed: Math.floor(this.rng.next() * 2 ** 31),
      stage: this.app.stage,
      sfx: this.app.sfx,
      hud: hudEl,
      isConnected: (pid) => this.everyone.get(pid)?.connected === true,
      isAdmin: (pid) => this.app.players().some((p) => p.id === pid && p.admin),
      emit: (event, pid, note) => this.onGameEvent(event, pid, note),
      free: !!this.show,
      musicRate: (rate) => this.app.memes.setMusicRate(rate),
      media: {
        clips: () => this.app.memes.mediaClips(),
        play: (clip, opts) => this.app.memes.playClip(clip, opts),
        skip: () => this.app.memes.skip(),
      },
      setHint: (pid, hint, refused) => {
        if (this.game !== game || (this.done.has(pid) && !this.between)) return;
        this.hints.set(pid, hint);
        if (refused) this.refused.set(pid, (this.refused.get(pid) ?? 0) + 1);
        if (this.between) return;
        if (this.step === 'intro' || this.step === 'play') this.app.view(pid, this.controlsView(game, hint, this.step === 'intro', pid));
      },
      setControls: (pid, layout, hint) => {
        if (this.game !== game || (this.done.has(pid) && !this.between)) return;
        this.layouts.set(pid, layout);
        if (hint !== undefined) this.hints.set(pid, hint);
        if (this.between) return;
        if (this.step === 'play') this.app.view(pid, this.controlsView(game, this.hints.get(pid), false, pid));
      },
      stream: (data) => {
        if (this.game === game && (this.step === 'intro' || this.step === 'play')) this.app.net.send({ type: 'stream', data });
      },
      setAlarm: (pid, text) => {
        if (this.game !== game || (this.alarms.get(pid) ?? null) === text) return;
        if (text) this.alarms.set(pid, text);
        else this.alarms.delete(pid);
        if (this.step === 'play' && !this.done.has(pid)) this.app.view(pid, this.controlsView(game, this.hints.get(pid), false, pid));
      },
      roundOver: (title, rows) => {
        this.stopInstants();
        this.between = true;
        this.alarms.clear();
        this.layouts.clear();
        this.hints.clear();
        for (const r of rows) {
          this.app.view(r.id, { screen: 'result', kicker: `Bu oyun · ${game.title}`, title, place: r.place, big: `+${r.points}`, small: `Oyunda toplam ${r.total}` });
        }
      },
      roundStart: () => {
        this.between = false;
        this.done.clear();
        for (const pid of this.participants) this.app.view(pid, this.controlsView(game, this.hints.get(pid), false, pid));
      },
      markDone: (pid, title) => {
        this.done.add(pid);
        this.alarms.delete(pid);
        this.app.view(pid, { screen: 'spectate', title, message: 'Diğerleri bitirene kadar tepki gönder:', playing: true });
      },
    };
    // Sahne tanıtım klibi/ekranı sırasında yüklenir.
    game.init(ctx).then(
      () => {
        if (this.game === game) this.initDone = true;
      },
      (err) => {
        if (this.game === game) this.fail(err);
      },
    );
    if (again) return this.showIntro(game, true);
    const introSit = `tanitim-${game.id}`;
    if (this.introDue(game.id)) {
      this.seenIntro.add(game.id);
      this.app.emit(introSit);
      if (this.playClips([{ id: `tanitim-${game.id}`, caption: `${entry.icon} ${game.title}`, max: MAX_INTRO_SECONDS }], () => this.showIntro(game))) return;
    }
    this.showIntro(game);
  }

  private showIntro(game: MiniGame, keepReady = false) {
    if (this.game !== game) return;
    this.step = 'intro';
    this.timer = 0;
    if (!keepReady) this.introReady.clear();
    this.introLeft = Infinity;
    this.introGo = false;
    const mult = multiplierFor(this.round, this.totalRounds);
    const hold = gameById(game.id)?.hold;
    const legend = game.controlsLegend.map((c) => `<div>${markHtml(c)}</div>`).join('');
    this.setScreen(`
      <div class="intro" data-game="${game.id}">
        <div class="num">${this.party ? 'Oyun' : 'Tur'} ${this.round + 1} / ${this.totalRounds} · Birinciye ${this.win * mult} puan${mult > 1 ? ' <b>(2 kat)</b>' : ''}${this.koz ? ` · <b>Koz: ${escapeHtml(this.name(this.koz))} (${String(PICK_BONUS).replace('.', ',')} kat)</b>` : ''}</div>
        <h1>${escapeHtml(game.title)}</h1>
        <div class="rule">${escapeHtml(game.rule)}</div>
        <div class="ctrl">${legend}</div>
        ${hold ? `<div class="hold ${hold}"><i></i>${HOLD_TEXT[hold]}</div>` : ''}
        <div class="ready-box"></div>
      </div>`);
    for (const pid of this.known) {
      if (this.participants.includes(pid)) this.app.view(pid, this.controlsView(game, this.hints.get(pid), true, pid));
      else this.app.view(pid, { screen: 'spectate', ...WATCHING, intro: true });
    }
    this.renderReady();
  }

  /**
   * Tanıtımda hazır sayılır mı: "Hazırım" dedi, sahte telefon, ya da bağlantısı kopuk. Oyuna yetecek kişi bağlı
   * değilse kopuklar beklenir: Wi-Fi bir an gidince oyun kimse yokken başlamasın.
   */
  private isReady(pid: string): boolean {
    const p = this.everyone.get(pid);
    if (this.introReady.has(pid) || !p || p.fake) return true;
    return !p.connected && this.participants.filter((id) => this.everyone.get(id)?.connected).length >= MIN_PLAYERS;
  }

  private allReady(): boolean {
    return this.participants.every((pid) => this.isReady(pid));
  }

  private readyInfo(pid: string): { me: boolean; n: number; total: number; soon: boolean } {
    return { soon: this.introLeft !== Infinity, me: this.isReady(pid), n: this.participants.filter((id) => this.isReady(id)).length, total: this.participants.length };
  }

  /** Hazır sayısı değişti: TV çiplerini ve telefonlardaki sayacı güncelle */
  private refreshReady() {
    const game = this.game;
    if (this.step !== 'intro' || !game) return;
    for (const pid of this.participants) this.app.view(pid, this.controlsView(game, this.hints.get(pid), true, pid));
    this.renderReady();
  }

  private renderReady() {
    const box = this.screen.querySelector('.intro .ready-box');
    if (!box) return;
    const chips = this.participants
      .map((pid) => {
        const p = this.everyone.get(pid);
        const ok = this.isReady(pid);
        return `<span class="chip${ok ? ' ok' : ''}">${avatarSvg(p)}</span>`;
      })
      .join('');
    const status = this.introGo
      ? '<div class="go">Herkes hazır</div>'
      : '<div class="wait"></div>';
    box.innerHTML = `<div class="chips">${chips}</div>${status}`;
    this.renderWait();
  }

  private renderWait() {
    const el = this.screen.querySelector('.intro .ready-box .wait');
    if (!el) return;
    const n = this.participants.filter((id) => this.isReady(id)).length;
    el.textContent = `${n}/${this.participants.length} hazır · ${this.introLeft === Infinity ? 'Telefondan Hazırım deyin' : `${Math.max(0, Math.ceil(this.introLeft))} sn sonra başlıyor`}`;
  }

  /** Köşe dolu olduğu için çalamayan son anlık olay: birkaç saniye içinde köşe boşalırsa çalar */
  private pendingInstant: { sit: string; caption?: string; left: number } | null = null;
  /** Bu oyunda köşede çalan klip sayısı */
  private cornerClips = 0;
  private cornerLimit = CORNER_CLIPS.game;

  /** Köşe klibi: oyun başına sınır dolmadıysa dener; çaldıysa sayar */
  private playInstant(sit: string, caption?: string): boolean {
    if (this.cornerClips >= this.cornerLimit || !this.app.memes.instant(sit, caption)) return false;
    this.cornerClips++;
    return true;
  }

  private retryInstant(dt: number) {
    const p = this.pendingInstant;
    if (!p) return;
    p.left -= dt;
    if (p.left <= 0 || this.cornerClips >= this.cornerLimit) this.pendingInstant = null;
    else if (this.playInstant(p.sit, p.caption)) {
      this.pendingInstant = null;
      this.missed.delete(p.sit);
    }
  }

  /** Tur bitti: köşedeki klip ve sırada bekleyen, sonuç ekranına ve sonraki tura taşmaz */
  private stopInstants() {
    this.pendingInstant = null;
    this.app.memes.stopInstant();
  }

  private onGameEvent(event: string, pid?: string, note?: string) {
    this.app.emit(event, pid);
    const sit = INSTANT_FOR_EVENT[event];
    if (!sit || this.step !== 'play') return;
    const caption = instantCaption(sit, pid ? this.name(pid) : undefined, note);
    const played = this.playInstant(sit, caption);
    if (!played && this.cornerClips < this.cornerLimit && this.app.memes.hasKind(sit, 'video')) {
      this.pendingInstant = { sit, caption, left: PENDING_INSTANT_SECONDS };
    }
    if (!played && !MOMENT_ONLY.includes(sit)) this.missed.set(sit, { id: sit, caption, max: MAX_INTRO_SECONDS });
    // Okunması gereken foto köşeye sığmaz: oyun sonunda ortada, tam ekran
    if (this.app.memes.hasUnseen(sit, 'image')) this.missed.set(sit, { id: sit, caption, kind: 'image' });
  }

  private controlsView(game: MiniGame, hint: string | undefined, practice: boolean, pid?: string): PhoneView {
    // Tanıtımda oyunun genel düzeni (deneme), oyun sırasında oyuncuya özel düzen varsa o
    const layout = (!practice && pid && this.layouts.get(pid)) || game.layout;
    const view: PhoneView = { screen: 'controls', title: game.title, game: game.id, layout, hint, practice, alarm: pid && !practice ? this.alarms.get(pid) : undefined, refused: pid ? this.refused.get(pid) : undefined };
    if (practice && pid) {
      view.ready = this.readyInfo(pid);
      view.hold = gameById(game.id)?.hold;
      view.legend = [game.rule, ...game.controlsLegend];
    }
    return view;
  }

  private startGame() {
    const game = this.game;
    if (!game) return;
    try {
      game.start();
    } catch (err) {
      return this.fail(err);
    }
    this.step = 'play';
    this.playStarted = performance.now();
    this.setScreen('');
    // Oyunun müziği varsa (muzik-<oyun>) arkada çalar
    if (this.app.memes.startMusic(`muzik-${game.id}`)) this.app.log(`müzik: muzik-${game.id}`);
    for (const pid of this.participants) {
      if (!this.done.has(pid)) this.app.view(pid, this.controlsView(game, this.hints.get(pid), false, pid));
    }
    for (const pid of this.known) if (!this.participants.includes(pid)) this.app.view(pid, { screen: 'spectate', ...WATCHING, playing: true });
  }

  private finishGame() {
    const game = this.game!;
    this.stopInstants();
    this.app.memes.stopMusic();
    const result = game.getResult();
    const ranking = normalizeRanking(result.ranking, this.participants);
    const mult = multiplierFor(this.round, this.totalRounds);
    this.prevTotals = { ...this.scores.totals };
    const pts = applyRound(this.scores, ranking, this.win, mult, this.koz ? { [this.koz]: PICK_BONUS } : {});
    this.lastPoints = pts;
    this.maxPossible += this.win * mult;
    const places = placesFromRanking(ranking);
    this.history.push({ round: this.round, koz: this.koz ?? undefined, gameId: game.id, title: game.title, icon: gameById(game.id)?.icon ?? '🎮', ranking, places, performance: result.performance, points: pts });
    this.hud.innerHTML = ''; // oyun göstergeleri sonuç ekranını kalabalıklaştırmasın

    // Oyun bloğu: aynı oyunun art arda turları toplanır
    if (!this.block || this.block.gameId !== game.id) {
      this.block = { gameId: game.id, title: game.title, icon: gameById(game.id)?.icon ?? '🎮', rounds: 0, points: {}, perf: {}, totalsBefore: { ...this.prevTotals } };
    }
    const block = this.block;
    block.rounds++;
    block.margin = result.marginSeconds;
    for (const id of this.participants) {
      block.points[id] = (block.points[id] ?? 0) + (pts[id] ?? 0);
      if (result.scores) (block.scores ??= {})[id] = (block.scores[id] ?? 0) + (result.scores[id] ?? 0);
      (block.perf[id] ??= []).push(result.performance[id] ?? 0);
    }
    // Game Show'da sıradaki oyunu biri seçer, hiç aynısı art arda gelmez: her oyun kendi başına biter
    this.blockEnds = !!this.show || this.round + 1 >= this.totalRounds || gameById(this.peekNextGameId() ?? '')?.id !== game.id;
    this.app.log(`süre ${((performance.now() - this.playStarted) / 1000).toFixed(1)} sn · sonuç: ${ranking.map((g) => g.map((id) => this.name(id)).join('=')).join(' > ')}${result.marginSeconds !== undefined ? ` · fark ${result.marginSeconds}s` : ''}`);

    // Meme durumu (4.1): yalnız oyun bloğu bitince, bloğun toplam puanına göre
    this.pendingPicks = [];
    if (this.blockEnds) {
      const blockRanking = rankByPoints(block.points);
      const avgPerf: Record<string, number> = {};
      for (const [id, list] of Object.entries(block.perf)) avgPerf[id] = Math.round(list.reduce((a, b) => a + b, 0) / list.length);
      const picked = pickSituations(
        {
          round: this.round + 1,
          ranking: blockRanking,
          performance: avgPerf,
          marginSeconds: block.rounds === 1 ? block.margin : undefined,
          totalsBefore: block.totalsBefore,
          totalsAfter: { ...this.scores.totals },
          players: [...this.known],
          maxPossible: this.maxPossible,
          gameScores: block.scores,
        },
        this.memory,
      );
      this.memory = picked.memory;
      this.pendingPicks = picked.picks;
      this.app.log(`${block.title} bitti (${block.rounds} tur) · uyan durumlar: ${picked.picks.map((p) => p.id).join(', ')}`);
      this.app.memes.preload([...picked.picks.map((p) => p.id), ...picked.picks.flatMap((p) => CLIP_POOL[p.id] ?? []), ...this.missed.keys()]);
    }

    this.save(this.round + 1);
    this.step = 'result';
    this.timer = this.show ? SHOW_DUR.result : DUR.result;
    this.app.sfx.fanfare();
    this.setScreen(boardHtml(block.title, `${block.rounds > 1 || !this.blockEnds ? `${block.rounds}. tur sonucu` : 'Sonuç'}${mult > 1 ? ' · 2 kat puan' : ''}`, ranking.flat().map((id, index) => ({
      info: this.everyone.get(id), place: places[id]!, total: `+${pts[id] ?? 0}`, index, note: result.notes?.[id],
    })), { scope: 'Bu oyun', gameId: block.gameId }));
    for (const id of this.known) {
      const kicker = `Bu oyun · ${block.title}`;
      if (this.participants.includes(id)) {
        const place = places[id]!;
        const title = place === 1 ? (block.rounds === 1 && this.blockEnds ? 'Kazandın!' : 'Turu kazandın!') : place === this.participants.length ? 'Bu sefer olmadı' : 'İyi iş!';
        this.app.view(id, { screen: 'result', kicker, title, place, big: `+${pts[id] ?? 0}`, small: 'puan' });
      } else {
        this.app.view(id, { screen: 'result', kicker, title: 'Bu turda yoktun', place: null, big: '', small: '' });
      }
    }
  }

  /**
   * Oyun sonu klipleri (kullanıcı isteği, Aralık 23): oyunda olanlar → sonuncu → birinci. Sıradaki oyunun
   * tanıtımıyla birlikte en fazla MAX_CLIPS_BETWEEN video.
   * Her klibin bir hakkı var: önce görülmemişler. Yerin bütün klipleri birer kez oynadıysa aralarından rastgele biri
   * tekrar çalar. Oyun içi olaylar burada tekrar etmez (köşede zaten yeniden çalabiliyorlar).
   */
  private playResultMemes() {
    const slot = (s: ClipSlot) => this.pendingPicks.filter((p) => clipSlot(p.id) === s).flatMap((p) => this.reqsFor(p));
    // Oyun sırasında olup köşeye sığmayan (foto) ya da sıra gelmeyen olaylar, sonra gecenin gidişatı
    const events: ResultReq[] = [...[...this.missed.values()].map((r) => ({ ...r, scope: this.gameScope() })), ...slot('event')]
      // Yarışma programında son oyunun ardından genel sıralama söylenmez: şampiyon finalde belli olur
      .filter((r) => !(this.show && this.round + 1 >= this.totalRounds && r.scope === GENEL));
    this.missed.clear();
    const lasts = slot('last');
    const unseen = (c: ResultReq) => this.app.memes.hasUnseen(c.id, c.kind);
    const plays = (c: ResultReq) => this.app.memes.plays(c.id, c.kind);
    const usable = (c: ResultReq) => (c.pick ? Number.isFinite(plays(c)) : unseen(c));
    const choose = (pool: ResultReq[]): ResultReq | undefined => {
      const fresh = pool.find(unseen);
      if (fresh) return fresh;
      const list = pool.filter(usable);
      const least = Math.min(...list.map(plays));
      const ready = list.filter((c) => plays(c) === least);
      return ready[Math.floor(this.rng.next() * ready.length)];
    };
    // Tek yer varsa görülmemiş klibi olan önce, ikisi de eşitse sırayla
    const newEvent = events.some(unseen);
    const newLast = lasts.some(unseen);
    const plan = clipPlan(this.clipsAhead(), events.some(usable), lasts.some(usable), newEvent !== newLast ? newLast : this.round % 2 === 0);
    const queue = [...Array.from({ length: plan.events }, () => events), ...(plan.last ? [lasts] : [])];
    const next = (): void => {
      const list = queue.shift();
      const last = !list;
      const pool = list ?? slot('winner');
      const req = choose(pool);
      const then = last ? () => this.afterMeme() : next;
      if (!req) return then();
      // Aynı durum iki kez üst üste anılmasın
      const at = events.indexOf(req);
      if (at >= 0) events.splice(at, 1);
      if (req.pick) this.memory = markPlayed(this.memory, req.pick.id, req.pick.subject);
      this.app.log(`meme: ${req.id}${req.pick && req.pick.id !== req.id ? ` (${req.pick.id})` : ''}`);
      if (!this.playClips([req], then)) then();
    };
    next();
  }

  /** Durumun klip istekleri: önce kendi klipleri, sonra ona da uyan havuz (CLIP_POOL) */
  private reqsFor(p: SituationPick): ResultReq[] {
    const caption = (p.id === 'puan-ucurumu' ? this.lastToFirst() : '') + captionFor(p.id, p.tied ? this.names(p.tied) : p.subject ? this.name(p.subject) : '', p.subject2 ? this.name(p.subject2) : '');
    const scope = isNightWide(p.id) ? GENEL : this.gameScope();
    return [{ id: p.id, caption, scope, pick: p }, ...(CLIP_POOL[p.id] ?? []).map((id): ResultReq => ({ id, caption, scope, pick: p, kind: 'video' }))];
  }

  /** Klibin üstündeki etiket: az önce biten oyun */
  private gameScope(): ClipScope | undefined {
    return this.block ? { text: `Bu oyun · ${this.block.title}`, gameId: this.block.gameId } : undefined;
  }

  private showScoreboard() {
    this.step = 'scoreboard';
    this.timer = this.show ? SHOW_DUR.scoreboard : DUR.scoreboard;
    const ids = [...this.known];
    const prev = scoreboard({ totals: this.prevTotals, places: {} }, ids);
    const next = scoreboard(this.scores, ids);
    const prevIndex = new Map(prev.map((r, i) => [r.id, i]));
    const prevPlace = new Map(prev.map((r) => [r.id, r.place]));
    const rows = next.map((r): BoardRow => ({
      info: this.everyone.get(r.id), place: r.place, gain: this.lastPoints[r.id] ? `+${this.lastPoints[r.id]}` : '', total: this.prevTotals[r.id] ?? 0,
      index: prevIndex.get(r.id) ?? 0, arrow: this.round > 0 ? moveArrow(prevPlace.get(r.id) ?? r.place, r.place) : '',
    }));
    const left = this.totalRounds - this.round - 1;
    this.setScreen(boardHtml('Gecenin puan durumu', `Bütün ${this.party ? 'oyunların' : 'turların'} toplamı · ${left > 0 ? `${left} ${this.unit} kaldı` : 'Final geliyor!'}`, rows, { scope: 'Genel' }));
    const board = this.screen.firstElementChild!;
    setTimeout(() => {
      settleBoard(board, next.map((r) => [this.prevTotals[r.id] ?? 0, this.scores.totals[r.id] ?? 0]));
      this.app.sfx.tick();
    }, 900);
    for (const id of this.known) {
      const row = next.find((r) => r.id === id);
      this.app.view(id, { screen: 'result', kicker: 'Genel sıralama', title: 'Gecenin puan durumu', place: row?.place ?? null, big: String(this.scores.totals[id] ?? 0), small: 'toplam puan' });
    }
  }

  /**
   * Gece sonu sırası (kullanıcı isteği, Aralık 20; önceden final klipleri arka arkaya, Wrapped'den önce geliyordu):
   * son turun klibi → Wrapped → "İşte sıralamalar" → final klipleri (sondan başa, şampiyon en son) → ilk 5 →
   * jenerik klipleri → kesilen sahneler → mutlu son + kayan yazı → kürsü.
   */
  private showFinal() {
    this.disposeGame();
    this.ended = true;
    if (this.party) {
      this.photosOpen = false;
      // Foto yükleme kapanır; sunum gelene kadar (Wrapped boyunca) fotolar önden indirilir
      this.app.net.send({ type: 'photos_open', open: false });
      this.photosPreload = fetch(tvUrl('/api/photos'), { cache: 'no-store' })
        .then((r) => r.json() as Promise<{ photos: PhotoInfo[] }>)
        .then((d) => preloadPhotos(d.photos ?? [], (pid) => this.name(pid)))
        .catch(() => []);
    }
    this.showWrapped();
  }

  /** 2026 foto sunumu (foto varsa), sonra jenerik */
  private playPhotos() {
    const preload = this.photosPreload;
    this.photosPreload = null;
    if (!this.party || !preload) return this.playCredits();
    this.step = 'wrapped';
    void preload.then((list) => {
      if (this.destroyed) return;
      if (!list.length) return this.playCredits();
      this.app.log(`foto sunumu: ${list.length} foto`);
      this.app.viewAll({ screen: 'watch' });
      this.setScreen('');
      const memes = this.app.memes;
      this.photoShow = playPhotoShow(
        document.getElementById('overlay')!,
        list,
        {
          start: () => memes.playMusicOnce(PHOTO_SHOW_MUSIC),
          fade: (ms) => memes.fadeOutMusic(ms),
          pause: (p) => memes.pauseMusic(p),
          stop: () => memes.stopMusic(),
        },
        () => {
          this.photoShow = null;
          if (!this.destroyed) this.playCredits();
        },
      );
    });
  }

  /** Final klipleri: sonuncu, sondan ikinci, hep ikinci, şampiyon (klibi olanlar) */
  private finalClips(): ClipReq[] {
    const who = finalRoles(standings(this.scores, [...this.known]));
    // Genel ikinci (Aralık 20, kullanıcı: "2. için hiçbir klip oynamadı"; önceden yalnız en çok tur ikincisi
    // olan şampiyondan farklıysa çalıyordu). Klipleri final-cok-ikinci havuzundan.
    const clips: ClipReq[] = [];
    if (who.last) clips.push({ id: 'final-sonuncu', caption: `Gecenin sonuncusu: ${this.name(who.last)}`, scope: GENEL });
    if (who.secondLast) clips.push({ id: 'final-sondan-ikinci', caption: `Gecenin sondan ikincisi: ${this.name(who.secondLast)}`, scope: GENEL });
    if (who.second.length) clips.push({ id: 'final-cok-ikinci', caption: `Gecenin ikincisi: ${this.names(who.second)}`, scope: GENEL });
    if (who.first.length) clips.push({ id: 'final-birinci', caption: `${who.first.length > 1 ? 'ŞAMPİYONLAR' : 'ŞAMPİYON'}: ${this.names(who.first)}`, scope: GENEL });
    return clips.filter((c) => this.app.memes.has(c.id));
  }

  /** Gecenin Özeti: TV'de Wrapped slaytları, her telefonda kişisel özet. Sonunda sıralama klipleri. */
  private showWrapped() {
    this.step = 'wrapped';
    const table = standings(this.scores, [...this.known]);
    const players = [...this.known].map((id) => ({ id, name: this.name(id), color: PLAYER_COLORS[this.everyone.get(id)?.colorIndex ?? 0]?.hex ?? '#fff' }));
    const summary = nightSummary(this.history, players, table);
    // Son slayt "Gecenin ilk 5'i": sıralama klipleri ondan önce girer
    const top = summary.slides.pop();
    const clips = this.finalClips();
    if (clips.length) summary.slides.push({ kicker: 'Ve geldik sona…', big: 'İşte sıralamalar', sub: 'Sondan başlıyoruz', theme: 1 });
    this.personal = summary.personal;
    // Yarışma programında telefon da sırayı finalden önce söylemesin
    if (this.show) this.app.viewAll({ screen: 'watch' });
    else this.sendPersonal();
    this.app.sfx.fanfare();
    this.slides = playSlides(this.screen, summary.slides, () => {
      this.slides = null;
      if (!this.destroyed) this.playRanking(clips, top);
    }, this.slideOptions());
  }

  /** Özetin karakterleri, sesleri ve müziği */
  private slideOptions(): Parameters<typeof playSlides>[3] {
    const { sfx } = this.app;
    let music: HTMLAudioElement | null = null;
    if (musicEnabled()) {
      music = new Audio('/sounds/muzik-ozet.mp3');
      music.loop = true;
      music.volume = 0.4;
      void music.play().catch(() => undefined);
    }
    return {
      music,
      avatar: (id) => avatarSvg(this.everyone.get(id)),
      sound: (name) => {
        if (name === 'gecis') sfx.whoosh();
        else sfx.sample(name, { vol: 0.9 });
      },
    };
  }

  private sendPersonal() {
    for (const r of standings(this.scores, [...this.known])) {
      this.app.view(r.id, { screen: 'final', title: 'Gecenin özetin', place: r.place, total: r.total, lines: this.personal[r.id] });
    }
  }

  /** Sıralama klipleri sırayla, sonra ilk 5 slaytı, sonra foto sunumu ve jenerik */
  private playRanking(clips: ClipReq[], top: Slide | undefined) {
    const next = (i: number) => {
      if (this.destroyed) return;
      if (i < clips.length) {
        if (!this.playClips([clips[i]!], () => next(i + 1))) next(i + 1);
        return;
      }
      if (!top) return this.playPhotos();
      this.step = 'wrapped';
      this.sendPersonal();
      this.slides = playSlides(this.screen, [top], () => {
        this.slides = null;
        if (!this.destroyed) this.playPhotos();
      }, this.slideOptions());
    };
    next(0);
  }

  /** Jenerik klipleri: 2027’ye doğru (foto sunumunun hemen ardından), yapımcılar ve oyuncular (klipleri varsa), sonra kesilen sahneler */
  private playCredits() {
    const players = [...this.known].map((id) => this.name(id));
    const list: ClipReq[] = [
      { id: 'jenerik-temenni', caption: '2027’ye doğru: plan yok, inanç tam' },
      { id: 'jenerik-yapimcilar', caption: 'Oyunu yaparken: Claude ve ben' },
      { id: 'jenerik-oyuncular', caption: `Oyunu oynayanlar: ${players.join(' · ')}` },
    ].filter((c) => this.app.memes.has(c.id));
    const next = (i: number) => {
      if (this.destroyed) return;
      if (i >= list.length) return this.playOuttakes(players);
      this.playClips([list[i]!], () => next(i + 1));
    };
    next(0);
  }

  /**
   * Kesilen sahneler: uzun gecelerde, gece boyunca hiç görülmemiş klipler kısa kısa (mutlu sondan önce).
   * Boşluk: sıradaki · Escape: hepsini geç.
   */
  private playOuttakes(players: string[]) {
    const list = this.totalRounds < OUTTAKES.minRounds ? [] : this.rng.shuffle(
      this.app.memes.unseen().filter((c) => !c.situation.startsWith('jenerik-') && !c.situation.startsWith('final-') && !(c.kind === 'image' && (c.seconds ?? 0) > OUTTAKES.longImage)),
    ).slice(0, OUTTAKES.maxClips);
    if (!list.length) return this.playFinale(players);
    this.app.log(`kesilen sahneler: ${list.length} klip`);
    this.outtakes = true;
    this.step = 'clip';
    this.app.viewAll({ screen: 'watch' });
    this.setScreen('<div class="banner dim"><h1>Kesilen Sahneler</h1><p>Bu gece göremediklerimiz, kısa kısa</p></div>');
    const token = ++this.clipToken;
    const next = (i: number) => {
      if (token !== this.clipToken || this.destroyed) return;
      if (i >= list.length || !this.outtakes) {
        this.outtakes = false;
        this.setScreen('');
        return this.playFinale(players);
      }
      const c = list[i]!;
      void this.app.memes.playClip(c, { caption: `${c.title}`, maxSeconds: OUTTAKES.maxSeconds, imageSeconds: OUTTAKES.imageSeconds }).then(() => next(i + 1));
    };
    window.setTimeout(() => next(0), 2500);
  }

  private personal: Record<string, string[]> = {};
  private credits: Credits | null = null;
  private creditList = DEFAULT_CREDITS;

  /** Film jeneriği: "mutlu son" klibi oynarken önünde kayan yazı; ikisi de bitince kürsü */
  private playFinale(players: string[]) {
    this.step = 'clip';
    this.app.viewAll({ screen: 'watch' });
    const roll = creditsRoll(CREDITS_SECONDS, { list: this.creditList, players, sources: this.app.memes.sources(), frames: this.history.some((h) => h.gameId === 'film-frame') });
    this.credits = roll;
    let clipDone = !this.playClips([{ id: 'jenerik-kapanis' }], () => {
      clipDone = true;
      roll.solo(); // yazı hâlâ kayıyorsa karanlık zeminde sürsün
      maybeEnd();
    });
    if (clipDone) roll.solo();
    let rollDone = false;
    const maybeEnd = () => {
      if (!clipDone || !rollDone || this.destroyed || this.credits !== roll) return;
      this.credits = null;
      roll.stop();
      this.showPodium();
    };
    void roll.done.then(() => {
      rollDone = true;
      maybeEnd();
    });
  }

  private showPodium() {
    this.step = 'final';
    if (this.totalRounds > 1) this.app.saveNight(null); // gece bitti: devam edilecek bir şey yok
    const ids = [...this.known];
    const table = standings(this.scores, ids);
    const champs = table.filter((r) => r.place === 1).map((r) => this.name(r.id));
    this.app.emit('final');
    this.app.sfx.fanfare();
    this.finalScene = new FinalScene(this.app, table.map((r) => ({ info: this.everyone.get(r.id)!, place: r.place, total: r.total })));
    this.setScreen(`
      <div class="final">
        <div class="sampiyon">Gecenin şampiyonu</div>
        <h1>${escapeHtml(champs.join(' & '))}</h1>
        <div class="mini">${table.map((r) => `<div><b>${r.place}.</b>${avatarSvg(this.everyone.get(r.id))}<span>${escapeHtml(this.name(r.id))}</span><b>${r.total}</b></div>`).join('')}</div>
        <div class="final-btns"><button class="again">Tekrar oyna</button><button class="menu">Ana menü</button></div>
      </div>`);
    this.screen.querySelector<HTMLButtonElement>('.again')!.onclick = () => this.app.toLobby(true);
    this.screen.querySelector<HTMLButtonElement>('.menu')!.onclick = () => this.app.toLobby(false);
    for (const r of table) {
      const title = r.place === 1 ? 'ŞAMPİYON!' : r.place === table.length ? 'Sonuncu ama gönüllerin birincisi' : 'Oyun bitti!';
      this.app.view(r.id, { screen: 'final', title, place: r.place, total: r.total, lines: this.personal[r.id], over: true });
    }
  }

  // ------------------------------------------------------------ hata yönetimi
  /** Mini oyun hata fırlatırsa tur puansız geçer, gece devam eder. */
  private fail(err: unknown) {
    console.error('Mini oyun hatası:', err);
    this.app.log(`HATA: ${err instanceof Error ? err.message : String(err)}`);
    this.skipRound('Mini oyun bozuldu, tur puansız geçiliyor');
  }

  /** Süren oyunu iptal et (Escape ve yöneticinin telefonu). Tek oyunluk denemede özetlenecek bir şey yok: lobiye */
  private cancelRound() {
    if (this.totalRounds > 1) return this.skipRound(`${this.party ? 'Oyun' : 'Tur'} iptal edildi, puansız geçiyoruz`);
    this.app.toast('Oyun iptal edildi');
    this.app.toLobby(true);
  }

  private skipRound(message: string) {
    this.clipToken++;
    this.app.memes.skip();
    this.disposeGame();
    this.app.toast(message);
    this.lastPoints = {};
    this.prevTotals = { ...this.scores.totals };
    // Bölümün son oyunu iptal edildiyse de bölüm sonu gelir
    if (this.show && !this.sectionLeft()) return this.endSection();
    this.showScoreboard();
    this.timer = DUR.failed;
  }

  private disposeGame() {
    const g = this.game;
    this.game = null;
    if (g) {
      try {
        g.dispose();
      } catch (err) {
        console.error('dispose hatası', err);
      }
    }
    this.hud.innerHTML = '';
    this.holdEl?.remove();
    this.holdEl = null;
    this.app.sfx.engine(false);
    this.stopInstants();
    this.app.memes.stopMusic();
  }

  private setScreen(html: string) {
    this.screen.innerHTML = html;
  }

  private name(id: string) {
    return this.everyone.get(id)?.name ?? '?';
  }

  /** "Ayşe", "Ayşe ve Can", "Ayşe, Can ve Ece"; beşten kalabalıksa "6 kişi" */
  private names(ids: string[]) {
    const n = ids.map((id) => this.name(id));
    return n.length > 5 ? `${n.length} kişi` : n.length > 1 ? `${n.slice(0, -1).join(', ')} ve ${n.at(-1)}` : n[0] ?? '?';
  }
}

function captionFor(id: string, name: string, name2 = ''): string {
  switch (id) {
    case 'ust-uste-sonuncu': return `${name} 3 oyundur sonuncu`;
    case 'lider-devrildi': return `Yeni lider: ${name}!`;
    case 'siralamada-dusus': return `${name} sıralamada çakıldı`;
    case 'uyanis': return `Günaydın ${name}! Geçen oyunun sonuncusu bunu kazandı`;
    case 'orta-sirada': return `${name} kaç oyundur ortalarda mahsur`;
    case 'ezici-galibiyet': return `${name} ezip geçti`;
    case 'son-anda': return `Kıl payı! ${name}`;
    case 'basabas-zirve': return `Zirvede başa baş: ${name} ve ${name2}`;
    case 'acik-ara-sonuncu': return `${name} açık ara sonuncu`;
    case 'puan-ucurumu': return `${name} uçtu gidiyor`;
    case 'dort-puan': return `${name} oyunda tam 4 puan topladı`;
    case 'sonuncu': return `Sonuncu: ${name}`;
    case 'son-ikili': return `Sonda el ele: ${name} ve ${name2}`;
    default: return `${name} kazandı`;
  }
}

/** Satır yüksekliği oyuncu sayısına ve ekran yüksekliğine göre küçülür. */
