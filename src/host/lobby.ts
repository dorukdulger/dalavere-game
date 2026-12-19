import * as THREE from 'three';
import { DEFAULT_ROUNDS, HAT_NAMES, MAX_PLAYERS, MIN_PLAYERS, PLAYER_COLORS, ROUND_OPTIONS } from '../shared/constants';
import { MINI_GAMES, gameById } from './minigames/registry';
import type { NetAddress, PlayerInfo, PlayerInput } from '../shared/protocol';
import { Character } from '../shared/characters';
import { makeRng } from '../shared/rng';
import type { HostApp } from './app';
import { THEMES, THEME_IDS, THEME_STORE_KEY, isThemeId } from '../shared/expensive-car/themes';
import { buildings, ground, nightScene, Snowfall, trees } from '../shared/world';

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

/** Tek oyun için tur seçenekleri; karışık gece dokümandaki 10/20/30. */
const SINGLE_ROUNDS = [1, 3, 5, 10] as const;
const DEFAULT_SINGLE_ROUNDS = 3;

const BOUND_X = 17;
const BOUND_Z0 = -9;
const BOUND_Z1 = 11;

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

/** Büyük ekran lobisi: 3D karlı meydan + QR/ayar paneli. */
export class Lobby {
  readonly scene = nightScene();
  readonly camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.5, 400);
  private walkers = new Map<string, Walker>();
  private snow = new Snowfall(1400, 45, 30);
  private bulbs!: THREE.InstancedMesh;
  private twinkle = 0;
  private root: HTMLElement;
  private els: {
    qr: HTMLImageElement; addr: HTMLElement; ip: HTMLSelectElement; choice: HTMLElement;
    hub: HTMLElement; list: HTMLElement; count: HTMLElement;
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
  private stopTicker: (() => void) | null = null;

  constructor(private app: HostApp) {
    this.camera.position.set(0, 13, 25);
    this.camera.lookAt(0, 2, -1);
    this.buildScene();
    this.root = document.createElement('div');
    this.root.className = 'lobby';
    this.root.innerHTML = `
      <div class="panel">
        <h1>Yılbaşı<br><span>Partisi</span> 🎄</h1>
        <p class="sub">Telefonunla QR'ı okut, kumandan o.</p>
        <div class="qr"><img alt="QR"></div>
        <div class="addr"></div>
        <div class="row"><label>Telefonlar bağlanamıyorsa başka adres dene:</label><select class="ip"></select></div>
        <div class="choice"></div>
      </div>
      <div class="hub"></div>
      <div class="panel"><div class="count"></div><ul class="plist"></ul></div>`;
    const q = <T extends Element>(sel: string) => this.root.querySelector(sel) as T;
    this.els = {
      qr: q('.qr img'), addr: q('.addr'), ip: q('.ip'), choice: q('.choice'),
      hub: q('.hub'), list: q('.plist'), count: q('.count'),
    };
    this.els.ip.onchange = () => {
      this.ip = this.els.ip.value;
      store.set('yp_ip', this.ip);
      this.renderAddress();
    };
    this.renderChoice();
  }

  // ------------------------------------------------------------ oyun seçimi (hub)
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
    if (this.customPicking) return this.renderCustomPicker();
    const c = this.choice;
    this.root.classList.toggle('picked', !!c);
    // Orta: oyun kartları
    this.els.hub.innerHTML = '';
    if (!c) {
      const title = document.createElement('h2');
      title.textContent = 'Ne oynuyoruz?';
      this.els.hub.append(title);
      const mixed = this.card('🎲', 'Karışık Gece', `${MINI_GAMES.length} oyun karışık sırayla, puanlar birikir. Asıl parti modu.`, ['10 · 20 · 30 tur'], () => this.setChoice({ kind: 'mixed' }));
      mixed.classList.add('wide');
      const custom = this.card('🧩', 'Özel Seçim', 'Hangi oyunların oynanacağını ve sırasını sen belirle.', ['Kendi sıran'], () => {
        this.customItems = [];
        this.editingIndex = null;
        this.customPicking = true;
        this.app.sfx.pickup();
        this.renderChoice();
      });
      custom.classList.add('wide');
      this.els.hub.append(mixed, custom);
      const groups: [string, 'action' | 'quick' | 'social'][] = [['🎁 Sosyal', 'social'], ['⚡ Kısa oyunlar', 'quick'], ['🏃 Aksiyon', 'action']];
      for (const [label, kind] of groups) {
        const h = document.createElement('div');
        h.className = 'cgroup';
        h.textContent = label;
        const grid = document.createElement('div');
        grid.className = 'cards';
        for (const g of MINI_GAMES.filter((x) => x.kind === kind)) {
          grid.append(this.card(g.icon, g.title, g.rule, g.tags, () => this.setChoice({ kind: 'single', id: g.id })));
        }
        this.els.hub.append(h, grid);
      }
    }
    // Sol: seçilen oyunun ayarları
    const box = this.els.choice;
    box.innerHTML = '';
    if (!c) {
      box.innerHTML = '<div class="pick-hint">👉 Ortadan bir oyun seç</div>';
      return;
    }
    const meta = c.kind === 'single' ? gameById(c.id) : null;
    const head = document.createElement('div');
    head.className = 'chosen';
    head.innerHTML = `<span class="ic">${meta?.icon ?? (c.kind === 'custom' ? '🧩' : '🎲')}</span><div><b></b><small></small></div>`;
    head.querySelector('b')!.textContent = meta?.title ?? (c.kind === 'custom' ? 'Özel Seçim' : 'Karışık Gece');
    head.querySelector('small')!.textContent = meta?.rule
      ?? (c.kind === 'custom' ? c.items.map((it) => `${gameById(it.id)?.title ?? it.id}${it.rounds > 1 ? ` ×${it.rounds}` : ''}`).join(' → ') : 'Tüm oyunlar sırayla');
    const back = document.createElement('button');
    back.className = 'back';
    back.textContent = c.kind === 'custom' ? '← Sırayı düzenle' : '← Oyun değiştir';
    back.onclick = () => {
      if (c.kind === 'custom') {
        this.customItems = c.items.map((it) => ({ ...it }));
        this.editingIndex = null;
        this.customPicking = true;
        this.renderChoice();
      } else {
        this.setChoice(null);
      }
    };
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
        b.innerHTML = `${r}<small>~${Math.max(2, Math.round(r * 2.5))} dk</small>`;
        b.classList.toggle('on', r === this.rounds);
        b.onclick = () => {
          if (c.kind === 'mixed') {
            this.roundsMixed = r;
            store.set('yp_rounds', String(r));
          } else {
            this.roundsSingle = r;
            store.set('yp_rounds_single', String(r));
          }
          this.renderChoice();
        };
        seg.append(b);
      }
      row.append(seg);
      box.append(row);
      if (c.kind === 'single' && c.id === 'expensive-car') box.append(this.carThemeRow(() => this.renderChoice()));
    }
    const start = document.createElement('button');
    start.className = 'startbtn';
    start.onclick = () => {
      if (this.canStart()) this.app.startGame(this.rounds, this.gameIds(), c.kind === 'custom');
    };
    box.append(start);
    this.updateStart();
  }

  // ------------------------------------------------------------ özel seçim kurulumu
  private renderCustomPicker() {
    this.root.classList.add('picked');
    this.els.hub.innerHTML = '';
    const editing = this.editingIndex !== null ? this.customItems[this.editingIndex] : undefined;
    if (editing) this.renderCustomItemSettings(editing);
    else this.renderCustomGrid();
    this.renderCustomOrderPanel();
  }

  /** hub: tüm oyunlar, tıklanınca sıraya eklenir */
  private renderCustomGrid() {
    const title = document.createElement('h2');
    title.textContent = 'Hangi oyunlar, hangi sırayla?';
    this.els.hub.append(title);
    const hint = document.createElement('p');
    hint.className = 'cgroup';
    hint.style.textTransform = 'none';
    hint.style.letterSpacing = 'normal';
    hint.textContent = 'Bir karta tıkla, sıraya eklensin (aynı oyunu birden fazla kez de ekleyebilirsin)';
    this.els.hub.append(hint);
    const grid = document.createElement('div');
    grid.className = 'cards';
    for (const g of MINI_GAMES) {
      grid.append(this.card(g.icon, g.title, g.rule, g.tags, () => {
        this.customItems.push({ id: g.id, rounds: 1 });
        this.editingIndex = this.customItems.length - 1;
        this.app.sfx.pickup();
        this.renderChoice();
      }));
    }
    this.els.hub.append(grid);
  }

  /** hub: sıradaki tek bir oyunun kaç tur oynanacağı */
  private renderCustomItemSettings(item: CustomItem) {
    const g = gameById(item.id);
    const i = this.editingIndex!;
    const head = document.createElement('div');
    head.className = 'chosen';
    head.innerHTML = `<span class="ic">${g?.icon ?? '❓'}</span><div><b></b><small></small></div>`;
    head.querySelector('b')!.textContent = `${i + 1}. ${g?.title ?? item.id}`;
    head.querySelector('small')!.textContent = g?.rule ?? '';
    head.style.margin = '0 0 1rem';
    this.els.hub.append(head);
    const row = document.createElement('div');
    row.className = 'row';
    row.innerHTML = '<label>Bu oyun kaç tur oynansın?</label>';
    const seg = document.createElement('div');
    seg.className = 'seg';
    for (const r of SINGLE_ROUNDS) {
      const b = document.createElement('button');
      b.innerHTML = `${r}<small>~${Math.max(2, Math.round(r * 2.5))} dk</small>`;
      b.classList.toggle('on', r === item.rounds);
      b.onclick = () => {
        item.rounds = r;
        this.renderChoice();
      };
      seg.append(b);
    }
    row.append(seg);
    this.els.hub.append(row);
    if (item.id === 'expensive-car') this.els.hub.append(this.carThemeRow(() => this.renderChoice(), true));
    const exit = document.createElement('button');
    exit.className = 'back';
    exit.textContent = '← Çıkış (listeye dön)';
    exit.onclick = () => {
      this.editingIndex = null;
      this.renderChoice();
    };
    this.els.hub.append(exit);
  }

  /**
   * Pahalı Araba pisti (Faz C, kullanıcı isteği: "mapi değiştirmemiz lazım ki test edelim").
   * Rastgele: her yarışta tohumdan. Ayar bütün Pahalı Araba yarışları için geçerli, saklanır.
   */
  private carThemeRow(rerender: () => void, note = false): HTMLElement {
    const cur = store.get(THEME_STORE_KEY);
    const now = isThemeId(cur) ? cur : 'rastgele';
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
      box.innerHTML += '<div class="pick-hint" style="font-size:.9rem">👉 Ortadan oyun ekle</div>';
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
          this.editingIndex = i;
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
        btns.append(mk('✕', 'Listeden çıkar', () => {
          this.customItems.splice(i, 1);
          if (this.editingIndex !== null) this.editingIndex = null;
          this.renderChoice();
        }));
        row.append(btns);
        list.append(row);
      });
      box.append(list);
    }
    const back = document.createElement('button');
    back.className = 'back';
    back.textContent = '← Vazgeç';
    back.onclick = () => {
      this.customPicking = false;
      this.editingIndex = null;
      if (this.choice?.kind !== 'custom') this.choice = null;
      this.renderChoice();
    };
    const go = document.createElement('button');
    go.className = 'startbtn';
    go.disabled = !this.customItems.length;
    go.textContent = this.customItems.length ? `✓ Onayla (${this.customItems.length} oyun)` : 'En az 1 oyun ekle';
    go.onclick = () => {
      if (!this.customItems.length) return;
      this.choice = { kind: 'custom', items: this.customItems.map((it) => ({ ...it })) };
      this.customPicking = false;
      this.editingIndex = null;
      this.app.sfx.pickup();
      this.renderChoice();
    };
    box.append(back, go);
  }

  private card(icon: string, title: string, rule: string, tags: string[], onClick: () => void): HTMLElement {
    const el = document.createElement('button');
    el.className = 'gcard';
    el.innerHTML = '<span class="ic"></span><b></b><small></small><span class="tags"></span>';
    el.querySelector('.ic')!.textContent = icon;
    el.querySelector('b')!.textContent = title;
    el.querySelector('small')!.textContent = rule;
    el.querySelector('.tags')!.innerHTML = tags.map((t) => `<i>${t}</i>`).join('');
    el.onclick = onClick;
    return el;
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
    btn.textContent = can ? `▶ Başlat (${this.rounds} tur)` : `En az ${MIN_PLAYERS} kişi gerekli (${connected}/${MIN_PLAYERS})`;
  }

  show() {
    document.getElementById('overlay')!.append(this.root);
    this.app.stage.show(this);
    this.stopTicker ??= this.app.stage.addTicker((dt) => this.update(dt));
    this.setPlayers(this.app.players());
  }

  hide() {
    this.root.remove();
    this.stopTicker?.();
    this.stopTicker = null;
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

  setPlayers(players: PlayerInfo[]) {
    this.els.count.innerHTML = `Oyuncular <b>${players.length}</b>/${MAX_PLAYERS}`;
    this.updateStart();
    this.els.list.innerHTML = '';
    if (!players.length) {
      const li = document.createElement('li');
      li.style.cssText = 'opacity:.5;font-weight:600';
      li.textContent = 'Henüz kimse yok. QR\'ı okutun!';
      this.els.list.append(li);
    }
    for (const p of players) {
      const li = document.createElement('li');
      li.className = p.connected ? '' : 'off';
      const color = PLAYER_COLORS[p.colorIndex]?.hex ?? '#888';
      const sw = document.createElement('span');
      sw.className = 'sw';
      sw.style.background = color;
      sw.style.color = color;
      const nm = document.createElement('span');
      nm.className = 'nm';
      nm.textContent = p.name;
      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = !p.connected ? 'bağlantı yok' : p.ready ? '✅ hazır' : HAT_NAMES[p.hat] ?? '';
      li.append(sw, nm, tag);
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
        const x = (Math.random() - 0.5) * 20;
        const z = Math.random() * 10 - 3;
        w = { char, x, z, y: 14, vy: 0, face: 0, speed: 0, input: null, prevJump: false, wander: { x, z, t: 0 } };
        this.walkers.set(p.id, w);
        this.scene.add(char.root);
        this.app.sfx.join();
      }
      w.char.setInfo(p);
      w.char.setConnected(p.connected);
    }
  }

  onInput(id: string, input: PlayerInput) {
    const w = this.walkers.get(id);
    if (w) w.input = input;
  }

  update(dt: number) {
    this.snow.update(dt, this.camera.position);
    this.twinkle -= dt;
    if (this.twinkle <= 0 && this.bulbs) {
      this.twinkle = 0.35;
      const c = new THREE.Color();
      const colors = ['#ff3fa4', '#23d5ff', '#ffd84a', '#5dff8a', '#ffffff'];
      for (let i = 0; i < this.bulbs.count; i++) {
        if (Math.random() < 0.3) this.bulbs.setColorAt(i, c.set(colors[Math.floor(Math.random() * colors.length)]!));
      }
      if (this.bulbs.instanceColor) this.bulbs.instanceColor.needsUpdate = true;
    }
    const players = new Map(this.app.players().map((p) => [p.id, p]));
    for (const [id, w] of this.walkers) {
      const info = players.get(id);
      let mx = 0;
      let mz = 0;
      let jump = false;
      if (info?.fake) {
        // geliştirme: sahte oyuncular rastgele dolaşır
        w.wander.t -= dt;
        if (w.wander.t <= 0) {
          w.wander = { x: (Math.random() - 0.5) * 2 * BOUND_X, z: BOUND_Z0 + Math.random() * (BOUND_Z1 - BOUND_Z0), t: 2 + Math.random() * 4 };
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
      const speed = 9;
      w.x = Math.max(-BOUND_X, Math.min(BOUND_X, w.x + mx * speed * dt));
      w.z = Math.max(BOUND_Z0, Math.min(BOUND_Z1, w.z + mz * speed * dt));
      const mag = Math.min(1, Math.hypot(mx, mz));
      if (mag > 0.05) {
        const target = Math.atan2(mx, mz);
        let diff = target - w.face;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        w.face += diff * Math.min(1, dt * 12);
      }
      if (jump && w.y <= 0.001) {
        w.vy = 9;
        if (!info?.fake) this.app.sfx.jump();
      }
      w.vy -= 26 * dt;
      w.y = Math.max(0, w.y + w.vy * dt);
      if (w.y === 0) w.vy = 0;
      w.char.root.position.set(w.x, w.y, w.z);
      w.char.root.rotation.y = w.face;
      w.char.animate(dt, mag, w.y > 0.01);
    }
  }

  private buildScene() {
    const rng = makeRng(2026);
    this.scene.add(ground(400));
    this.scene.add(this.snow.points);
    // Noel ağacı
    const tree = new THREE.Group();
    const green = new THREE.MeshLambertMaterial({ color: '#17603f', flatShading: true });
    [[6, 6, 3], [4.8, 5, 6.2], [3.4, 4, 9]].forEach(([r, h, y]) => {
      const c = new THREE.Mesh(new THREE.ConeGeometry(r, h, 9), green);
      c.position.y = y!;
      tree.add(c);
    });
    const star = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9, 0), new THREE.MeshBasicMaterial({ color: '#ffd84a' }));
    star.position.y = 11.6;
    tree.add(star);
    const bulbGeo = new THREE.SphereGeometry(0.25, 8, 6);
    this.bulbs = new THREE.InstancedMesh(bulbGeo, new THREE.MeshBasicMaterial({ color: '#ffffff' }), 60);
    const m = new THREE.Matrix4();
    for (let i = 0; i < 60; i++) {
      const y = 1 + Math.random() * 9.5;
      const r = (11 - y) * 0.55 + 0.3;
      const a = Math.random() * Math.PI * 2;
      m.makeTranslation(Math.cos(a) * r, y, Math.sin(a) * r);
      this.bulbs.setMatrixAt(i, m);
      this.bulbs.setColorAt(i, new THREE.Color('#ffd84a'));
    }
    tree.add(this.bulbs);
    tree.position.set(0, 0, -16);
    this.scene.add(tree);
    // Çevredeki binalar
    const specs = [];
    for (let i = 0; i < 26; i++) {
      const a = Math.PI * (0.9 + (i / 25) * 1.2);
      const d = rng.range(42, 60);
      specs.push({ x: Math.cos(a) * d, z: Math.sin(a) * d + 6, w: rng.range(8, 14), d: rng.range(8, 14), h: rng.range(12, 40), rot: -a });
    }
    this.scene.add(buildings(specs, rng));
    const tspecs = [];
    for (let i = 0; i < 30; i++) {
      const a = Math.PI * (0.85 + Math.random() * 1.3);
      const d = rng.range(26, 36);
      tspecs.push({ x: Math.cos(a) * d, z: Math.sin(a) * d + 6, s: rng.range(0.8, 1.6) });
    }
    this.scene.add(trees(tspecs));
  }
}
