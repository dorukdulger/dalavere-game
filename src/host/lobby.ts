import * as THREE from 'three';
import { avatarSvg } from '../shared/avatar';
import { DEFAULT_ROUNDS, MAX_PLAYERS, MIN_PLAYERS, ROUND_OPTIONS } from '../shared/constants';
import { MINI_GAMES, gameById } from './minigames/registry';
import type { NetAddress, PlayerInfo, PlayerInput } from '../shared/protocol';
import { Character, spreadLabels } from '../shared/characters';
import type { HostApp } from './app';
import { THEMES, THEME_IDS, THEME_STORE_KEY, isThemeId } from '../shared/expensive-car/themes';
import { nightScene, Snowfall } from '../shared/world';
import { Mahalle } from './mahalle';
import { TILE_COLS, TileBoard, type Tile } from './lobby-tiles';

interface Walker {
  char: Character;
  x: number;
  z: number;
  y: number;
  vy: number;
  face: number;
  speed: number;
  input: PlayerInput | null;
  prevJump: boolean;
  wander: { x: number; z: number; t: number };
}

export interface CustomItem { id: string; rounds: number }
export type GameChoice = { kind: 'single'; id: string } | { kind: 'mixed' } | { kind: 'custom'; items: CustomItem[] };

/** Menü sırası: sosyal, kısa, aksiyon */
const MENU = (['social', 'quick', 'action'] as const).flatMap((kind) => MINI_GAMES.filter((g) => g.kind === kind));

/** Tek oyun için tur seçenekleri; karışık gece dokümandaki 10/20/30. */
const SINGLE_ROUNDS = [1, 3, 5, 10] as const;
const DEFAULT_SINGLE_ROUNDS = 3;

const minutes = (rounds: number) => Math.max(2, Math.round(rounds * 2.5));

/** Yürüme alanı: karelerin tamamı ve önündeki boş şerit. Yeni gelenler şeride düşer, sahteler orada gezer. */
const AREA = { x0: -13.4, x1: 13.4, z0: -9, z1: 19.6 };
const STRIP = { x0: -11.5, x1: 11.5, z0: 16.4, z1: 19.2 };
/** Kamera, iki panelin arasındaki boşluğu ortalar: sol panel sağdakinden geniş */
const CAM_SHIFT = -1.5;
/** Kar kameranın değil meydanın çevresinde yağar (kamera uzakta) */
const SNOW_CENTER = new THREE.Vector3(0, 0, 8);
/** Oyun kareleri üçerli dizilir */
const PER_ROW = 3;

const carTheme = () => {
  const t = store.get(THEME_STORE_KEY);
  return isThemeId(t) ? t : ('rastgele' as const);
};

const css = getComputedStyle(document.documentElement);
const PEMBE = css.getPropertyValue('--pembe').trim() || '#ff6fb5';
const MAVI = css.getPropertyValue('--mavi').trim() || '#5cd6f7';
/** Oyunun pastel rengi theme.css'teki [data-game] kuralından okunur (tek kaynak orası) */
const gameColor = (id: string) => {
  const el = document.createElement('i');
  el.dataset.game = id;
  document.body.append(el);
  const c = getComputedStyle(el).getPropertyValue('--oyun').trim();
  el.remove();
  return c || MAVI;
};
const COLOR_OF = new Map(MINI_GAMES.map((g) => [g.id, gameColor(g.id)]));

const store = {
  get(k: string): string | null {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k: string, v: string) {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* yok say */
    }
  },
};

/**
 * Büyük ekran lobisi: solda QR ve ayarlar, ortada karlı meydan, sağda katılımcı listesi.
 * Oyunlar meydandaki karelerdir: yönetici üstünde durarak seçer, bilgisayara dokunmak gerekmez (fare de çalışır).
 */
