import { PLAYER_COLORS } from '../shared/constants';
import type { PhoneView, PlayerInfo } from '../shared/protocol';
import type { NightSave, SavedNight } from '../shared/night';
import { DebugPanel } from './debug';
import { Flow, type NightMode } from './flow';
import { Lobby } from './lobby';
import { MemeManager } from './memes';
import { HostNet } from './net';
import { SettingsPanel } from './settings';
import { Sfx } from './sfx';
import { Stage } from './stage';

export class HostApp {
  readonly net = new HostNet();
  readonly sfx = new Sfx();
  readonly stage: Stage;
  readonly lobby: Lobby;
  readonly memes: MemeManager;
  private flow: Flow | null = null;
  private playerMap = new Map<string, PlayerInfo>();
  /** Oyuncu başına yüklenen foto sayısı (2026 foto sunumu) */
  readonly photoCounts = new Map<string, number>();
  private debugPanel: DebugPanel | null = null;
  /** Telefonlarda şu an duran ekranlar: herkese giden, sonra kişiye özel olanlar */
  private allView: PhoneView | null = null;
  private views = new Map<string, PhoneView>();
  /** Yarım kalan gece (lobide "Kaldığın yerden devam et") */
  saved: SavedNight | null = null;

  constructor(readonly debug: boolean) {
    this.stage = new Stage(document.getElementById('stage')!);
    // Deneme videoları yalnızca test modunda kullanılır.
    this.memes = new MemeManager(this.sfx, debug, () => this.stage.actors());
    this.lobby = new Lobby(this);
    new SettingsPanel({ setMusic: (on) => this.memes.setMusicEnabled(on), toast: (m) => this.toast(m), leave: () => this.flow && this.toLobby(false) });
    if (debug) this.debugPanel = new DebugPanel(this);
  }

  players(): PlayerInfo[] {
    return [...this.playerMap.values()];
  }

  boot() {
    this.net.onReplaced = () => {
      document.body.innerHTML = '<div class="banner"><h1>📺</h1><p>Büyük ekran başka bir sekmede açıldı.<br>Bu sekmeyi kapatabilirsin.</p></div>';
    };
    this.net.onRefused = () => {
      document.body.innerHTML = '<div class="banner"><h1>Burası büyük ekran</h1><p>Telefonla katılmak için <a href="/play" style="color:var(--pembe);pointer-events:auto">buraya dokun</a>.<br>Büyük ekranı bu cihazda açacaksan sunucunun terminalinde yazan "Başka cihaz" adresini kullan.</p></div>';
    };
    this.net.onMessage = (m) => {
      switch (m.type) {
        case 'host_welcome':
          this.setPlayers(m.players);
          this.lobby.setAddresses(m.addresses, m.port);
          if (!this.flow) {
            this.saved = m.saved;
            this.lobby.renderResume();
          }
          if (m.phase === 'game' && !this.flow) this.net.send({ type: 'phase', phase: 'lobby' });
          else if (this.flow) {
            // Sunucu oyun ortasında yeniden açıldı: gece TV'de sürüyor
            if (m.phase === 'lobby') {
              this.net.send({ type: 'phase', phase: 'game' });
              this.flow.onServerBack();
            }
            // Bağlantı yokken gönderilen ekranlar kaybolmuştu: telefonlar güncel ekrana dönsün
            if (this.allView) this.net.send({ type: 'view_all', view: this.allView });
            for (const [to, view] of this.views) this.net.send({ type: 'view', to, view });
          }
          break;
        case 'players':
          this.setPlayers(m.players);
          break;
        case 'input':
          if (this.flow) this.flow.onInput(m.playerId, m.state);
          else this.lobby.onInput(m.playerId, m.state);
          break;
        case 'emoji':
          this.showEmoji(m.playerId, m.emoji);
          break;
        case 'intro_ready':
          this.flow?.onIntroReady(m.playerId);
          break;
        case 'press':
          this.flow?.onPress(m.playerId, m.choice);
          break;
        case 'admin':
          this.flow?.onAdmin(m.command);
          break;
        case 'photos_done':
          this.flow?.onPhotosDone(m.playerId);
          break;
        case 'photo_count':
          this.photoCounts.set(m.playerId, m.count);
          this.flow?.onPhotoCount();
          break;
      }
    };
    this.net.connect();
    this.lobby.show();
    void this.memes.refresh().then(() => this.debugPanel?.refresh());
  }

