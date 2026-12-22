import { avatarSvg } from '../shared/avatar';
import { MIN_PLAYERS, PLAYER_COLORS } from '../shared/constants';
import { MAX_INTRO_SECONDS, PHOTO_SHOW_MUSIC, RESULT_SITUATIONS } from '../shared/memes';
import { PHOTO_MAX_PER_PLAYER, PHOTO_STEP_SECONDS, type PhotoInfo } from '../shared/photos';
import { playPhotoShow, preloadPhotos, type ShowHandle, type ShowPhoto } from './photo-show';
import type { ControlLayout, PhoneView, PlayerInfo, PlayerInput } from '../shared/protocol';
import type { NightSave } from '../shared/night';
import type { HostApp } from './app';
import { creditsRoll, type Credits } from './credits';
import { FinalScene } from './final';
import { gameById } from './minigames/registry';
import type { GameContext, MiniGame } from './minigames/types';
import { makeRng } from '../shared/rng';
import {
  applyRound, emptyScores, multiplierFor, normalizeRanking, placesFromRanking, rankByPoints, scoreboard, standings,
} from './scoring';
import { freshMemory, markPlayed, pickSituations, type SituationPick } from './situations';
import { nightSummary, playSlides, type RoundRecord, type Slide } from './wrapped';
import { instantCaption } from './captions';

type Step = 'waiting' | 'announce' | 'clip' | 'photos' | 'intro' | 'play' | 'result' | 'blockboard' | 'scoreboard' | 'wrapped' | 'final';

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
  perf: Record<string, number[]>;
  totalsBefore: Record<string, number>;
  margin?: number;
}
/** single: tek oyun (test) · mixed: Karışık Gece · custom: Özel Seçim. Foto adımı ve sunumu yalnızca parti modlarında. */
export type NightMode = 'single' | 'mixed' | 'custom';

const DUR = { announce: 4, result: 5, scoreboard: 6, failed: 4 };
/** Herkes hazır olduktan sonra "Herkes hazır! 🚀" yazısının kalma süresi */
const INTRO_GO = 1;