export class Lobby {
  readonly scene = nightScene();
  readonly camera = new THREE.PerspectiveCamera(24, 16 / 9, 0.5, 400);
  private walkers = new Map<string, Walker>();
  private snow = new Snowfall(1400, 45, 30);
  private mahalle = new Mahalle();
  private root: HTMLElement;
  private els: {
    qr: HTMLImageElement; addr: HTMLElement; ip: HTMLSelectElement; choice: HTMLElement;
    tell: HTMLElement; list: HTMLElement; count: HTMLElement;
  };
  choice: GameChoice | null = null;
  /** Özel seçim kuruluyor: hub'da oyun eklenip sıralanıyor, henüz onaylanmadı */
  private customPicking = false;
  private customItems: CustomItem[] = [];
  /** Sıradaki hangi oyunun turu düzenleniyor (hub'da oyun ayarları gösterilir) */
  private editingIndex: number | null = null;
  private addresses: NetAddress[] = [];
  private port = location.port ? Number(location.port) : 80;
  private ip = store.get('yp_ip') ?? '';
  private roundsSingle = Number(store.get('yp_rounds_single')) || DEFAULT_SINGLE_ROUNDS;
  private roundsMixed = Number(store.get('yp_rounds')) || DEFAULT_ROUNDS;
  private tiles = new TileBoard();
  private ring: THREE.Mesh;
  /** Yön tuşları: odada yalnız sahteler varken yöneticiyi bilgisayardan yürütür (test) */
  private keys = new Set<string>();
  private focusId = '';
  private stopTicker: (() => void) | null = null;

  constructor(private app: HostApp) {
    this.camera.position.set(CAM_SHIFT, 45, 57);
    this.camera.lookAt(CAM_SHIFT, 0, 3);
    this.scene.fog = new THREE.Fog('#4a4377', 90, 260); // kamera uzakta: meydan sise girmesin
    this.ring = new THREE.Mesh(new THREE.RingGeometry(1.15, 1.5, 40), new THREE.MeshBasicMaterial({ color: PEMBE, transparent: true, depthWrite: false }));
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.renderOrder = 2;
    this.ring.visible = false;
    this.scene.add(this.mahalle.group, this.snow.points, this.tiles.group, this.ring);
    this.root = document.createElement('div');
    this.root.className = 'lobby';
    this.root.innerHTML = `
      <div class="panel yan">
        <h1>Yılbaşı Partisi</h1>
        <p class="sub">QR'ı telefonunla okut, kumandan o olsun.</p>
        <div class="resume" hidden></div>
        <div class="qr"><img alt="QR"></div>
        <div class="addr"></div>
        <div class="row"><label>Telefonlar bağlanamıyorsa başka adres dene:</label><select class="ip"></select></div>
        <div class="choice"></div>
      </div>
      <div class="tell"></div>
      <div class="panel kisiler"><div class="count"></div><ul class="plist"></ul></div>`;
    const q = <T extends Element>(sel: string) => this.root.querySelector(sel) as T;
    this.els = {
      qr: q('.qr img'), addr: q('.addr'), ip: q('.ip'), choice: q('.choice'),
      tell: q('.tell'), list: q('.plist'), count: q('.count'),
    };
    this.els.ip.onchange = () => {
      this.ip = this.els.ip.value;
      store.set('yp_ip', this.ip);
      this.renderAddress();
    };
    this.renderChoice();
  }

  private bossId(): string | undefined {
    return this.app.players().find((p) => p.admin)?.id;
  }

  // ------------------------------------------------------------ meydandaki kareler
  private layTiles() {
    const w = this.walkers.get(this.bossId() ?? '');
    this.tiles.set(this.customPicking ? this.customTiles() : this.choice ? this.settingTiles(this.choice) : this.menuTiles(), w ? { x: w.x, z: w.z } : null);
    this.focusId = '-';
  }

  private gameTiles(row: number, pick: (id: string) => void, sub?: (id: string) => string | undefined): Tile[] {
    return MENU.map((g, i) => ({
      id: g.id, title: g.title, icon: g.icon, sub: sub?.(g.id), color: COLOR_OF.get(g.id)!, row: row + Math.floor(i / PER_ROW), col: (i % PER_ROW) * 4, span: 4, pick: () => pick(g.id),
    }));
  }

