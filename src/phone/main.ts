import './style.css';
import { avatarSvg } from '../shared/avatar';
import { markHtml } from '../shared/mark';
import { EMOJIS, HAT_NAMES, HOLD_TEXT, NAME_MAX_LENGTH, PLAYER_COLORS } from '../shared/constants';
import type { AdminCommand, ControlLayout, Phase, PhoneView, PlayerInfo, PlayerInput } from '../shared/protocol';
import { preloadArena } from './arena';
import { mountControls, type Controls } from './controls';
import { PhoneNet, type NetStatus } from './net';
import { PhotoUploader, mountPhotoPanel } from './photos';

const app = document.getElementById('app')!;
const net = new PhoneNet();

let players: PlayerInfo[] = [];
let phase: Phase = 'lobby';
let view: PhoneView | null = null;
let controls: Controls | null = null;
let seq = 0;
let renderedKey = '';
let nameTimer = 0;

const LOBBY_LAYOUT: ControlLayout = {
  stick: true,
  buttons: [{ id: 'jump', label: 'ZIPLA', side: 'right', color: '#ff6fb5' }],
};

const me = () => players.find((p) => p.id === net.playerId);
const admin = () => players.find((p) => p.admin);
const isAdmin = () => !!me()?.admin;
const command = (c: AdminCommand) => net.send({ type: 'admin', command: c });
const photos = new PhotoUploader(() => (net.playerId && net.key ? { id: net.playerId, key: net.key } : null));
/** Foto adımındaki gömülü panel ya da sonradan eklemek için açılan pencere */
let photoPanel: { destroy(): void } | null = null;
let photoModal: { destroy(): void; el: HTMLElement } | null = null;
const sendInput = (state: PlayerInput) => net.send({ type: 'input', seq: ++seq, state });

// iOS çift dokunma yakınlaştırmasını ve hareketle yakınlaştırmayı engelle.
document.addEventListener('gesturestart', (e) => e.preventDefault());
let lastTouch = 0;
document.addEventListener('touchend', (e) => {
  const now = Date.now();
  if (now - lastTouch < 300 && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) e.preventDefault();
  lastTouch = now;
}, { passive: false });

net.onStatus = (s) => {
  renderOverlay(s);
  if (s === 'full' || s === 'replaced' || s === 'kicked') render(true);
  syncPhotoFab();
};
net.onMessage = (msg) => {
  switch (msg.type) {
    case 'welcome':
    case 'pong':
      break;
    case 'rejected':
      rejectedMessage = msg.message;
      break;
    case 'players': {
      players = msg.players;
      const phaseChanged = phase !== msg.phase;
      phase = msg.phase;
      playerList?.paint();
      if (phaseChanged) render(true);
      else if (phase === 'lobby' && !view) updateLobby();
      else {
        updateBar();
        syncAdmin();
      }
      break;
    }
    case 'view':
      view = msg.view;
      render(true);
      syncPhotoFab();
      break;
    case 'stream':
      controls?.stream?.(msg.data);
      break;
    case 'photos':
      photos.setState({ open: msg.open, max: msg.max, mine: msg.mine });
      syncPhotoFab();
      break;
  }
};
photos.onChange(() => syncPhotoFab());

/** İki dokunuş isteyen düğmeler: ilkinden sonra bu ana kadar ikincisi beklenir (kart arada yeniden çizilebilir) */
const armedUntil: Partial<Record<AdminCommand, number>> = {};

function twoTap(cls: string, text: string, sure: string, c: AdminCommand) {
  const b = el('button', cls);
  const paint = () => {
    const armed = Date.now() < (armedUntil[c] ?? 0);
    b.textContent = armed ? sure : text;
    b.classList.toggle('emin', armed);
  };
  b.onclick = () => {
    if (Date.now() < (armedUntil[c] ?? 0)) {
      armedUntil[c] = 0;
      paint();
      return command(c);
    }
    armedUntil[c] = Date.now() + 3000;
    paint();
    setTimeout(paint, 3050);
  };
  paint();
  return b;
}
const leaveButton = () => twoTap('admin-leave', 'Lobiye dön', 'Emin misin? Bir daha dokun', 'lobby');