  private setPlayers(players: PlayerInfo[]) {
    this.playerMap = new Map(players.map((p) => [p.id, p]));
    if (this.flow) this.flow.onPlayers(players);
    else this.lobby.setPlayers(players);
    this.debugPanel?.refresh();
  }

  /** mode: single = tek oyun (test) · mixed = Game Show · custom = Özel Seçim (sırayla). Foto sunumu yalnızca parti modlarında. */
  startGame(rounds: number, gameIds: string[], mode: NightMode = 'single') {
    if (this.flow || !gameIds.length) return;
    this.lobby.hide();
    document.body.classList.add('playing');
    this.flow = new Flow(this, rounds, gameIds, mode);
  }

  /** Yarım kalan geceyi sıradaki turdan sürdür */
  resumeNight() {
    const s = this.saved?.night;
    if (this.flow || !s) return;
    this.lobby.hide();
    this.lobby.restore(s.mode, s.gameIds, s.totalRounds);
    document.body.classList.add('playing');
    this.flow = new Flow(this, s.totalRounds, s.gameIds, s.mode as NightMode, s);
  }

  saveNight(night: NightSave | null) {
    this.saved = night && { savedAt: Date.now(), night };
    this.net.send({ type: 'save_night', night });
  }

  /** keepChoice: aynı oyunun lobisine dön; değilse ana menü (oyun seçimi). */
  toLobby(keepChoice = true) {
    this.flow?.destroy();
    this.flow = null;
    this.views.clear();
    this.allView = null;
    document.body.classList.remove('playing');
    this.net.send({ type: 'phase', phase: 'lobby' });
    if (!keepChoice) this.lobby.choice = null;
    this.lobby.show();
    if (!keepChoice) this.lobby.setChoice(null);
  }

  devCrash() {
    if (this.flow) this.flow.crashNext = true;
  }

  get inGame() {
    return this.flow !== null;
  }

  view(to: string, view: PhoneView) {
    this.views.set(to, view);
    this.net.send({ type: 'view', to, view });
  }

  viewAll(view: PhoneView) {
    this.views.clear();
    this.allView = view;
    this.net.send({ type: 'view_all', view });
  }

  /** Olaylar meme sistemine (Aşama 3) gidecek. Şimdilik kayıt. */
  emit(event: string, playerId?: string) {
    const name = playerId ? this.playerMap.get(playerId)?.name ?? playerId : '';
    this.log(`olay: ${event}${name ? ` (${name})` : ''}`);
  }

  log(msg: string) {
    console.info('[oyun]', msg);
    this.debugPanel?.log(msg);
  }

  toast(msg: string) {
    const box = document.getElementById('toast')!;
    const d = document.createElement('div');
    d.textContent = msg;
    box.append(d);
    setTimeout(() => d.remove(), 3500);
  }

  showEmoji(playerId: string, emoji: string) {
    const p = this.playerMap.get(playerId);
    const layer = document.getElementById('emojis')!;
    if (layer.childElementCount > 30) return;
    const el = document.createElement('div');
    el.className = 'flyemoji';
    el.style.left = `${5 + Math.random() * 90}%`;
    el.style.setProperty('--r', `${(Math.random() - 0.5) * 60}deg`);
    el.textContent = emoji;
    if (p) {
      const s = document.createElement('small');
      s.textContent = p.name;
      s.style.color = PLAYER_COLORS[p.colorIndex]?.hex ?? '#fff';
      el.append(s);
    }
    layer.append(el);
    setTimeout(() => el.remove(), 3100);
  }
}