  /** Ana menü: karışık gece, özel seçim (varsa yarım kalan gece) ve bütün oyunlar */
  private menuTiles(): Tile[] {
    const saved = !!this.app.saved?.night;
    const top: Tile[] = [
      { id: 'mixed', title: 'Karışık Gece', sub: saved ? undefined : 'Bütün oyunlar, karışık sırayla', color: PEMBE, row: 0, col: 0, span: saved ? 4 : 6, pick: () => this.setChoice({ kind: 'mixed' }) },
      { id: 'custom', title: 'Özel Seçim', sub: saved ? undefined : 'Oyunları ve sırayı sen kur', color: MAVI, ghost: true, row: 0, col: saved ? 4 : 6, span: saved ? 4 : 6, pick: () => this.startCustom() },
    ];
    if (saved) top.push({ id: 'resume', title: 'Kaldığın yerden devam et', color: MAVI, row: 0, col: 8, span: 4, hold: 2, pick: () => this.app.resumeNight() });
    return [...top, ...this.gameTiles(1, (id) => this.setChoice({ kind: 'single', id }))];
  }

  /** Oyun seçildi: tur sayısı, (yarışta) pist, başlat, geri */
  private settingTiles(c: GameChoice): Tile[] {
    const list: Tile[] = [];
    const color = c.kind === 'single' ? COLOR_OF.get(c.id)! : PEMBE;
    let row = 0;
    if (c.kind !== 'custom') {
      const options: readonly number[] = c.kind === 'mixed' ? ROUND_OPTIONS : SINGLE_ROUNDS;
      options.forEach((r, i) => list.push({ id: `r${r}`, title: `${r} tur`, sub: `~${minutes(r)} dk`, color, on: r === this.rounds, row, col: i * (TILE_COLS / options.length), span: TILE_COLS / options.length, pick: () => this.setRounds(r) }));
      row++;
    }
    const can = this.canStart();
    list.push({ id: 'start', title: can ? 'Başlat' : `En az ${MIN_PLAYERS} kişi gerekli`, sub: can ? `${this.rounds} tur` : undefined, color: PEMBE, disabled: !can, hold: 2, row, col: 0, span: TILE_COLS, pick: () => this.start() });
    row++;
    list.push({ id: 'back', title: c.kind === 'custom' ? '← Sırayı düzenle' : '← Başka oyun', color: MAVI, ghost: true, row, col: 0, span: 6, pick: () => this.goBack() });
    if (c.kind === 'single' && c.id === 'expensive-car') {
      const now = carTheme();
      const opts = ['rastgele', ...THEME_IDS];
      list.push({
        id: 'theme', title: `Pist: ${now === 'rastgele' ? 'Rastgele' : THEMES[now].name}`, sub: 'Değiştirmek için üstünde dur', color: MAVI, ghost: true, row, col: 6, span: 6, hold: 1,
        pick: () => {
          store.set(THEME_STORE_KEY, opts[(opts.indexOf(now) + 1) % opts.length]!);
          this.app.sfx.pickup();
          this.renderChoice();
        },
      });
    }
    return list;
  }

  /** Özel seçim: oyunun üstünde dur, sıraya eklensin */
  private customTiles(): Tile[] {
    const n = this.customItems.length;
    const count = (id: string) => this.customItems.filter((it) => it.id === id).reduce((s, it) => s + it.rounds, 0);
    return [
      { id: 'confirm', title: n ? 'Onayla' : 'Sırayla oyunları seç', sub: n ? `${n} oyun` : undefined, color: PEMBE, disabled: !n, row: 0, col: 0, span: 5, pick: () => this.confirmCustom() },
      { id: 'undo', title: 'Sonuncuyu çıkar', color: MAVI, ghost: true, disabled: !n, row: 0, col: 5, span: 4, pick: () => this.removeCustom(n - 1) },
      { id: 'cancel', title: 'Vazgeç', color: MAVI, ghost: true, row: 0, col: 9, span: 3, pick: () => this.cancelCustom() },
      ...this.gameTiles(1, (id) => this.addCustom(id), (id) => (count(id) ? `Sırada ×${count(id)}` : undefined)),
    ];
  }

  private startCustom() {
    this.customItems = [];
    this.editingIndex = null;
    this.customPicking = true;
    this.app.sfx.pickup();
    this.renderChoice();
  }

  private addCustom(id: string) {
    this.customItems.push({ id, rounds: 1 });
    this.editingIndex = null;
    this.app.sfx.pickup();
    this.renderChoice();
  }

  private removeCustom(i: number) {
    this.customItems.splice(i, 1);
    this.editingIndex = null;
    this.renderChoice();
  }