/**
 * Yöneticinin geceyi bilgisayara dokunmadan yürütmesi için: klip, tablo ve özet ekranlarında üstte "Geç",
 * foto adımında ve tanıtımda "Lobiye dön", tanıtımda kendisi hazır olunca "Beklemeden başla", kürsüde yeni oyun düğmeleri. Oyun sürerken düğmesi yoktur: süren oyunu kesemez.
 */
function syncAdmin() {
  document.querySelectorAll('.admin-only').forEach((e) => e.remove());
  if (!isAdmin() || !view || phase === 'lobby') return;
  const button = (cls: string, text: string, c: AdminCommand) => {
    const b = el('button', `admin-only ${cls}`, text);
    b.onclick = () => command(c);
    return b;
  };
  if (view.screen === 'final' && view.over) {
    const row = el('div', 'admin-only admin-end');
    row.append(button('primary', 'Tekrar oyna', 'again'), button('primary ikinci', 'Başka oyun seç', 'menu'));
    app.append(row);
  } else if (view.screen === 'controls') {
    const card = document.querySelector('.intro-card');
    if (card) {
      const row = el('div', 'admin-only admin-intro');
      row.append(leaveButton());
      if (view.ready?.me && view.ready.n < view.ready.total) row.append(button('admin-go', 'Beklemeden başla', 'next'));
      card.append(row);
    }
  } else if (view.screen === 'spectate') {
    if (view.intro) {
      const row = el('div', 'admin-only admin-intro');
      row.append(leaveButton(), button('admin-go', 'Beklemeden başla', 'next'));
      document.querySelector('.big-center')?.append(row);
    }
  } else if (view.screen === 'photos') {
    const row = el('div', 'admin-only admin-intro');
    row.append(leaveButton());
    document.querySelector('.photo-panel.step')?.append(row);
  } else {
    document.getElementById('bar')?.append(button('admin-skip', 'Geç', 'next'));
  }
}

/** Yöneticinin oyuncu listesi (yalnız lobide): yöneticiliği devret ya da birini çıkar */
let playerList: { el: HTMLElement; paint(): void } | null = null;

function closePlayerList() {
  playerList?.el.remove();
  playerList = null;
}

function openPlayerList() {
  closePlayerList();
  const wrap = el('div', 'photo-modal kisiler');
  const list = el('div', 'kisi-list');
  const back = el('button', 'pp-done ghost', 'Kapat');
  back.onclick = closePlayerList;
  wrap.append(el('h1', undefined, 'Oyuncular'), el('p', undefined, 'Oyuncu çıkarmak yalnız burada, oyunlar başlamadan önce olur.'), list, back);
  /** "Çıkar"a bir kez dokunulan oyuncu: ikinci dokunuş çıkarır */
  let armed = '';
  let timer = 0;
  let shown = '';
  const paint = () => {
    if (!isAdmin() || phase !== 'lobby') return closePlayerList();
    const others = players.filter((p) => p.id !== net.playerId);
    // Başkasının ufak değişikliğinde düğme parmağın altından sökülüp takılmasın
    const key = JSON.stringify([armed, others.map((p) => [p.id, p.name, p.colorIndex, p.hat, p.connected])]);
    if (key === shown) return;
    shown = key;
    list.replaceChildren(...others.map((p) => {
      const row = el('div', `kisi${p.connected ? '' : ' off'}`);
      row.innerHTML = avatarSvg(p);
      row.append(el('span', undefined, p.name));
      // Onay beklerken yalnız isim ve "Emin misin?": kimi çıkardığı tam okunsun
      if (p.connected && !p.fake && armed !== p.id) {
        const pass = el('button', undefined, 'Yönetici yap');
        pass.onclick = () => {
          net.send({ type: 'set_admin', playerId: p.id });
          closePlayerList();
        };
        row.append(pass);
      }
      const kick = el('button', `cikar${armed === p.id ? ' emin' : ''}`, armed === p.id ? 'Emin misin?' : 'Çıkar');
      kick.onclick = () => {
        clearTimeout(timer);
        if (armed === p.id) {
          armed = '';
          net.send({ type: 'kick', playerId: p.id });
        } else {
          armed = p.id;
          timer = window.setTimeout(() => { armed = ''; paint(); }, 3000);
        }
        paint();
      };
      row.append(kick);
      return row;
    }));
    if (!others.length) list.append(el('p', undefined, 'Henüz başka oyuncu yok.'));
  };
  playerList = { el: wrap, paint };
  document.body.append(wrap);
  paint();
}

