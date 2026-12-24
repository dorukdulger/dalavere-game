/** TV ayarları: ⚙️ düğmesi ve paneli. Bu bilgisayarın tarayıcısında saklanır; telefonlarda görünmez. */

const MUSIC_KEY = 'yp_music';
/** Oyun sırasında fare durunca düğmenin kaybolma süresi (ms) */
const HIDE_AFTER = 3000;

/** Oyun müziği açık mı? (varsayılan: açık) */
export function musicEnabled(): boolean {
  try {
    return localStorage.getItem(MUSIC_KEY) !== 'off';
  } catch {
    return true;
  }
}

function saveMusic(on: boolean) {
  try {
    localStorage.setItem(MUSIC_KEY, on ? 'on' : 'off');
  } catch {
    /* saklanamazsa yalnızca bu oturumda geçerli */
  }
}

interface SettingsHost {
  /** Ayar değişti: çalan müziğe hemen uygula */
  setMusic(on: boolean): void;
  toast(msg: string): void;
  /** Oyunu bırak, ana lobiye dön */
  leave(): void;
}

export class SettingsPanel {
  private el = document.createElement('div');
  private panel: HTMLElement;
  private music: HTMLButtonElement;
  private on = musicEnabled();
  private hideTimer = 0;

  constructor(private host: SettingsHost) {
    this.el.className = 'settings';
    this.el.innerHTML = `
      <div class="settings-panel" hidden>
        <h3>⚙️ Ayarlar</h3>
        <button class="settings-row" role="switch"><span>🎵 Oyun müziği<small>Oyun oynanırken arkada çalan müzik · kısayol: M</small></span><i class="settings-sw"></i></button>
        <button class="settings-row settings-leave"><span>Lobiye dön<small>Oyunu bırakır; bitmiş oyunların puanı durur</small></span></button>
      </div>
      <button class="settings-gear" title="Ayarlar" aria-label="Ayarlar">⚙️</button>`;
    this.panel = this.el.querySelector('.settings-panel')!;
    this.music = this.el.querySelector('.settings-row')!;
    const gear = this.el.querySelector<HTMLButtonElement>('.settings-gear')!;
    gear.onclick = () => {
      this.panel.hidden = !this.panel.hidden;
      gear.blur(); // Boşluk tuşu oyunda "geç" demek: düğmeye basmasın
    };
    this.music.onclick = () => {
      this.toggleMusic();
      this.music.blur();
    };
    const leave = this.el.querySelector<HTMLButtonElement>('.settings-leave')!;
    leave.onclick = () => {
      leave.blur();
      if (!confirm('Oyunu bırakıp lobiye dönelim mi?')) return;
      this.panel.hidden = true;
      this.host.leave();
    };
    window.addEventListener('pointerdown', (e) => {
      if (!this.el.contains(e.target as Node)) this.panel.hidden = true;
    });
    window.addEventListener('pointermove', () => this.wake());
    window.addEventListener('keydown', (e) => {
      const t = e.target as HTMLElement | null;
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || t?.closest?.('input, select, textarea')) return;
      if (e.key.toLowerCase() !== 'm') return;
      this.toggleMusic();
      this.host.toast(this.on ? '🎵 Oyun müziği açık' : '🔇 Oyun müziği kapalı');
    });
    this.render();
    document.body.append(this.el);
    this.wake();
  }

  private toggleMusic() {
    this.on = !this.on;
    saveMusic(this.on);
    this.host.setMusic(this.on);
    this.render();
  }

  private render() {
    this.music.setAttribute('aria-checked', String(this.on));
  }

  /** Oyun sürerken düğme yalnız fare oynayınca görünür (style.css: body.playing) */
  private wake() {
    this.el.classList.add('awake');
    clearTimeout(this.hideTimer);
    this.hideTimer = window.setTimeout(() => {
      if (this.panel.hidden) this.el.classList.remove('awake');
      else this.wake();
    }, HIDE_AFTER);
  }
}