  private cancelCustom() {
    this.customPicking = false;
    this.editingIndex = null;
    if (this.choice?.kind !== 'custom') this.choice = null;
    this.renderChoice();
  }

  private confirmCustom() {
    if (!this.customItems.length) return;
    this.choice = { kind: 'custom', items: this.customItems.map((it) => ({ ...it })) };
    this.customPicking = false;
    this.editingIndex = null;
    this.app.sfx.pickup();
    this.renderChoice();
  }

  private goBack() {
    const c = this.choice;
    if (c?.kind !== 'custom') return this.setChoice(null);
    this.customItems = c.items.map((it) => ({ ...it }));
    this.editingIndex = null;
    this.customPicking = true;
    this.renderChoice();
  }

  private setRounds(r: number) {
    if (this.choice?.kind === 'mixed') {
      this.roundsMixed = r;
      store.set('yp_rounds', String(r));
    } else {
      this.roundsSingle = r;
      store.set('yp_rounds_single', String(r));
    }
    this.app.sfx.pickup();
    this.renderChoice();
  }

  private start() {
    if (this.choice && this.canStart()) this.app.startGame(this.rounds, this.gameIds(), this.choice.kind);
  }

  /** Meydanın üstündeki tek satır: yönetici ne yapacak, ya da üstünde durduğu oyunun kuralı */
  private renderTell(force = false) {
    const t = this.tiles.focus;
    const boss = this.app.players().find((p) => p.admin);
    const key = `${t?.id ?? ''}|${boss?.name ?? ''}|${boss?.fake ?? ''}|${this.customPicking}|${!!this.choice}`;
    if (!force && key === this.focusId) return;
    this.focusId = key;
    const game = t && gameById(t.id);
    const el = this.els.tell;
    el.dataset.game = game?.id ?? '';
    el.innerHTML = '<b></b><span></span>';
    const [title, text] = game ? [game.title, game.rule]
      : !boss ? ['Hoş geldiniz', 'QR kodu telefonunla okut']
      : this.customPicking ? [`Sırayı ${boss.name} kuruyor`, 'Eklemek için oyunun üstünde dur']
      : this.choice ? [`${boss.name} başlatacak`, 'Seçmek için karenin üstünde dur']
      : [`Oyunu ${boss.name} seçiyor`, boss.fake ? 'Test: yön tuşlarıyla yürüt, karenin üstünde dur' : 'Bir karenin üstünde dur'];
    el.querySelector('b')!.textContent = title;
    el.querySelector('span')!.textContent = text;
  }

  private onMouse = (e: MouseEvent) => {
    const canvas = this.app.stage.renderer.domElement;
    const on = e.target === canvas;
    const tile = this.tiles.hover(on ? new THREE.Vector2((e.clientX / window.innerWidth) * 2 - 1, 1 - (e.clientY / window.innerHeight) * 2) : null, this.camera);
    canvas.style.cursor = tile ? 'pointer' : '';
    if (e.type === 'click') tile?.pick();
  };

  private onKey = (e: KeyboardEvent) => {
    if (!e.key.startsWith('Arrow') || e.target instanceof HTMLSelectElement) return;
    e.preventDefault();
    if (e.type === 'keydown') this.keys.add(e.key);
    else this.keys.delete(e.key);
  };

  // ------------------------------------------------------------ oyun seçimi (sol panel)
  setChoice(choice: GameChoice | null) {
    this.choice = choice;
    this.customPicking = false;
    this.app.sfx.pickup();
    this.renderChoice();
  }

  private get rounds(): number {
    if (this.choice?.kind === 'mixed') return this.roundsMixed;
    if (this.choice?.kind === 'custom') return this.choice.items.reduce((sum, it) => sum + it.rounds, 0);
    return this.roundsSingle;
  }