/** Bekleme/izleme ekranlarında "📸 Foto ekle (n/10)": foto yükleme açıkken (Wrapped'e kadar) */
function syncPhotoFab() {
  const canShow = photos.state.open && net.status === 'online' && !!view && ['wait', 'watch', 'result', 'spectate'].includes(view.screen);
  let fab = document.getElementById('photo-fab');
  if (!canShow) {
    fab?.remove();
    if (photoModal && (!photos.state.open || (view && (view.screen === 'controls' || view.screen === 'photos')))) closePhotoModal();
    return;
  }
  if (!fab) {
    fab = el('button', 'photo-fab');
    fab.id = 'photo-fab';
    fab.onclick = openPhotoModal;
    document.body.append(fab);
  }
  fab.textContent = `📸 Foto ekle (${photos.count}/${photos.state.max})`;
}

function openPhotoModal() {
  if (photoModal) return;
  const wrap = el('div', 'photo-modal');
  document.body.append(wrap);
  const panel = mountPhotoPanel(wrap, photos, { mode: 'modal', onClose: closePhotoModal });
  photoModal = { el: wrap, destroy: () => { panel.destroy(); wrap.remove(); } };
}

function closePhotoModal() {
  photoModal?.destroy();
  photoModal = null;
}

let rejectedMessage = 'Oda dolu.';

function clear() {
  controls?.destroy();
  controls = null;
  photoPanel?.destroy();
  photoPanel = null;
  app.innerHTML = '';
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function bar(): HTMLElement {
  const b = el('div', 'bar');
  b.id = 'bar';
  b.append(el('div', 'avatar'), el('div', 'who'), el('div', 'dot'));
  return b;
}

function updateBar() {
  const p = me();
  const b = document.getElementById('bar');
  if (!b || !p) return;
  // Yalnız değişince: oyun sırasında her 'players' mesajında SVG'yi yeniden kurma
  const look = `${p.colorIndex}|${p.hat}`;
  const av = b.querySelector('.avatar') as HTMLElement;
  if (av.dataset.look !== look) {
    av.dataset.look = look;
    av.innerHTML = avatarSvg(p);
  }
  (b.querySelector('.who') as HTMLElement).textContent = p.name;
  b.querySelector('.dot')!.classList.toggle('off', net.status !== 'online');
}

let controlsKey = '';
/** Ekrandaki düzende geri çevrilen cevap sayısı */
let refused = 0;

type ControlsScreen = Extract<PhoneView, { screen: 'controls' }>;

/** Tarayıcının üst çubuğu ve alt güvenli alan sayfa zeminiyle aynı renk */
function paintBrowserBar() {
  const c = document.createElement('canvas');
  c.width = c.height = 1;
  const g = c.getContext('2d')!;
  g.fillStyle = getComputedStyle(document.body).backgroundColor;
  g.fillRect(0, 0, 1, 1);
  const [r, gr, b] = g.getImageData(0, 0, 1, 1).data;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', `rgb(${r}, ${gr}, ${b})`);
}

/** Geceye sonradan katılan isim ekranını görmez: adı hâlâ "Oyuncu 9" ise yazabilsin */
function nameField(): HTMLElement | null {
  if (!/^Oyuncu \d+$/.test(me()?.name ?? '')) return null;
  const box = el('label', 'name-box gec-isim');
  const input = el('input', 'name-input');
  input.maxLength = NAME_MAX_LENGTH;
  input.autocomplete = 'off';
  input.enterKeyHint = 'done';
  input.placeholder = me()!.name;
  input.onchange = () => {
    const name = input.value.trim();
    if (name) net.send({ type: 'profile', name });
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') input.blur();
  });
  box.append(el('span', undefined, 'İsmini yaz'), input);
  return box;
}

