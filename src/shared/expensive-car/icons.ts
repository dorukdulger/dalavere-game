/**
 * Eşya simgeleri: emoji yerine Canvas 2D ile çizilir (vektör havası, kalın kontur).
 * Sonuç dataURL olarak önbelleğe alınır; TV satırları, telefon hapı ve rulet <img> ile kullanır.
 * Yalnızca tarayıcıda (DOM) çalışır.
 */
import { ITEM_IDS, type ItemId } from './items';

const SIZE = 96;
const INK = '#2c2342';
const cache = new Map<string, string>();

type G = CanvasRenderingContext2D;

function outline(g: G, w = 6) {
  g.lineWidth = w;
  g.strokeStyle = INK;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.stroke();
}

function circle(g: G, x: number, y: number, r: number, fill: string, stroke = true, w = 6) {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
  if (stroke) outline(g, w);
}

function shine(g: G, x: number, y: number, rx: number, ry: number, a = 0.55) {
  g.beginPath();
  g.ellipse(x, y, rx, ry, -0.6, 0, Math.PI * 2);
  g.fillStyle = `rgba(255,255,255,${a})`;
  g.fill();
}

/** Purna: pembe kremalı, renkli şekerli halka */
function donut(g: G, x: number, y: number, r: number) {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.arc(x, y, r * 0.36, 0, Math.PI * 2, true);
  g.fillStyle = '#e8a35a';
  g.fill('evenodd');
  outline(g, r * 0.16);
  // krema (dalgalı)
  g.beginPath();
  const n = 9;
  for (let k = 0; k <= n * 2; k++) {
    const a = (k / (n * 2)) * Math.PI * 2;
    const rr = r * (k % 2 ? 0.86 : 0.78);
    const px = x + Math.cos(a) * rr;
    const py = y + Math.sin(a) * rr;
    if (k === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.closePath();
  g.arc(x, y, r * 0.46, 0, Math.PI * 2, true);
  g.fillStyle = '#ff6fb5';
  g.fill('evenodd');
  const colors = ['#fff36b', '#5ce0ff', '#ffffff', '#8cff7a'];
  for (let k = 0; k < 8; k++) {
    const a = k * 0.8 + 0.3;
    const rr = r * (0.58 + (k % 2) * 0.13);
    g.save();
    g.translate(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    g.rotate(a * 2);
    g.fillStyle = colors[k % colors.length]!;
    g.fillRect(-r * 0.09, -r * 0.03, r * 0.18, r * 0.06);
    g.restore();
  }
  g.beginPath();
  g.arc(x, y, r * 0.36, 0, Math.PI * 2);
  outline(g, r * 0.1);
}

function snowball(g: G, x: number, y: number, r: number) {
  const grad = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(1, '#9fc6ff');
  circle(g, x, y, r, grad as unknown as string);
  g.fillStyle = '#c9ddff';
  for (const [dx, dy, rr] of [[0.3, 0.25, 0.14], [-0.2, 0.4, 0.1], [0.45, -0.15, 0.08]] as const) {
    g.beginPath();
    g.arc(x + dx * r, y + dy * r, rr * r, 0, Math.PI * 2);
    g.fill();
  }
}

function bolt(g: G, x: number, y: number, s: number, fill: string) {
  g.beginPath();
  const pts = [[0.12, -1], [-0.55, 0.12], [-0.05, 0.12], [-0.2, 1], [0.55, -0.18], [0.05, -0.18], [0.3, -1]];
  pts.forEach(([px, py], k) => (k ? g.lineTo(x + px! * s, y + py! * s) : g.moveTo(x + px! * s, y + py! * s)));
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  outline(g, s * 0.12);
}

function star(g: G, x: number, y: number, r1: number, r2: number, n: number, fill: string, w = 6) {
  g.beginPath();
  for (let k = 0; k < n * 2; k++) {
    const a = (k / (n * 2)) * Math.PI * 2 - Math.PI / 2;
    const r = k % 2 ? r2 : r1;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (k) g.lineTo(px, py);
    else g.moveTo(px, py);
  }
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  outline(g, w);
}

function roundRect(g: G, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

const DRAW: Record<ItemId, (g: G) => void> = {
  purna: (g) => donut(g, 48, 50, 36),
  purna3: (g) => {
    donut(g, 30, 62, 22);
    donut(g, 66, 62, 22);
    donut(g, 48, 32, 22);
  },
  kartopu: (g) => {
    // hız çizgileri
    g.strokeStyle = '#7fb3ff';
    g.lineWidth = 6;
    g.lineCap = 'round';
    for (const [y, l] of [[34, 22], [50, 30], [66, 20]] as const) {
      g.beginPath();
      g.moveTo(8, y);
      g.lineTo(8 + l, y);
      g.stroke();
    }
    snowball(g, 58, 50, 30);
  },
  gudumlu: (g) => {
    snowball(g, 48, 50, 28);
    // hedef dürbünü
    g.strokeStyle = '#ff3355';
    g.lineWidth = 6;
    g.beginPath();
    g.arc(48, 50, 38, 0, Math.PI * 2);
    g.stroke();
    for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
      g.beginPath();
      g.moveTo(48 + Math.cos(a) * 30, 50 + Math.sin(a) * 30);
      g.lineTo(48 + Math.cos(a) * 46, 50 + Math.sin(a) * 46);
      g.stroke();
    }
    circle(g, 48, 50, 6, '#ff3355', false);
  },
  buz: (g) => {
    // izometrik buz küpü
    const top = [[48, 14], [82, 30], [48, 46], [14, 30]];
    const left = [[14, 30], [48, 46], [48, 84], [14, 66]];
    const right = [[48, 46], [82, 30], [82, 66], [48, 84]];
    const face = (pts: number[][], fill: string) => {
      g.beginPath();
      pts.forEach(([x, y], k) => (k ? g.lineTo(x!, y!) : g.moveTo(x!, y!)));
      g.closePath();
      g.fillStyle = fill;
      g.fill();
      outline(g, 5);
    };
    face(left, '#7fd6ff');
    face(right, '#4fb4ea');
    face(top, '#d8f6ff');
    shine(g, 30, 50, 5, 12, 0.7);
  },
  tos: (g) => {
    star(g, 48, 48, 44, 24, 9, '#ff8a1f');
    star(g, 48, 48, 26, 14, 9, '#ffe14d', 4);
  },
  nazar: (g) => {
    circle(g, 48, 48, 40, '#1f4fd6');
    circle(g, 48, 48, 28, '#ffffff', false);
    circle(g, 48, 48, 19, '#5cc8ff', false);
    circle(g, 48, 48, 10, '#101428', false);
    shine(g, 32, 30, 9, 5, 0.6);
  },
  elektrik: (g) => {
    circle(g, 48, 48, 40, '#1d1f3a');
    bolt(g, 48, 48, 30, '#ffe14d');
  },
  zabita: (g) => {
    // tepe lambası: yarı kırmızı yarı mavi kubbe, ışınlar
    g.strokeStyle = '#ffd84a';
    g.lineWidth = 5;
    g.lineCap = 'round';
    for (const a of [-2.6, -2.1, -1.57, -1.05, -0.55]) {
      g.beginPath();
      g.moveTo(48 + Math.cos(a) * 40, 58 + Math.sin(a) * 40);
      g.lineTo(48 + Math.cos(a) * 47, 58 + Math.sin(a) * 47);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(18, 62);
    g.arc(48, 62, 30, Math.PI, Math.PI * 1.5);
    g.lineTo(48, 62);
    g.closePath();
    g.fillStyle = '#ff3355';
    g.fill();
    g.beginPath();
    g.moveTo(48, 62);
    g.arc(48, 62, 30, Math.PI * 1.5, 0);
    g.closePath();
    g.fillStyle = '#2f7bff';
    g.fill();
    g.beginPath();
    g.arc(48, 62, 30, Math.PI, 0);
    g.closePath();
    outline(g, 6);
    roundRect(g, 12, 62, 72, 18, 5);
    g.fillStyle = '#3a4170';
    g.fill();
    outline(g, 6);
    shine(g, 36, 46, 6, 10, 0.6);
  },
  metrobus: (g) => {
    // kırmızı körüklü otobüs, yandan
    roundRect(g, 6, 26, 84, 40, 9);
    g.fillStyle = '#e8343c';
    g.fill();
    outline(g, 6);
    g.fillStyle = '#d9f2ff';
    for (const x of [14, 32, 58, 74]) {
      roundRect(g, x, 32, 12, 14, 3);
      g.fill();
    }
    g.fillStyle = '#ffffff';
    g.fillRect(8, 52, 80, 5);
    // körük
    g.fillStyle = '#20233a';
    g.fillRect(47, 28, 6, 36);
    for (const x of [24, 72]) {
      circle(g, x, 68, 9, '#15151c', true, 5);
      circle(g, x, 68, 3.5, '#b8bccc', false);
    }
  },
  bozukluk: (g) => {
    circle(g, 48, 48, 38, '#ffc93a');
    circle(g, 48, 48, 28, '#ffdd6e', false);
    g.beginPath();
    g.arc(48, 48, 28, 0, Math.PI * 2);
    g.lineWidth = 3;
    g.strokeStyle = '#d99a14';
    g.stroke();
    g.font = '900 38px Rubik, system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#b07400';
    g.fillText('₺', 48, 51);
    shine(g, 32, 30, 8, 5, 0.7);
  },
};

/** Eşya simgesinin dataURL'si (önbellekli) */
export function itemIconUrl(id: ItemId): string {
  const hit = cache.get(id);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  const g = c.getContext('2d');
  if (!g) return '';
  DRAW[id](g);
  const url = c.toDataURL('image/png');
  cache.set(id, url);
  return url;
}

/** Bütün simgeler (rulet döner) */
export function allItemIcons(): string[] {
  return ITEM_IDS.map((id) => itemIconUrl(id));
}

/** <img> etiketi */
export function itemIconHtml(id: ItemId, cls = 'iti'): string {
  return `<img class="${cls}" src="${itemIconUrl(id)}" alt="">`;
}