  private renderChoice() {
    this.layTiles();
    const c = this.choice;
    this.root.classList.toggle('picked', !!c || this.customPicking);
    if (this.customPicking) return this.renderCustomOrderPanel();
    // Sol: seçilen oyunun ayarları
    const box = this.els.choice;
    box.innerHTML = '';
    if (!c) return;
    const meta = c.kind === 'single' ? gameById(c.id) : null;
    const head = document.createElement('div');
    head.className = 'chosen';
    head.dataset.game = meta?.id ?? '';
    head.innerHTML = `<span class="ic">${meta?.icon ?? (c.kind === 'custom' ? '🧩' : '🎲')}</span><div><b></b><small></small></div>`;
    head.querySelector('b')!.textContent = meta?.title ?? (c.kind === 'custom' ? 'Özel Seçim' : 'Karışık Gece');
    head.querySelector('small')!.textContent = meta?.rule
      ?? (c.kind === 'custom' ? c.items.map((it) => `${gameById(it.id)?.title ?? it.id}${it.rounds > 1 ? ` ×${it.rounds}` : ''}`).join(' → ') : 'Tüm oyunlar sırayla');
    const back = document.createElement('button');
    back.className = 'back';
    back.textContent = c.kind === 'custom' ? '← Sırayı düzenle' : '← Oyun değiştir';
    back.onclick = () => this.goBack();
    box.append(head, back);
    if (c.kind === 'custom') {
      const note = document.createElement('p');
      note.className = 'pick-hint';
      note.style.margin = '1rem 0 0';
      note.style.fontSize = '.9rem';
      note.textContent = `${c.items.length} oyun, toplam ${this.rounds} tur.`;
      box.append(note);
    } else {
      const row = document.createElement('div');
      row.className = 'row';
      row.innerHTML = '<label>Kaç tur?</label>';
      const seg = document.createElement('div');
      seg.className = 'seg';
      const options: readonly number[] = c.kind === 'mixed' ? ROUND_OPTIONS : SINGLE_ROUNDS;
      for (const r of options) {
        const b = document.createElement('button');
        b.innerHTML = `${r}<small>~${minutes(r)} dk</small>`;
        b.classList.toggle('on', r === this.rounds);
        b.onclick = () => this.setRounds(r);
        seg.append(b);
      }
      row.append(seg);
      box.append(row);
      if (c.kind === 'single' && c.id === 'expensive-car') box.append(this.carThemeRow(() => this.renderChoice()));
    }
    const start = document.createElement('button');
    start.className = 'startbtn';
    start.onclick = () => this.start();
    box.append(start);
    this.updateStart();
  }

  // ------------------------------------------------------------ özel seçim kurulumu
  /** Sıradaki tek bir oyunun kaç tur oynanacağı (satırın altında açılır) */
  private itemSettings(item: CustomItem): HTMLElement {
    const box = document.createElement('div');
    box.className = 'duzen';
    const seg = document.createElement('div');
    seg.className = 'seg';
    for (const r of SINGLE_ROUNDS) {
      const b = document.createElement('button');
      b.innerHTML = `${r}<small>tur</small>`;
      b.classList.toggle('on', r === item.rounds);
      b.onclick = () => {
        item.rounds = r;
        this.renderChoice();
      };
      seg.append(b);
    }
    box.append(seg);
    if (item.id === 'expensive-car') box.append(this.carThemeRow(() => this.renderChoice(), true));
    return box;
  }

  /**
   * Pahalı Araba pisti (Faz C, kullanıcı isteği: "mapi değiştirmemiz lazım ki test edelim").
   * Rastgele: her yarışta tohumdan. Ayar bütün Pahalı Araba yarışları için geçerli, saklanır.
   */
  private carThemeRow(rerender: () => void, note = false): HTMLElement {
    const now = carTheme();
    const row = document.createElement('div');
    row.className = 'row';
    row.innerHTML = `<label>Pist${note ? ' <small>(bütün Pahalı Araba yarışları)</small>' : ''}</label>`;
    const seg = document.createElement('div');
    seg.className = 'seg wrap';
    const opts: { id: string; icon: string; name: string }[] = [{ id: 'rastgele', icon: '🎲', name: 'Rastgele' }, ...THEME_IDS.map((id) => ({ id, icon: THEMES[id].icon, name: THEMES[id].name }))];
    for (const o of opts) {
      const b = document.createElement('button');
      b.innerHTML = `${o.icon}<small>${o.name}</small>`;
      b.classList.toggle('on', o.id === now);
      b.onclick = () => {
        store.set(THEME_STORE_KEY, o.id);
        rerender();
      };
      seg.append(b);
    }
    row.append(seg);
    return row;
  }