/** Tanıtım kartı: ne yapacağın + kocaman "Hazırım". Kontrollerin üstünü örter; oyun başlayınca kalkar. */
function setIntroCard(full: HTMLElement, v: ControlsScreen) {
  let card = full.querySelector<HTMLElement>('.intro-card');
  if (!v.practice || !v.ready) {
    card?.remove();
    return syncAdmin();
  }
  if (!card) {
    card = el('div', 'intro-card');
    const list = el('ul');
    for (const line of v.legend ?? []) {
      const li = el('li');
      li.innerHTML = markHtml(line);
      list.append(li);
    }
    const name = nameField();
    if (name) {
      const li = el('li');
      li.append(name);
      list.prepend(li);
    }
    const btn = el('button', 'ready-btn');
    btn.append(el('span'), el('small'));
    btn.onclick = () => {
      net.send({ type: 'intro_ready' });
      btn.disabled = true;
    };
    card.append(el('h1', undefined, v.title));
    if (v.hold) {
      const hold = el('div', `hold ${v.hold}`);
      hold.append(el('i'), el('span', undefined, HOLD_TEXT[v.hold]));
      card.append(hold);
    }
    card.append(list, btn);
    full.append(card);
  }
  const { me: mine, n, total } = v.ready;
  const btn = card.querySelector<HTMLButtonElement>('.ready-btn')!;
  if (mine) btn.disabled = true;
  btn.firstElementChild!.textContent = !mine ? 'Hazırım' : n >= total ? 'Başlıyor' : 'Hazırsın';
  btn.lastElementChild!.textContent = `${n}/${total} kişi hazır${v.ready.soon && n < total ? ' · birazdan başlıyor' : ''}`;
  syncAdmin();
}

/** Kırmızı alarm: ekranın tamamı yanar, telefon titrer; kontroller yerinde kalır (parmak kopmaz) */
function setAlarm(full: HTMLElement, text: string | undefined) {
  let box = full.querySelector<HTMLElement>('.alarm');
  if (!text) return box?.remove();
  if (!box) {
    box = el('div', 'alarm');
    full.prepend(box);
    navigator.vibrate?.([90, 60, 160]);
  }
  box.textContent = text;
}