/** Mini oyun olayı → anlık meme durumu */
const INSTANT_FOR_EVENT: Record<string, string> = {
  shortcut_found: 'kestirme',
  purna: 'purna',
  'birini-dusurme': 'birini-dusurme',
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
/** Köşe doluyken gelen anlık olay en fazla bu kadar bekler */
const PENDING_INSTANT_SECONDS = 8;
/** Bir oyunda köşede en fazla bu kadar klip (kullanıcı, Aralık 20: çoğalınca büyüsü kaçıyordu) */
const MAX_CORNER_CLIPS_PER_GAME = 2;
/** Kayan jenerik süresi: mutlu son klibiyle (en fazla 35 sn) aşağı yukarı aynı */
const CREDITS_SECONDS = 34;

interface ClipReq { id: string; caption?: string; max?: number }

/** Akış yöneticisi: Tanıtım → Mini oyun → Sonuç → Meme → Puan tablosu, N tur, sonra Final. */
export class Flow {
  private step: Step = 'waiting';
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
  private layouts = new Map<string, ControlLayout>();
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
  private pendingPicks: SituationPick[] = [];
  /** Oyun sırasında olan ve görseli (foto) bulunan anlık olay: tur sonunda tam ekran gösterilir */
  private eventImage: { situation: string; caption: string } | null = null;
  private history: RoundRecord[] = [];
  private slides: { skip(): void; stop(): void } | null = null;
  private everyone = new Map<string, PlayerInfo>();
  private known = new Set<string>();
  private screen: HTMLElement;
  private hud: HTMLElement;
  private pausedEl: HTMLElement | null = null;
  private stopTicker: () => void;
  private finalScene: FinalScene | null = null;
  private clipToken = 0;
  private destroyed = false;
  private rng = makeRng(Date.now() & 0xffffffff);
  private onKey = (e: KeyboardEvent) => this.key(e);
  /** Test paneli: bir sonraki karede mini oyun hata fırlatmış gibi davran. */
  crashNext = false;

  private sequential: boolean;

  constructor(private app: HostApp, private totalRounds: number, private gameIds: string[], private mode: NightMode = 'single', saved?: NightSave) {
    this.sequential = mode === 'custom';
    this.screen = document.createElement('div');
    document.getElementById('overlay')!.append(this.screen);
    this.hud = document.getElementById('hud')!;
    if (saved) this.restore(saved);
    for (const p of app.players()) {
      this.everyone.set(p.id, p);
      this.known.add(p.id);
    }
    this.stopTicker = app.stage.addTicker((dt) => this.tick(dt));
    window.addEventListener('keydown', this.onKey);
    app.net.send({ type: 'phase', phase: 'game' });
    app.memes.newNight();
    if (saved && this.party) app.net.send({ type: 'photos_open', open: true });
    void app.memes.refresh().then(() => app.memes.preload([...RESULT_SITUATIONS, ...gameIds.map((g) => `tanitim-${g}`)]));
    this.beginRound();
  }

  destroy() {
    this.destroyed = true;
    this.slides?.stop();
    this.credits?.stop();
    this.photoShow?.stop();
    this.photoShow = null;
    this.app.memes.stopMusic();
    this.clipToken++;
    this.app.memes.skip();
    this.disposeGame();
    this.finalScene?.dispose();
    this.finalScene = null;
    this.stopTicker();
    window.removeEventListener('keydown', this.onKey);
    this.screen.remove();
    this.pausedEl?.remove();
  }

  // ------------------------------------------------------------ dış olaylar
  onPlayers(players: PlayerInfo[]) {
    for (const p of players) {
      this.everyone.set(p.id, p);
      if (!this.known.has(p.id)) {
        // Sonradan gelen: bir sonraki turda 0 puanla katılır.
        this.known.add(p.id);
        if (this.step === 'photos') this.app.view(p.id, { screen: 'photos', max: PHOTO_MAX_PER_PLAYER });
        else this.app.view(p.id, { screen: 'spectate', title: 'Hoş geldin!', message: 'Bir sonraki turda katılacaksın. O zamana kadar tepki gönder:' });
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
    this.app.view(pid, { screen: 'wait', title: 'Teşekkürler! 📸', message: 'Diğerleri bekleniyor… Gecenin özetine kadar foto eklemeye devam edebilirsin.' });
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

  onInput(id: string, input: PlayerInput) {
    if (this.step !== 'play' || !this.game || this.paused) return;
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
      if (this.connectedIds().length >= MIN_PLAYERS) this.beginRound();
      return;
    }
    if (this.step === 'play' && this.game) {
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
        if (!this.allReady()) return;
        this.introGo = true;
        this.timer = INTRO_GO;
        this.renderReady();
      }
    }
    this.timer -= dt;
    if (this.timer <= 0) this.advance();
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
        if (this.blockEnds) this.playResultMeme();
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
    if (this.block && this.block.rounds > 1) this.showBlockBoard();
    else this.showScoreboard();
  }

  /** O oyunun (bloğun) toplam puan sıralaması */
  private showBlockBoard() {
    const block = this.block!;
    this.step = 'blockboard';
    this.timer = DUR.scoreboard;
    const ranking = rankByPoints(block.points);
    const places = placesFromRanking(ranking);
    const max = Math.max(1, ...Object.values(block.points));
    let i = 0;
    const rows = ranking.flatMap((g) => g.map((id) => {
      const pts = block.points[id] ?? 0;
      return this.rowHtml(id, places[id]!, '', String(pts), i++, places[id] === 1, Math.max(2, Math.round((pts / max) * 100)));
    }));
    this.setScreen(`
      <div class="board"><h2>${block.icon} ${escapeHtml(block.title)} sıralaması<small>${block.rounds} turun toplamı</small></h2>
      <div class="rows" style="${rowsStyle(rows.length)}">${rows.join('')}</div></div>`);
    for (const id of this.known) {
      const place = places[id] ?? null;
      this.app.view(id, { screen: 'result', title: `${block.title} sıralaması`, place, points: block.points[id] ?? 0, total: this.scores.totals[id] ?? 0 });
    }
  }

  private key(e: KeyboardEvent) {
    if (e.key === 'p' || e.key === 'P') {
      this.paused = !this.paused;
      this.app.memes.setPaused(this.paused);
      this.credits?.pause(this.paused);
      this.photoShow?.pause(this.paused);
      if (this.paused) {
        this.pausedEl = document.createElement('div');
        this.pausedEl.className = 'paused';
        this.pausedEl.textContent = '⏸ Duraklatıldı (P)';
        document.body.append(this.pausedEl);
      } else {
        this.pausedEl?.remove();
        this.pausedEl = null;
      }
    } else if (e.key === ' ') {
      e.preventDefault();
      // Jenerikte Boşluk hepsini geçer (klip + kayan yazı)
      this.credits?.skip();
      if (this.step === 'clip' || (this.step === 'play' && this.app.memes.playing)) this.app.memes.skip();
      else if (this.photoShow) this.photoShow.skip();
      else if (this.step === 'wrapped') this.slides?.skip();
      else if (this.step === 'photos') this.endPhotoStep();
      else if (['announce', 'result', 'blockboard', 'scoreboard'].includes(this.step)) this.timer = 0;
      // Tanıtımda Boşluk oyunu başlatmaz: herkes "Hazırım" demeli (kopuk oyuncular zaten hazır sayılır; takılırsa Escape)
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
        this.skipRound('Tur iptal edildi, puansız geçiyoruz');
      }
    }
  }

  // ------------------------------------------------------------ klipler
  /** Listeden oynatılacak durum: bu gece görülmemiş klibi olan ilki, yoksa klibi olan ilki. */
  private chooseClip<T extends { id: string }>(list: T[]): T | undefined {
    return list.find((c) => this.app.memes.hasUnseen(c.id)) ?? list.find((c) => this.app.memes.has(c.id));
  }

  /** Listeden bir durumu (görülmemiş klibi olan önce) oynatır; hiçbirinin klibi yoksa false (aşama atlanır). */
  private playClips(list: ClipReq[], then: () => void): boolean {
    const req = this.chooseClip(list);
    if (!req) return false;
    this.step = 'clip';
    this.app.viewAll({ screen: 'watch' });
    const token = ++this.clipToken;
    void this.app.memes.playFull(req.id, { caption: req.caption, maxSeconds: req.max }).then(() => {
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

  /** Parti modu mu (Karışık Gece / Özel Seçim): foto adımı ve sunumu yalnızca bunlarda */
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
    this.app.net.send({ type: 'photos_open', open: true, reset: true });
    for (const pid of this.known) this.app.view(pid, { screen: 'photos', max: PHOTO_MAX_PER_PLAYER });
    this.renderPhotoStep();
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
        return `<span class="chip${ok ? ' ok' : ''}">${avatarSvg(p)} ${escapeHtml(p?.name ?? '?')}${n ? ` · <b>${n} 📸</b>` : ''}</span>`;
      })
      .join('');
    const total = [...this.app.photoCounts.values()].reduce((a, b) => a + b, 0);
    const t = Math.max(0, Math.ceil(this.timer));
    this.setScreen(`
      <div class="photo-step">
        <div class="k">2026 özeti</div>
        <h1><span class="emo">📸</span> Yılın fotoğraflarını yükleyin</h1>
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
      if (this.playClips([{ id: 'tanitim-genel', caption: '🎄 Yılbaşı Partisi başlıyor!', max: MAX_INTRO_SECONDS }], () => this.startPhotoStep())) return;
      return this.startPhotoStep();
    }
    if (this.connectedIds().length < MIN_PLAYERS) {
      this.step = 'waiting';
      this.setScreen(`<div class="banner dim"><h1>⏳</h1><p>En az ${MIN_PLAYERS} kişi gerekli.<br>Kopan telefonlar geri gelince devam ediyoruz.</p></div>`);
      this.app.viewAll({ screen: 'wait', title: `En az ${MIN_PLAYERS} kişi gerekli`, message: 'Birileri geri bağlanınca devam ediyoruz.' });
      return;
    }
    if (!this.announcedLast3 && this.totalRounds > 3 && this.round === this.totalRounds - 3) {
      this.announcedLast3 = true;
      this.app.emit('son-3-tur');
      this.app.sfx.fanfare();
      this.setScreen('<div class="banner dim"><h1>Son 3 tur!</h1><p>Puanlar artık 2 kat 🔥</p></div>');
      this.app.viewAll({ screen: 'watch' });
      const played = this.playClips([{ id: 'son-3-tur', caption: '🔥 SON 3 TUR · Puanlar 2 kat!' }], () => this.prepareGame());
      if (!played) {
        this.step = 'announce';
        this.timer = DUR.announce;
      }
      return;
    }
    // Son tura girerken (klip varsa)
    if (!this.announcedLast && this.totalRounds >= 3 && this.round === this.totalRounds - 1 && this.app.memes.has('son-tur')) {
      this.announcedLast = true;
      this.app.emit('son-tur');
      this.app.sfx.fanfare();
      this.setScreen('<div class="banner dim"><h1>Son tur!</h1><p>Her şey bu turda belli olacak 🏁</p></div>');
      if (this.playClips([{ id: 'son-tur', caption: '🏁 SON TUR' }], () => this.prepareGame())) return;
    }
    this.prepareGame();
  }

  private nextGameId(): string {
    const ids = this.gameIds.filter((id) => gameById(id));
    if (ids.length === 1) return ids[0]!;
    this.fillBag(ids);
    return this.bag.shift()!;
  }

  /** Sıradaki turun oyunu (torbadan almadan) */
  private peekNextGameId(): string | undefined {
    const ids = this.gameIds.filter((id) => gameById(id));
    if (ids.length === 1) return ids[0];
    this.fillBag(ids);
    return this.bag[0];
  }

  private fillBag(ids: string[]) {
    if (!this.bag.length) {
      if (this.sequential) {
        // Özel seçim: host'un belirlediği sırayla, karıştırmadan.
        this.bag = [...ids];
      } else {
        this.bag = this.rng.shuffle([...ids]);
        // Torba sınırında aynı oyun art arda gelmesin.
        if (this.bag.length > 1 && this.bag[0] === this.lastGameId) this.bag.push(this.bag.shift()!);
      }
    }
  }

  private prepareGame() {
    this.participants = this.connectedIds();
    const players = this.participants.map((id) => this.everyone.get(id)!);
    const entry = gameById(this.nextGameId());
    if (!entry) return this.skipRound('Uygun mini oyun yok');
    let game: MiniGame;
    try {
      game = entry.make();
      if (!game.isAvailable({ players })) return this.skipRound(`${entry.title} şu an oynanamıyor`);
    } catch (err) {
      return this.fail(err);
    }
    this.lastGameId = entry.id;
    this.game = game;
    this.pendingInstant = null;
    this.cornerClips = 0;
    this.done.clear();
    this.hints.clear();
    this.layouts.clear();
    this.eventImage = null;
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
      emit: (event, pid, note) => this.onGameEvent(event, pid, note),
      musicRate: (rate) => this.app.memes.setMusicRate(rate),
      media: {
        clips: () => this.app.memes.mediaClips(),
        play: (clip, opts) => this.app.memes.playClip(clip, opts),
        skip: () => this.app.memes.skip(),
      },
      setHint: (pid, hint) => {
        if (this.done.has(pid) || this.game !== game) return;
        this.hints.set(pid, hint);
        if (this.step === 'intro' || this.step === 'play') this.app.view(pid, this.controlsView(game, hint, this.step === 'intro', pid));
      },
      setControls: (pid, layout, hint) => {
        if (this.done.has(pid) || this.game !== game) return;
        this.layouts.set(pid, layout);
        if (hint !== undefined) this.hints.set(pid, hint);
        if (this.step === 'play') this.app.view(pid, this.controlsView(game, this.hints.get(pid), false, pid));
      },
      stream: (data) => {
        if (this.game === game && (this.step === 'intro' || this.step === 'play')) this.app.net.send({ type: 'stream', data });
      },
      markDone: (pid, title) => {
        this.done.add(pid);
        this.app.view(pid, { screen: 'spectate', title, message: 'Diğerleri bitirene kadar tepki gönder:' });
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
    // Tanıtım: oyunun ilk gelişinde, ve tanıtım klipleri arasında görülmemiş kaldıkça (ör. 2 tanıtımı olan oyun ikinci gelişinde ötekini)
    const introSit = `tanitim-${game.id}`;
    if (!this.seenIntro.has(game.id) || this.app.memes.hasUnseen(introSit)) {
      this.seenIntro.add(game.id);
      this.app.emit(introSit);
      if (this.playClips([{ id: `tanitim-${game.id}`, caption: `${entry.icon} ${game.title}`, max: MAX_INTRO_SECONDS }], () => this.showIntro(game))) return;
    }
    this.showIntro(game);
  }

  private showIntro(game: MiniGame) {
    if (this.game !== game) return;
    this.step = 'intro';
    this.timer = 0;
    this.introReady.clear();
    this.introGo = false;
    const mult = multiplierFor(this.round, this.totalRounds);
    const legend = game.controlsLegend.map((c) => `<div>${escapeHtml(c)}</div>`).join('');
    this.setScreen(`
      <div class="intro" data-game="${game.id}">
        <div class="bilet">
          <div class="kocan"><span class="ic">${gameById(game.id)?.icon ?? '🎮'}</span><span class="num">Tur ${this.round + 1} / ${this.totalRounds}</span></div>
          <div class="govde">
            <h1>${escapeHtml(game.title)}</h1>
            <div class="rule">${escapeHtml(game.rule)}</div>
            <div class="ctrl">${legend}</div>
            ${mult > 1 ? '<div class="double">🔥 Bu turda puanlar 2 kat</div>' : ''}
          </div>
        </div>
        <div class="ready-box"></div>
      </div>`);
    for (const pid of this.known) {
      if (this.participants.includes(pid)) this.app.view(pid, this.controlsView(game, this.hints.get(pid), true, pid));
      else this.app.view(pid, { screen: 'spectate', title: 'Bu turu izliyorsun', message: 'Bir sonraki turda katılacaksın. Tepki gönder:' });
    }
    this.renderReady();
  }

  /** Tanıtımda hazır sayılır mı: "Hazırım" dedi, sahte telefon, ya da bağlantısı kopuk */
  private isReady(pid: string): boolean {
    const p = this.everyone.get(pid);
    return this.introReady.has(pid) || !p || p.fake || !p.connected;
  }

  private allReady(): boolean {
    return this.participants.every((pid) => this.isReady(pid));
  }

  private readyInfo(pid: string): { me: boolean; n: number; total: number } {
    return { me: this.isReady(pid), n: this.participants.filter((id) => this.isReady(id)).length, total: this.participants.length };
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
    const n = this.participants.filter((id) => this.isReady(id)).length;
    const chips = this.participants
      .map((pid) => {
        const p = this.everyone.get(pid);
        const ok = this.isReady(pid);
        return `<span class="chip${ok ? ' ok' : ''}">${avatarSvg(p)}<span>${escapeHtml(p?.name ?? '?')}</span></span>`;
      })
      .join('');
    const status = this.introGo
      ? '<div class="go">Herkes hazır!</div>'
      : `<div class="wait"><b>${n}/${this.participants.length} hazır</b> · Telefondan <b>Hazırım</b> deyin</div>`;
    box.innerHTML = `<div class="chips">${chips}</div>${status}`;
  }

  /** Köşe dolu olduğu için çalamayan son anlık olay: birkaç saniye içinde köşe boşalırsa çalar */
  private pendingInstant: { sit: string; caption?: string; left: number } | null = null;
  /** Bu oyunda köşede çalan klip sayısı */
  private cornerClips = 0;

  /** Köşe klibi: oyun başına sınır dolmadıysa dener; çaldıysa sayar */
  private playInstant(sit: string, caption?: string): boolean {
    if (this.cornerClips >= MAX_CORNER_CLIPS_PER_GAME || !this.app.memes.instant(sit, caption)) return false;
    this.cornerClips++;
    return true;
  }

  private retryInstant(dt: number) {
    const p = this.pendingInstant;
    if (!p) return;
    p.left -= dt;
    if (p.left <= 0 || this.cornerClips >= MAX_CORNER_CLIPS_PER_GAME) this.pendingInstant = null;
    else if (this.playInstant(p.sit, p.caption)) this.pendingInstant = null;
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
    if (this.cornerClips < MAX_CORNER_CLIPS_PER_GAME && !this.playInstant(sit, caption) && this.app.memes.hasKind(sit, 'video')) {
      this.pendingInstant = { sit, caption, left: PENDING_INSTANT_SECONDS };
    }
    // Okunması gereken foto köşeye sığmaz: tur sonunda ortada, tam ekran
    if (!this.eventImage && this.app.memes.hasKind(sit, 'image')) this.eventImage = { situation: sit, caption };
  }

  private controlsView(game: MiniGame, hint: string | undefined, practice: boolean, pid?: string): PhoneView {
    // Tanıtımda oyunun genel düzeni (deneme), oyun sırasında oyuncuya özel düzen varsa o
    const layout = (!practice && pid && this.layouts.get(pid)) || game.layout;
    const view: PhoneView = { screen: 'controls', title: game.title, layout, hint, practice };
    if (practice && pid) view.ready = this.readyInfo(pid);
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
  }

  private finishGame() {
    const game = this.game!;
    this.stopInstants();
    this.app.memes.stopMusic();
    const result = game.getResult();
    const ranking = normalizeRanking(result.ranking, this.participants);
    const mult = multiplierFor(this.round, this.totalRounds);
    this.prevTotals = { ...this.scores.totals };
    const pts = applyRound(this.scores, ranking, mult);
    this.lastPoints = pts;
    this.maxPossible += Math.max(0, this.participants.length - 1) * mult;
    const places = placesFromRanking(ranking);
    this.history.push({ gameId: game.id, title: game.title, icon: gameById(game.id)?.icon ?? '🎮', ranking, places, performance: result.performance, points: pts });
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
      (block.perf[id] ??= []).push(result.performance[id] ?? 0);
    }
    this.blockEnds = this.round + 1 >= this.totalRounds || this.peekNextGameId() !== game.id;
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
          blockPoints: { ...block.points },
          blockRounds: block.rounds,
        },
        this.memory,
      );
      this.memory = picked.memory;
      this.pendingPicks = picked.picks;
      this.app.log(`${block.title} bitti (${block.rounds} tur) · uyan durumlar: ${picked.picks.map((p) => p.id).join(', ')}`);
      this.app.memes.preload(picked.picks.map((p) => p.id));
    }

    this.save(this.round + 1);
    this.step = 'result';
    this.timer = DUR.result;
    this.app.sfx.fanfare();
    const rows = ranking.flatMap((group) => group.map((id) => ({ id, place: places[id]!, gain: pts[id] ?? 0 })));
    this.setScreen(`
      <div class="board"><h2>Tur Sonucu<small>${block.icon} ${escapeHtml(block.title)}${block.rounds > 1 || !this.blockEnds ? ` · ${block.rounds}. tur` : ''}${mult > 1 ? ' · 🔥 2 kat puan' : ''}</small></h2>
      <div class="rows" style="${rowsStyle(rows.length)}">
        ${rows.map((r, i) => this.rowHtml(r.id, r.place, `+${r.gain}`, String(this.scores.totals[r.id] ?? 0), i, r.place === 1, Math.max(2, Math.round((r.gain / Math.max(1, ...rows.map((o) => o.gain))) * 100)))).join('')}
      </div></div>`);
    for (const id of this.known) {
      const total = this.scores.totals[id] ?? 0;
      if (this.participants.includes(id)) {
        const place = places[id]!;
        const title = place === 1 ? 'Turu kazandın!' : place === this.participants.length ? 'Bu sefer olmadı 😅' : 'İyi iş!';
        this.app.view(id, { screen: 'result', title, place, points: pts[id] ?? 0, total });
      } else {
        this.app.view(id, { screen: 'result', title: 'Bu turda yoktun', place: null, points: 0, total });
      }
    }
  }

  /** Tur başına en fazla 1 sonuç klibi. Klibi olmayan durum atlanır, hiçbiri yoksa aşama atlanır. */
  private playResultMeme() {
    // Tur başına en fazla 1 klip: oyun sırasında fotolu bir olay olduysa o öncelikli
    const img = this.eventImage;
    if (img) {
      this.eventImage = null;
      this.app.log(`meme (foto): ${img.situation}`);
      this.step = 'clip';
      this.app.viewAll({ screen: 'watch' });
      const token = ++this.clipToken;
      void this.app.memes.playFull(img.situation, { caption: img.caption || undefined, kind: 'image' }).then(() => {
        if (token === this.clipToken && !this.destroyed) this.afterMeme();
      });
      return;
    }
    // Uyan durumlar öncelik sırasıyla; bu gece görülmemiş klibi olan ilk durum seçilir (hepsi görüldüyse klibi olan ilk)
    const chosen = this.chooseClip(this.pendingPicks);
    if (!chosen) {
      this.app.log('meme: klip yok, atlandı');
      return this.afterMeme();
    }
    this.memory = markPlayed(this.memory, chosen.id, chosen.subject);
    this.app.log(`meme: ${chosen.id}`);
    const caption = captionFor(chosen.id, chosen.subject ? this.name(chosen.subject) : '', chosen.subject2 ? this.name(chosen.subject2) : '');
    if (!this.playClips([{ id: chosen.id, caption }], () => this.afterMeme())) this.afterMeme();
  }

  private showScoreboard() {
    this.step = 'scoreboard';
    this.timer = DUR.scoreboard;
    const ids = [...this.known];
    const prev = scoreboard({ totals: this.prevTotals, places: {} }, ids);
    const next = scoreboard(this.scores, ids);
    const prevIndex = new Map(prev.map((r, i) => [r.id, i]));
    const prevPlace = new Map(prev.map((r) => [r.id, r.place]));
    const rows = next.map((r) => {
      const move = (prevPlace.get(r.id) ?? r.place) - r.place;
      const arrow = this.round > 0 && move > 0 ? `<b class="up">▲${move}</b>` : this.round > 0 && move < 0 ? `<b class="down">▼${-move}</b>` : '';
      return this.rowHtml(r.id, r.place, this.lastPoints[r.id] ? `+${this.lastPoints[r.id]}` : '', String(this.prevTotals[r.id] ?? 0), prevIndex.get(r.id) ?? 0, r.place === 1, this.barPct(this.prevTotals[r.id] ?? 0), arrow);
    });
    const left = this.totalRounds - this.round - 1;
    this.setScreen(`
      <div class="board"><h2>Puan Tablosu<small>${left > 0 ? `${left} tur kaldı` : 'Final geliyor!'}</small></h2>
      <div class="rows" style="${rowsStyle(rows.length)}">${rows.join('')}</div></div>`);
    const els = [...this.screen.querySelectorAll<HTMLElement>('.rows .r')];
    setTimeout(() => {
      els.forEach((el, i) => {
        el.style.transform = `translateY(calc(var(--rh) * ${i}))`;
        const id = next[i]!.id;
        const bar = el.querySelector<HTMLElement>('.bar');
        if (bar) bar.style.width = `${this.barPct(this.scores.totals[id] ?? 0)}%`;
        el.querySelector('.arrow')?.classList.add('show');
        countUp(el.querySelector('.tot') as HTMLElement, this.prevTotals[id] ?? 0, this.scores.totals[id] ?? 0);
      });
      this.app.sfx.tick();
    }, 900);
    for (const id of this.known) {
      const row = next.find((r) => r.id === id);
      this.app.view(id, { screen: 'result', title: 'Puan tablosu', place: row?.place ?? null, points: this.lastPoints[id] ?? 0, total: this.scores.totals[id] ?? 0 });
    }
  }

  /** Kahoot gibi: puan çubuğu, en yüksek toplam = %100 */
  private barPct(total: number) {
    const max = Math.max(1, ...Object.values(this.scores.totals));
    return Math.max(2, Math.round((total / max) * 100));
  }

  private rowHtml(id: string, place: number, gain: string, total: string, index: number, first: boolean, bar = 0, arrow = '') {
    const p = this.everyone.get(id);
    const color = PLAYER_COLORS[p?.colorIndex ?? 0]?.hex ?? '#fff';
    return `<div class="r${first ? ' first' : ''}" style="transform:translateY(calc(var(--rh) * ${index}))">
      <i class="bar" style="width:${bar}%;background:${color}"></i>
      <span class="pl">${place}</span>${avatarSvg(p)}
      <span class="nm">${escapeHtml(p?.name ?? '?')}${p && !p.connected ? ' 📴' : ''}</span>
      <span class="arrow">${arrow}</span>
      <span class="gain">${gain}</span><span class="tot">${total}</span></div>`;
  }

  /**
   * Gece sonu sırası (kullanıcı isteği, Aralık 20; önceden final klipleri arka arkaya, Wrapped'den önce geliyordu):
   * son turun klibi → Wrapped → "İşte sıralamalar" → final klipleri (sondan başa, şampiyon en son) → ilk 5 →
   * jenerik klipleri → kesilen sahneler → mutlu son + kayan yazı → kürsü.
   */
  private showFinal() {
    this.disposeGame();
    if (this.party) {
      // Foto yükleme kapanır; sunum gelene kadar (Wrapped boyunca) fotolar önden indirilir
      this.app.net.send({ type: 'photos_open', open: false });
      this.photosPreload = fetch('/api/photos', { cache: 'no-store' })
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
    const table = standings(this.scores, [...this.known]);
    const last = table[table.length - 1];
    const champ = table[0];
    // Genel ikinci (Aralık 20, kullanıcı: "2. için hiçbir klip oynamadı"; önceden yalnız en çok tur ikincisi
    // olan şampiyondan farklıysa çalıyordu). Klipleri final-cok-ikinci havuzundan.
    const second = table.length > 2 ? table[1] : undefined;
    const clips: ClipReq[] = [];
    if (last && table.length > 1) clips.push({ id: 'final-sonuncu', caption: `Sonuncu: ${this.name(last.id)} 🫡` });
    // Sondan ikinci, ikinciyle aynı kişiyse (3 kişilik gece) bir kez: ikinci olarak
    const secondLast = table.length > 3 ? table[table.length - 2] : undefined;
    if (secondLast) clips.push({ id: 'final-sondan-ikinci', caption: `Sondan ikinci: ${this.name(secondLast.id)} 😬` });
    if (second) clips.push({ id: 'final-cok-ikinci', caption: `İkinci: ${this.name(second.id)} 🥈` });
    if (champ) clips.push({ id: 'final-birinci', caption: `ŞAMPİYON: ${this.name(champ.id)} 👑` });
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
    if (clips.length) summary.slides.push({ kicker: 'Ve geldik sona…', big: '🏆 İşte sıralamalar', sub: 'Sondan başlıyoruz', theme: 1 });
    this.personal = summary.personal;
    this.sendPersonal();
    this.app.sfx.fanfare();
    this.slides = playSlides(this.screen, summary.slides, () => {
      this.slides = null;
      if (!this.destroyed) this.playRanking(clips, top);
    });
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
      });
    };
    next(0);
  }

  /** Jenerik klipleri: yapımcılar ve oyuncular (klipleri varsa), sonra kesilen sahneler */
  private playCredits() {
    const players = [...this.known].map((id) => this.name(id));
    const list: ClipReq[] = [
      { id: 'jenerik-yapimcilar', caption: '🛠️ Oyunu yaparken: Claude ve ben' },
      { id: 'jenerik-oyuncular', caption: `🎮 Oyunu oynayanlar: ${players.join(' · ')}` },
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
    this.setScreen('<div class="banner dim"><h1>🎬 Kesilen Sahneler</h1><p>Bu gece göremediklerimiz, kısa kısa</p></div>');
    const token = ++this.clipToken;
    const next = (i: number) => {
      if (token !== this.clipToken || this.destroyed) return;
      if (i >= list.length || !this.outtakes) {
        this.outtakes = false;
        this.setScreen('');
        return this.playFinale(players);
      }
      const c = list[i]!;
      void this.app.memes.playClip(c, { caption: `🎬 ${c.title}`, maxSeconds: OUTTAKES.maxSeconds, imageSeconds: OUTTAKES.imageSeconds }).then(() => next(i + 1));
    };
    window.setTimeout(() => next(0), 2500);
  }

  private personal: Record<string, string[]> = {};
  private credits: Credits | null = null;

  /** Film jeneriği: "mutlu son" klibi oynarken önünde kayan yazı; ikisi de bitince kürsü */
  private playFinale(players: string[]) {
    this.step = 'clip';
    this.app.viewAll({ screen: 'watch' });
    const roll = creditsRoll(CREDITS_SECONDS, { players, sources: this.app.memes.sources(), frames: this.history.some((h) => h.gameId === 'film-frame') });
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
        <div class="sampiyon">👑 Gecenin şampiyonu</div>
        <h1>${escapeHtml(champs.join(' & '))}</h1>
        <div class="mini">${table.map((r) => `<div><b>${r.place}.</b>${avatarSvg(this.everyone.get(r.id))}<span>${escapeHtml(this.name(r.id))}</span><b>${r.total}</b></div>`).join('')}</div>
        <div class="final-btns"><button class="again">🔁 Tekrar oyna</button><button class="menu">🏠 Ana menü</button></div>
      </div>`);
    this.screen.querySelector<HTMLButtonElement>('.again')!.onclick = () => this.app.toLobby(true);
    this.screen.querySelector<HTMLButtonElement>('.menu')!.onclick = () => this.app.toLobby(false);
    for (const r of table) {
      const title = r.place === 1 ? 'ŞAMPİYON!' : r.place === table.length ? 'Sonuncu ama gönüllerin birincisi' : 'Oyun bitti!';
      this.app.view(r.id, { screen: 'final', title, place: r.place, total: r.total, lines: this.personal[r.id] });
    }
  }

  // ------------------------------------------------------------ hata yönetimi
  /** Mini oyun hata fırlatırsa tur puansız geçer, gece devam eder. */
  private fail(err: unknown) {
    console.error('Mini oyun hatası:', err);
    this.app.log(`HATA: ${err instanceof Error ? err.message : String(err)}`);
    this.skipRound('Mini oyun bozuldu 😬 Tur puansız geçiliyor');
  }

  private skipRound(message: string) {
    this.clipToken++;
    this.app.memes.skip();
    this.disposeGame();
    this.app.toast(message);
    this.lastPoints = {};
    this.prevTotals = { ...this.scores.totals };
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
}

function captionFor(id: string, name: string, name2 = ''): string {
  switch (id) {
    case 'ust-uste-sonuncu': return `${name} 3 turdur sonuncu 😭`;
    case 'lider-devrildi': return `👑 Yeni lider: ${name}!`;
    case 'siralamada-dusus': return `📉 ${name} sıralamada çakıldı`;
    case 'uyanis': return `☀️ Günaydın ${name}! Sonunculuktan birinciliğe`;
    case 'orta-sirada': return `😐 ${name} kaç turdur ortalarda mahsur`;
    case 'ezici-galibiyet': return `💪 ${name} ezip geçti`;
    case 'son-anda': return `😱 Kıl payı! ${name}`;
    case 'basabas-zirve': return `🤨 Zirvede başa baş: ${name} ve ${name2}`;
    case 'acik-ara-sonuncu': return `🐢 ${name} açık ara sonuncu`;
    case 'puan-ucurumu': return `🏔️ ${name} uçtu gidiyor`;
    case 'dort-puan': return `🔮 ${name} tam 4 puan aldı`;
    case 'son-ikili': return `🫂 Sonda el ele: ${name} ve ${name2}`;
    default: return `🏆 ${name} kazandı`;
  }
}

/** Satır yüksekliği oyuncu sayısına ve ekran yüksekliğine göre küçülür. */
function rowsStyle(count: number) {
  return `--rh: min(3.9rem, calc((100vh - 13rem) / ${Math.max(1, count)})); height: calc(var(--rh) * ${count})`;
}

function countUp(el: HTMLElement, from: number, to: number) {
  const t0 = performance.now();
  const step = () => {
    const k = Math.min(1, (performance.now() - t0) / 900);
    el.textContent = String(Math.round(from + (to - from) * k));
    if (k < 1) requestAnimationFrame(step);
  };
  step();
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
}