  /** sol panel: eklenen sıra, hep görünür */
  private renderCustomOrderPanel() {
    const box = this.els.choice;
    box.innerHTML = '';
    const head = document.createElement('h2');
    head.textContent = `Sıra (${this.customItems.length})`;
    head.style.margin = '0 0 .6rem';
    box.append(head);
    if (!this.customItems.length) {
      box.innerHTML += '<div class="pick-hint">Meydandan oyun ekle →</div>';
    } else {
      const list = document.createElement('div');
      list.className = 'custom-order';
      this.customItems.forEach((it, i) => {
        const g = gameById(it.id);
        const row = document.createElement('div');
        row.className = 'co-row';
        if (i === this.editingIndex) row.classList.add('on');
        row.innerHTML = `<b>${i + 1}</b><span class="ic">${g?.icon ?? '❓'}</span><span class="nm">${g?.title ?? it.id}${it.rounds > 1 ? ` ×${it.rounds}` : ''}</span>`;
        row.onclick = () => {
          this.editingIndex = this.editingIndex === i ? null : i;
          this.renderChoice();
        };
        const btns = document.createElement('span');
        btns.className = 'co-btns';
        const mk = (label: string, title: string, onClick: () => void) => {
          const b = document.createElement('button');
          b.textContent = label;
          b.title = title;
          b.onclick = (e) => {
            e.stopPropagation();
            onClick();
          };
          return b;
        };
        if (i > 0) btns.append(mk('▲', 'Yukarı taşı', () => {
          [this.customItems[i - 1], this.customItems[i]] = [this.customItems[i]!, this.customItems[i - 1]!];
          this.editingIndex = null;
          this.renderChoice();
        }));
        if (i < this.customItems.length - 1) btns.append(mk('▼', 'Aşağı taşı', () => {
          [this.customItems[i], this.customItems[i + 1]] = [this.customItems[i + 1]!, this.customItems[i]!];
          this.editingIndex = null;
          this.renderChoice();
        }));
        btns.append(mk('✕', 'Listeden çıkar', () => this.removeCustom(i)));
        row.append(btns);
        list.append(row);
        if (i === this.editingIndex) list.append(this.itemSettings(it));
      });
      box.append(list);
    }
    const back = document.createElement('button');
    back.className = 'back';
    back.textContent = '← Vazgeç';
    back.onclick = () => this.cancelCustom();
    const go = document.createElement('button');
    go.className = 'startbtn';
    go.disabled = !this.customItems.length;
    go.textContent = this.customItems.length ? `Onayla (${this.customItems.length} oyun)` : 'En az 1 oyun ekle';
    go.onclick = () => this.confirmCustom();
    box.append(back, go);
  }

  gameIds(): string[] {
    const c = this.choice;
    if (!c) return [];
    if (c.kind === 'mixed') return MINI_GAMES.map((g) => g.id);
    if (c.kind === 'custom') return c.items.flatMap((it) => Array<string>(it.rounds).fill(it.id));
    return [c.id];
  }

  private updateStart() {
    const btn = this.els.choice.querySelector<HTMLButtonElement>('.startbtn');
    if (!btn) return;
    const connected = this.app.players().filter((p) => p.connected).length;
    const can = connected >= MIN_PLAYERS;
    btn.disabled = !can;
    btn.textContent = can ? `Başlat (${this.rounds} tur)` : `En az ${MIN_PLAYERS} kişi gerekli (${connected}/${MIN_PLAYERS})`;
  }

  show() {
    document.getElementById('overlay')!.append(this.root);
    this.app.stage.show(this);
    this.stopTicker ??= this.app.stage.addTicker((dt) => this.update(dt));
    this.setPlayers(this.app.players());
    this.renderResume();
    this.layTiles();
    for (const t of ['mousemove', 'click'] as const) window.addEventListener(t, this.onMouse);
    for (const t of ['keydown', 'keyup'] as const) window.addEventListener(t, this.onKey);
  }