function render(force = false): void {
  // Yalnızca ipucu ya da deneme rozeti değiştiyse kontrolleri yeniden kurma (kaydırıcı/parmak takibi bozulmasın;
  // 3B arena tanıtımdan oyuna geçerken baştan kurulmasın)
  if (view && view.screen === 'controls' && phase !== 'lobby' && net.status === 'online') {
    const k = JSON.stringify({ t: view.title, l: view.layout });
    const hint = document.getElementById('hint');
    const no = view.refused ?? 0;
    const cleared = no > refused;
    refused = no;
    if (k === controlsKey && hint && controls) {
      if (cleared) controls.clearText?.();
      hint.textContent = view.hint ?? '';
      setAlarm(hint.closest<HTMLElement>('.full')!, view.alarm);
      setIntroCard(hint.closest<HTMLElement>('.full')!, view);
      renderedKey = JSON.stringify(view);
      return;
    }
    controlsKey = k;
  } else controlsKey = '';
  const key = net.status === 'full' || net.status === 'replaced' || net.status === 'kicked' ? net.status : phase === 'lobby' && !view ? 'lobby' : JSON.stringify(view);
  if (!force && key === renderedKey) return;
  renderedKey = key;
  clear();
  app.classList.toggle('controls-screen', !!view && view.screen === 'controls' && !(phase === 'lobby' && !view));
  // Zemin, TV'deki oyunun rengi; <html>'de durur ki güvenli alan ve tarayıcı çubuğu da aynı renk olsun
  document.documentElement.dataset.game = view?.screen === 'controls' && view.game && phase !== 'lobby' ? view.game : '';
  paintBrowserBar();
  if (net.status === 'kicked') return renderMessage('👋', 'Oyundan çıkarıldın', 'Yönetici seni oyundan çıkardı. Yanlışlıkla olduysa yeniden katılabilirsin.', 'Yeniden katıl');
  if (net.status === 'full') return renderMessage('🚪', 'Oda dolu', rejectedMessage, 'Tekrar dene');
  if (net.status === 'replaced') {
    return renderMessage('📱', 'Başka sekmede açıldı', 'Bu oyuncu başka bir sekmede ya da tarayıcıda açık.', 'Burada devam et');
  }
  if (phase === 'lobby' && !view) return renderLobby();
  if (!view) return renderMessage('', 'Bekle', 'Ekran hazırlanıyor…');
  app.append(bar());
  switch (view.screen) {
    case 'wait':
      appendCenter('', view.title, view.message);
      break;
    case 'watch': {
      app.classList.add('watch');
      appendCenter('', 'Ekrana bak!', 'Telefonu bırak, olay büyük ekranda.');
      break;
    }
    case 'controls': {
      const full = el('div', 'full');
      const head = el('div', 'head');
      head.append(el('h1', undefined, view.title));
      const hint = el('p', 'hint', view.hint ?? '');
      hint.id = 'hint';
      head.append(hint);
      const wrap = el('div', 'pad-wrap');
      wrap.style.flex = '1';
      full.append(head, wrap);
      app.append(full);
      controls = mountControls(wrap, view.layout, sendInput, net.playerId);
      setAlarm(full, view.alarm);
      setIntroCard(full, view);
      break;
    }
    case 'photos': {
      app.classList.remove('watch');
      const box = el('div', 'scroll');
      app.append(box);
      photoPanel = mountPhotoPanel(box, photos, { mode: 'step', onDone: () => net.send({ type: 'photos_done' }) });
      break;
    }
    case 'spectate': {
      const c = appendCenter('', view.title, view.message ?? 'Ekrana tepki gönder:');
      const name = nameField();
      if (name) c.append(name);
      const row = el('div', 'emoji-row');
      for (const e of EMOJIS) {
        const b = el('button', undefined, e);
        b.onclick = () => net.send({ type: 'emoji', emoji: e });
        row.append(b);
      }
      c.append(row);
      break;
    }
    case 'press': {
      app.classList.remove('watch');
      const c = el('div', 'press-screen');
      if (view.kicker) c.append(el('div', 'kicker', view.kicker));
      c.append(el('h1', undefined, view.title));
      if (view.options) {
        if (view.small) c.append(el('p', undefined, view.small));
        const list = el('div', 'picks');
        for (const o of view.options) {
          const b = el('button', 'pick', o.label);
          b.dataset.game = o.id;
          b.append(el('small', undefined, o.note));
          b.onclick = () => {
            net.send({ type: 'press', choice: o.id });
            navigator.vibrate?.(25);
            for (const x of list.querySelectorAll('button')) x.disabled = true;
            b.classList.add('secildi');
          };
          list.append(b);
        }
        c.append(list);
      } else {
        const b = el('button', 'ready-btn', view.button);
        if (view.small) b.append(el('small', undefined, view.small));
        const { once } = view;
        b.onclick = () => {
          net.send({ type: 'press' });
          navigator.vibrate?.(25);
          if (once) b.disabled = true;
        };
        c.append(b);
      }
      app.append(c);
      break;
    }
    case 'result': {
      const c = appendMe(view.title, view.place === 1);
      c.querySelector('h1')!.before(el('div', 'kicker', view.kicker));
      if (view.place !== null) c.append(placeRow(view.place, view.big, view.small));
      break;
    }
    case 'final': {
      if (view.lines?.length) {
        // Kişisel Wrapped: satırlar sırayla gelir
        app.classList.remove('watch');
        const box = el('div', 'pwrapped');
        box.append(el('div', 'pw-k', 'Dalavere · 2026'), el('h1', undefined, view.title));
        view.lines.forEach((line, k) => {
          const card = el('div', 'pw-card', line);
          card.style.animationDelay = `${0.3 + k * 0.35}s`;
          box.append(card);
        });
        app.append(box);
        break;
      }
      const c = appendMe(view.title, view.place <= 3);
      c.append(placeRow(view.place, String(view.total), 'puan'));
      break;
    }
  }
  updateBar();
  syncPhotoFab();
  syncAdmin();
}

function appendCenter(emoji: string, title: string, text?: string): HTMLElement {
  app.classList.remove('watch');
  const c = el('div', 'big-center');
  if (emoji) c.append(el('div', 'emoji', emoji));
  c.append(el('h1', undefined, title));
  if (text) c.append(el('p', undefined, text));
  app.append(c);
  return c;
}

