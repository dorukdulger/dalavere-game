import { ALL_SITUATIONS, INSTANT_SITUATIONS, MIN_INTRO_SECONDS } from '../shared/memes';
import type { HostApp } from './app';
import type { NightMode } from './flow';
import { tvUrl } from './net';
import { playPhotoShow, preloadPhotos } from './photo-show';
import { PHOTO_SHOW_MUSIC } from '../shared/memes';
import type { PhotoInfo } from '../shared/photos';
import { MINI_GAMES, gameById, turnOf } from './minigames/registry';
import { THEMES, THEME_IDS, THEME_STORE_KEY } from '../shared/expensive-car/themes';
import { ITEM_FORCE_KEY, ITEM_IDS, ITEM_NAMES } from '../shared/expensive-car/items';

/** /?debug=1 : FPS, sahte telefon, mini oyunu doğrudan açma, meme durumu tetikleme, olay kaydı. YALNIZCA GELİŞTİRME. */
export class DebugPanel {
  private el = document.createElement('div');
  private fps: HTMLElement;
  private logEl: HTMLElement;
  private info: HTMLElement;
  private memeInfo: HTMLElement;
  private sel: HTMLSelectElement;

  constructor(private app: HostApp) {
    this.el.className = 'debug';
    const games = MINI_GAMES.map((g) => `<button data-a="g1" data-g="${g.id}" title="${g.title} · 1 tur (Shift: parti modu, foto adımı ve sunumuyla)">${g.icon}</button>`).join('');
    this.el.innerHTML = `
      <div class="dhead"><b>🛠 Test</b> · <span class="fps"></span> · <span class="info"></span><button data-a="min" class="min">–</button></div>
      <div class="dbody">
        <div><button data-a="add1">+1 sahte</button><button data-a="add3">+3</button><button data-a="add11">doldur</button><button data-a="rm">sahteleri sil</button></div>
        <div>1 tur: ${games}<button data-a="mix">🎲 karışık 6</button><button data-a="blk" title="Özel seçim: Hızlı Matematik ×2, Renk Hafızası ×2 (oyun sonu klipleri)">🧩 blok</button></div>
        <div><button data-a="lobby">⏹ lobi</button><button data-a="crash">💥 hata fırlat</button>
          <label title="Pahalı Araba pisti">🏎️ pist <select class="track"><option value="rastgele">🎲 rastgele</option>${THEME_IDS.map((id) => `<option value="${id}">${THEMES[id].icon} ${THEMES[id].name}</option>`).join('')}</select></label>
          <label title="Pahalı Araba: kutudan hep bu eşya çıksın (yalnız ?debug ile)">🎁 eşya <select class="item"><option value="">🎲 normal</option>${ITEM_IDS.map((id) => `<option value="${id}">${ITEM_NAMES[id]}</option>`).join('')}</select></label></div>
        <div><button data-a="photos" title="Sahte oyuncular adına 24 örnek foto (yatay, dikey, kare)">📸 deneme fotoları (24)</button><button data-a="photos-clear">📸 sil</button><button data-a="photos-show" title="Yüklü fotolarla sunumu şimdi oynat">▶ 📸 sunum</button></div>
        <div class="memes"><select></select><button data-a="full">▶ tam</button><button data-a="inst">▶ anlık</button><button data-a="reload">↻</button><div class="mi"></div></div>
        <div class="log"></div>
      </div>`;
    document.body.append(this.el);
    this.fps = this.el.querySelector('.fps')!;
    this.logEl = this.el.querySelector('.log')!;
    this.info = this.el.querySelector('.info')!;
    this.memeInfo = this.el.querySelector('.mi')!;
    this.sel = this.el.querySelector('.memes select')!;
    const track = this.el.querySelector<HTMLSelectElement>('select.track')!;
    track.value = localStorage.getItem(THEME_STORE_KEY) ?? 'rastgele';
    track.onchange = () => {
      localStorage.setItem(THEME_STORE_KEY, track.value);
      this.log(`pist: ${track.value} (sonraki Pahalı Araba yarışı)`);
    };
    const item = this.el.querySelector<HTMLSelectElement>('select.item')!;
    item.value = sessionStorage.getItem(ITEM_FORCE_KEY) ?? '';
    item.onchange = () => {
      sessionStorage.setItem(ITEM_FORCE_KEY, item.value);
      this.log(`eşya: ${item.value || 'normal'}`);
    };
    this.sel.innerHTML = ALL_SITUATIONS.map((s) => `<option>${s}</option>`).join('');
    this.el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const a = t.dataset.a;
      app.sfx.unlock();
      switch (a) {
        case 'add1': return app.net.send({ type: 'dev_add_fakes', count: 1 });
        case 'add3': return app.net.send({ type: 'dev_add_fakes', count: 3 });
        case 'add11': return app.net.send({ type: 'dev_add_fakes', count: 12 });
        case 'rm': return app.net.send({ type: 'dev_remove_fakes' });
        case 'g1': return this.start(1, [turnOf(t.dataset.g!, gameById(t.dataset.g!)?.rounds && 1)], (e as MouseEvent).shiftKey ? 'mixed' : 'single');
        case 'g3': return this.start(3, [t.dataset.g!], (e as MouseEvent).shiftKey ? 'mixed' : 'single');
        case 'mix': return this.start(6, MINI_GAMES.map((g) => g.id), 'mixed');
        case 'blk': return this.start(4, ['quick-math', 'quick-math', 'color-memory', 'color-memory'], 'custom');
        case 'photos':
          this.log('📸 24 deneme fotosu üretiliyor…');
          return app.net.send({ type: 'dev_test_photos', count: 24 });
        case 'photos-clear':
          this.log('📸 fotolar silindi');
          return app.net.send({ type: 'dev_clear_photos' });
        case 'photos-show': return void this.previewShow();
        case 'lobby': return app.inGame && app.toLobby(true);
        case 'crash': return app.devCrash();
        case 'full': return void this.playFull();
        case 'inst': return void this.playInstant();
        case 'reload': return void app.memes.refresh().then(() => this.refresh());
        case 'min': return void this.el.classList.toggle('mini');
      }
    });
    setInterval(() => (this.fps.textContent = `${app.stage.fps} FPS`), 500);
  }

  private async playFull() {
    const s = this.sel.value;
    const ok = await this.app.memes.playFull(s, { caption: `test: ${s}`, minSeconds: s.startsWith('tanitim-') ? MIN_INTRO_SECONDS : undefined });
    this.log(ok ? `oynadı: ${s}` : `klip yok: ${s} (oyun bozulmadı ✔)`);
  }

  private playInstant() {
    const s = this.sel.value;
    const ok = this.app.memes.instant(s, `test: ${s}`);
    this.log(ok ? `anlık: ${s}` : `anlık oynamadı: ${s} (klip yok ya da 10 sn dolmadı)${(INSTANT_SITUATIONS as readonly string[]).includes(s) ? '' : ' · bu bir anlık durum değil'}`);
  }

  private start(rounds: number, ids: string[], mode: NightMode) {
    if (this.app.inGame) return;
    const need = 3 - this.app.players().filter((p) => p.connected).length;
    if (need > 0) {
      this.app.net.send({ type: 'dev_add_fakes', count: need });
      setTimeout(() => this.app.startGame(rounds, ids, mode), 400);
    } else this.app.startGame(rounds, ids, mode);
  }

  /** Yüklü fotolarla sunumu oyun dışında oynat (görünüm denemesi) */
  private async previewShow() {
    if (this.app.inGame) return this.log('📸 sunum önizlemesi yalnızca lobide');
    const { photos } = (await (await fetch(tvUrl('/api/photos'), { cache: 'no-store' })).json()) as { photos: PhotoInfo[] };
    const names = new Map(this.app.players().map((p) => [p.id, p.name]));
    const list = await preloadPhotos(photos, (pid) => names.get(pid) ?? '?');
    if (!list.length) return this.log('📸 foto yok (önce "deneme fotoları")');
    this.log(`📸 sunum: ${list.length} foto`);
    const memes = this.app.memes;
    const show = playPhotoShow(document.body, list, {
      start: () => memes.playMusicOnce(PHOTO_SHOW_MUSIC),
      fade: (ms) => memes.fadeOutMusic(ms),
      pause: (p) => memes.pauseMusic(p),
      stop: () => memes.stopMusic(),
    }, () => {
      window.removeEventListener('keydown', onKey);
      this.log('📸 sunum bitti');
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === ' ') show.skip();
      else if (e.key === 'Escape') show.end();
    };
    window.addEventListener('keydown', onKey);
  }

  refresh() {
    const ps = this.app.players();
    this.info.textContent = `${ps.filter((p) => p.connected).length}/${ps.length} bağlı`;
    const m = this.app.memes.summary();
    this.memeInfo.textContent = `${m.situations} durumda ${m.clips} klip (${m.test} deneme)`;
  }

  log(msg: string) {
    const t = new Date().toLocaleTimeString('tr-TR');
    this.logEl.textContent = `${t} ${msg}\n${this.logEl.textContent ?? ''}`.slice(0, 4000);
  }
}