  /** Yarım kalan gece varsa QR'ın üstünde devam kartı */
  renderResume() {
    const box = this.root.querySelector<HTMLElement>('.resume')!;
    const s = this.app.saved?.night;
    if (!this.choice && !this.customPicking) this.layTiles();
    box.hidden = !s;
    if (!s) return;
    const top = Object.entries(s.scores.totals).sort((a, b) => b[1] - a[1])[0];
    const leader = top && s.players.find((p) => p.id === top[0])?.name;
    box.innerHTML = '<b>Kaldığın yerden devam et</b><span></span><button class="startbtn">Devam et</button><button class="back">Kaydı sil</button>';
    box.querySelector('span')!.textContent = `${s.round < s.totalRounds ? `Sıradaki tur ${s.round + 1}/${s.totalRounds}` : 'Turlar bitti, sıra finalde'}${leader ? ` · Önde: ${leader} (${top[1]})` : ''}`;
    box.querySelector<HTMLButtonElement>('.startbtn')!.onclick = () => this.app.resumeNight();
    box.querySelector<HTMLButtonElement>('.back')!.onclick = () => {
      this.app.saveNight(null);
      this.renderResume();
    };
  }

  hide() {
    this.root.remove();
    this.stopTicker?.();
    this.stopTicker = null;
    for (const t of ['mousemove', 'click'] as const) window.removeEventListener(t, this.onMouse);
    for (const t of ['keydown', 'keyup'] as const) window.removeEventListener(t, this.onKey);
    this.keys.clear();
    this.app.stage.renderer.domElement.style.cursor = '';
  }

  setAddresses(addresses: NetAddress[], port: number) {
    this.addresses = addresses;
    this.port = port;
    if (!addresses.some((a) => a.ip === this.ip)) this.ip = addresses.find((a) => a.recommended)?.ip ?? addresses[0]?.ip ?? location.hostname;
    this.els.ip.innerHTML = '';
    for (const a of addresses) {
      const o = document.createElement('option');
      o.value = a.ip;
      o.textContent = `${a.ip} · ${a.name}${a.recommended ? ' (önerilen)' : ''}`;
      o.selected = a.ip === this.ip;
      this.els.ip.append(o);
    }
    this.renderAddress();
  }

  private renderAddress() {
    const url = `http://${this.ip}${this.port === 80 ? '' : `:${this.port}`}/play`;
    this.els.qr.src = `/api/qr?text=${encodeURIComponent(url)}`;
    this.els.addr.textContent = url.replace('http://', '');
  }

  private canStart() {
    return this.app.players().filter((p) => p.connected).length >= MIN_PLAYERS;
  }

  private wasStartable = false;

  setPlayers(players: PlayerInfo[]) {
    if (this.wasStartable !== this.canStart()) {
      this.wasStartable = !this.wasStartable;
      if (this.choice && !this.customPicking) this.layTiles();
    }
    const onlyFakes = players.every((p) => p.fake);
    this.els.count.innerHTML = `<b>${players.length}/${MAX_PLAYERS}</b>oyuncu`;
    this.updateStart();
    this.els.list.innerHTML = '';
    if (!players.length) {
      const li = document.createElement('li');
      li.className = 'bos';
      li.textContent = 'Henüz kimse yok. İlk gelen sen ol!';
      this.els.list.append(li);
    }
    for (const p of players) {
      const li = document.createElement('li');
      li.className = !p.connected ? 'off' : p.ready ? 'ok' : '';
      const nm = document.createElement('span');
      nm.className = 'nm';
      nm.textContent = p.name;
      li.innerHTML = avatarSvg(p);
      li.append(nm);
      if (p.admin) {
        li.classList.add('admin');
        li.insertAdjacentHTML('beforeend', '<span class="tag">Yönetici</span>');
      } else if (p.connected && (!p.fake || onlyFakes)) {
        // Tek tıkla yönetici yap
        const b = document.createElement('button');
        b.className = 'tag';
        b.textContent = 'Yönetici yap';
        li.append(b);
        li.classList.add('can');
        li.onclick = () => this.app.net.send({ type: 'set_admin', playerId: p.id });
      }
      this.els.list.append(li);
    }

    // 3D karakterler
    const ids = new Set(players.map((p) => p.id));
    for (const [id, w] of this.walkers) {
      if (!ids.has(id)) {
        w.char.dispose();
        this.walkers.delete(id);
        this.app.sfx.leave();
      }
    }
    for (const p of players) {
      let w = this.walkers.get(p.id);
      if (!w) {
        const char = new Character(p);
        const { x, z } = this.stripPoint();
        w = { char, x, z, y: 14, vy: 0, face: 0, speed: 0, input: null, prevJump: false, wander: { x, z, t: 0 } };
        this.walkers.set(p.id, w);
        this.scene.add(char.root);
        this.app.sfx.join();
      }
      w.char.setInfo(p);
      w.char.setConnected(p.connected);
    }
  }