/** Ortada oyuncunun kendisi + başlık */
function appendMe(title: string, happy: boolean): HTMLElement {
  app.classList.remove('watch');
  const c = el('div', 'big-center');
  const a = el('div', `me${happy ? ' happy' : ''}`);
  a.innerHTML = avatarSvg(me());
  c.append(a, el('h1', undefined, title));
  app.append(c);
  return c;
}

/** Yan yana iki sayı: sıra ve puan */
function placeRow(place: number, big: string, small: string): HTMLElement {
  const t = el('div', 'place');
  const l = el('div');
  l.append(el('b', undefined, `${place}.`), el('span', undefined, 'sıra'));
  const r = el('div');
  r.append(el('b', undefined, big), el('span', undefined, small));
  t.append(l, r);
  return t;
}

function renderMessage(emoji: string, title: string, text: string, button?: string) {
  app.classList.remove('watch');
  const c = appendCenter(emoji, title, text);
  if (button) {
    const b = el('button', 'primary', button);
    b.onclick = () => net.connectNow();
    c.append(b);
  }
}

// ---------------- Lobi ----------------
/** Hazırım dedikten sonra telefon kumanda olur: meydanda yürü, yönetici tezgâhların önünde durarak oyunu seçer */
function renderWalk() {
  const full = el('div', 'full walk');
  const head = el('div', 'head');
  head.append(el('h1'), el('p'));
  const wrap = el('div', 'pad-wrap');
  wrap.style.flex = '1';
  const foot = el('div', 'walk-foot');
  const edit = el('button', undefined, 'Görünümümü değiştir');
  edit.onclick = () => net.send({ type: 'ready', ready: false });
  const pass = el('button', 'pass', 'Oyuncular');
  pass.onclick = openPlayerList;
  foot.append(edit, pass);
  full.append(head, wrap, foot);
  app.append(full);
  controls = mountControls(wrap, LOBBY_LAYOUT, sendInput);
}

function renderLobby(): void {
  app.classList.remove('watch');
  if (me()?.ready) {
    app.append(bar());
    renderWalk();
    return updateLobby();
  }
  app.append(bar());
  const scroll = el('div', 'scroll');

  const nameCard = el('div', 'card kimlik');
  const face = el('div', 'face');
  face.id = 'face';
  nameCard.append(face);
  const input = el('input', 'name-input');
  input.id = 'name';
  input.maxLength = NAME_MAX_LENGTH;
  input.autocomplete = 'off';
  input.enterKeyHint = 'done';
  input.value = me()?.name ?? '';
  const pushName = () => {
    clearTimeout(nameTimer);
    const name = input.value.trim();
    if (name) net.send({ type: 'profile', name });
  };
  input.oninput = () => {
    clearTimeout(nameTimer);
    nameTimer = window.setTimeout(pushName, 500);
  };
  input.onchange = pushName;
  // DİKKAT: on* işleyicisi false döndürürse tuş iptal olur. Hiçbir şey döndürme.
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') input.blur();
  });
  input.addEventListener('focus', () => input.select()); // dokununca eski isim seçilsin, yazınca üstüne yazılsın
  input.addEventListener('blur', pushName);
  const nameBox = el('label', 'name-box');
  nameBox.append(el('span', undefined, 'İsmin'), input);
  nameCard.append(nameBox);

  const colorCard = el('div', 'card');
  colorCard.append(el('h3', undefined, 'Rengin'));
  const grid = el('div', 'colors');
  grid.id = 'colors';
  PLAYER_COLORS.forEach((c, i) => {
    const s = el('button', 'swatch');
    s.style.background = c.hex;
    s.title = c.name;
    s.onclick = () => net.send({ type: 'profile', colorIndex: i });
    grid.append(s);
  });
  colorCard.append(grid);

  const hatCard = el('div', 'card');
  hatCard.append(el('h3', undefined, 'Şapkan'));
  const hats = el('div', 'hats');
  hats.id = 'hats';
  HAT_NAMES.forEach((name, i) => {
    const b = el('button', 'hat');
    b.title = name;
    b.setAttribute('aria-label', name);
    b.onclick = () => net.send({ type: 'profile', hat: i });
    hats.append(b);
  });
  hatCard.append(hats);

  const readyBtn = el('button', 'ready');
  readyBtn.textContent = 'Hazırım';
  readyBtn.onclick = () => net.send({ type: 'ready', ready: true });

  const tip = el('div', 'tip');
  tip.innerHTML = '💡 Oyun boyunca ekran kapanmasın: <b>Ayarlar → Ekran → Otomatik kilit</b> süresini uzat ya da kapat. Kapanırsa sorun değil, açınca aynı oyuncu olarak dönersin.';

  scroll.append(nameCard, colorCard, hatCard, tip);
  const foot = el('div', 'foot');
  foot.append(readyBtn);
  const nav = navigator as Navigator & { standalone?: boolean };
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const standalone = nav.standalone === true || matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;
  if (!standalone) {
    const inst = el('div', 'install');
    inst.innerHTML = ios
      ? '📲 <b>Tam ekran için:</b> Safari’de alttaki <b>Paylaş ⬆️</b> → <b>Ana Ekrana Ekle</b>. Sonra ana ekrandaki 🎄 simgesinden aç. Üstteki sekme çubuğu kaybolur.'
      : '📲 <b>Tam ekran için:</b> tarayıcı menüsü (⋮) → <b>Ana ekrana ekle</b>, sonra oradan aç.';
    scroll.insertBefore(inst, tip);
  }
  app.append(scroll, foot);
  updateLobby();
}

function updateLobby(): void {
  const p = me();
  const walk = document.querySelector('.walk');
  if (p && !!walk !== p.ready) return render(true);
  updateBar();
  if (walk) {
    const boss = admin();
    walk.classList.toggle('boss', isAdmin());
    walk.querySelector('h1')!.textContent = isAdmin() ? 'Oyunu sen seç' : 'Meydandasın';
    walk.querySelector('.head p')!.textContent = isAdmin() ? 'Karakterini bir tezgâhın önüne götür ve bekle.' : boss ? `Oyunu ${boss.name} seçiyor.` : '';
    return;
  }
  const input = document.getElementById('name') as HTMLInputElement | null;
  if (input && p && document.activeElement !== input) input.value = p.name;
  const grid = document.getElementById('colors');
  if (grid) {
    [...grid.children].forEach((s, i) => {
      s.classList.toggle('mine', p?.colorIndex === i);
      s.classList.toggle('taken', players.some((o) => o.id !== p?.id && o.colorIndex === i));
    });
  }
  const face = document.getElementById('face');
  const look = p ? `${p.colorIndex}|${p.hat}` : '';
  if (face && p && face.dataset.look !== look) {
    face.dataset.look = look;
    face.innerHTML = avatarSvg(p);
    document.querySelectorAll('#hats .hat').forEach((h, i) => (h.innerHTML = avatarSvg({ colorIndex: p.colorIndex, hat: i })));
  }
  document.querySelectorAll('#hats .hat').forEach((h, i) => {
    h.classList.toggle('mine', p?.hat === i);
    h.classList.toggle('taken', players.some((o) => o.id !== p?.id && o.hat === i));
  });
}

// ---------------- Bağlantı katmanı ----------------
const overlay = el('div', 'overlay');
overlay.style.display = 'none';
document.body.append(overlay);
let overlayTimer = 0;
function renderOverlay(s: NetStatus) {
  clearTimeout(overlayTimer);
  updateBar();
  if (s === 'online' || s === 'full' || s === 'replaced' || s === 'kicked') {
    overlay.style.display = 'none';
    return;
  }
  // Kısa kopmalarda ekranı titretme.
  overlayTimer = window.setTimeout(() => {
    overlay.innerHTML = '<div><div class="spin"></div>Bağlanıyor…<br><small>Aynı Wi-Fi\'da mısın?</small></div>';
    overlay.style.display = 'grid';
  }, 900);
}

net.connectNow();
render(true);
// Zoomies'in 3B görüntüsü (three.js) boşta inip hazır beklesin
window.setTimeout(preloadArena, 6000);