  private stripPoint() {
    return { x: STRIP.x0 + Math.random() * (STRIP.x1 - STRIP.x0), z: STRIP.z0 + Math.random() * (STRIP.z1 - STRIP.z0) };
  }

  onInput(id: string, input: PlayerInput) {
    const w = this.walkers.get(id);
    if (w) w.input = input;
  }

  update(dt: number) {
    this.snow.update(dt, SNOW_CENTER);
    this.mahalle.update(dt);
    const area = AREA;
    const bossId = this.bossId();
    const players = new Map(this.app.players().map((p) => [p.id, p]));
    for (const [id, w] of this.walkers) {
      const info = players.get(id);
      let mx = 0;
      let mz = 0;
      let jump = false;
      if (info?.fake && id === bossId) {
        const on = (k: string) => (this.keys.has(k) ? 1 : 0);
        mx = on('ArrowRight') - on('ArrowLeft');
        mz = on('ArrowDown') - on('ArrowUp');
        const d = Math.hypot(mx, mz) || 1;
        mx /= d;
        mz /= d;
      } else if (info?.fake) {
        // geliştirme: sahte oyuncular rastgele dolaşır
        w.wander.t -= dt;
        if (w.wander.t <= 0) {
          w.wander = { ...this.stripPoint(), t: 2 + Math.random() * 4 };
          jump = Math.random() < 0.3;
        }
        const dx = w.wander.x - w.x;
        const dz = w.wander.z - w.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.5) {
          mx = (dx / d) * 0.5;
          mz = (dz / d) * 0.5;
        }
      } else if (w.input && info?.connected) {
        mx = w.input.stick.x;
        mz = -w.input.stick.y;
        const j = w.input.buttons.jump === true;
        jump = j && !w.prevJump;
        w.prevJump = j;
      }
      const speed = 10;
      // Alan daralınca dışarıda kalan ışınlanmaz, hızlıca içeri kayar
      const keep = (v: number, a: number, b: number) => (v < a ? Math.min(a, v + 14 * dt) : v > b ? Math.max(b, v - 14 * dt) : v);
      w.x = keep(w.x + mx * speed * dt, area.x0, area.x1);
      w.z = keep(w.z + mz * speed * dt, area.z0, area.z1);
      const mag = Math.min(1, Math.hypot(mx, mz));
      if (mag > 0.05) {
        const target = Math.atan2(mx, mz);
        let diff = target - w.face;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        w.face += diff * Math.min(1, dt * 12);
      }
      const floor = this.tiles.floor(w.x, w.z);
      if (jump && w.y <= floor + 0.02) {
        w.vy = 9;
        if (!info?.fake) this.app.sfx.jump();
      }
      w.vy -= 26 * dt;
      w.y = Math.max(floor, w.y + w.vy * dt);
      if (w.y === floor) w.vy = 0;
      w.char.root.position.set(w.x, w.y, w.z);
      w.char.root.rotation.y = w.face;
      w.char.animate(dt, mag, w.y > floor + 0.05);
    }
    const boss = this.walkers.get(bossId ?? '');
    this.ring.visible = !!boss;
    if (boss) {
      this.ring.position.set(boss.x, this.tiles.floor(boss.x, boss.z) + 0.05, boss.z);
      this.ring.scale.setScalar(1 + Math.sin(performance.now() / 260) * 0.06);
    }
    this.tiles.update(dt, boss ? { x: boss.x, z: boss.z, grounded: boss.y <= this.tiles.floor(boss.x, boss.z) + 0.02 } : null);
    if (this.stopTicker) this.renderTell();
    spreadLabels([...this.walkers.values()].map((w) => w.char), this.camera, dt);
  }
}
