/** Buz Pisti: gece, mahalle meydanında kurulmuş küçük pist; çevresinde evler, çamlar, ampuller. */
import * as THREE from 'three';
import { halo, Kit, sign } from '../../../shared/kit';
import { Snowfall } from '../../../shared/world';
import { addLights, canvas, plane, powerSwitch, texture, type Place } from './place';
import { B, type Obstacle } from './sim';

const BULBS = ['#ffd45e', '#ff9ec8', '#7fe0ff', '#8dff9a'];
const SNOW = '#eef4ff';
const HOUSES = ['#c9708a', '#6f86c9', '#d9a05e', '#5fa79a', '#9a7fc4', '#c9708a', '#6f86c9'];
/** Pistin kenar tahtaları */
const X = B.halfX + 1.7;
const Z = B.halfZ + 1.7;

export function buildPist(s: THREE.Scene, obstacles: Obstacle[], variant: number): Place {
  const lights = addLights(s, { sky: '#121a45', hemi: ['#e4ecff', '#6a78a8', 1.9], lamp: ['#eaf1ff', 1.9] });
  s.add(plane(110, 80, 0, { color: '#b9c8ea' }), plane(X * 2, Z * 2, 0.04, { map: ice() }));

  const k = new Kit();
  // Tahtalar: arka ve yanlar bel boyu, ön alçak ki öndeki karakterin ayağı görünsün
  const board = (x: number, z: number, w: number, d: number, h: number) => k.mat('box', '#f6f8ff', x, h / 2, z, w, h, d).mat('box', '#e8607f', x, h, z, w + 0.12, 0.28, d + 0.12);
  board(0, -Z, X * 2 + 0.5, 0.5, 1.7);
  for (const e of [-1, 1]) board(e * X, 0, 0.5, Z * 2, 1.7);
  board(0, Z, X * 2 + 0.5, 0.5, 0.45);
  for (let i = 0; i < 12; i++) k.mat('box', BULBS[(i + variant) % 4]!, (i - 5.5) * 2.9, 0.75, -Z + 0.3, 1.5, 0.7, 0.1);

  // Arkada evler: karlı çatı, ışıklı pencereler
  HOUSES.forEach((c, i) => {
    const w = 7.4;
    const h = 6 + ((i * 5) % 3) * 1.1;
    k.at((i - 3) * 8.4, 0, -Z - 8.5);
    k.mat('box', c, 0, h / 2, 0, w, h, 6).mat('roof', SNOW, 0, h, 0, w + 1, 2.6, 7);
    for (const e of [-1, 1]) for (const y of [2.1, 4.6]) k.mat('box', '#f3ead8', e * 1.9, y, 3.02, 1.9, 1.7, 0.1).glow('box', (i + y + e) % 3 > 1 ? '#ffd98a' : '#ffc061', e * 1.9, y, 3.09, 1.5, 1.3, 0.1);
    k.mat('box', '#5f3820', 0, 1.2, 3.05, 1.3, 2.4, 0.15);
  });
  // Çamlar ve sokak lambaları
  const pine = (x: number, z: number, q: number) => {
    k.at(x, 0, z, 0, q);
    k.mat('cyl', '#5f3820', 0, 0.5, 0, 0.7, 1.2, 0.7);
    for (let i = 0; i < 3; i++) k.mat('cone', '#1f7a5a', 0, 2 + i * 1.4, 0, 4.4 - i * 1.1, 2.6, 4.4 - i * 1.1).mat('cone', SNOW, 0, 2.75 + i * 1.4, 0, 2.3 - i * 0.6, 1.2, 2.3 - i * 0.6);
  };
  for (const [x, z, q] of [[-21.5, -8.5, 1.1], [21.5, -8.5, 1.1], [-23.5, -2.5, 0.8], [23.5, -2.5, 0.8], [-22.4, 5, 1], [22.4, 5, 1]] as const) pine(x, z, q);
  for (const e of [-1, 1]) {
    k.at(e * 12.5, 0, -Z - 2.2);
    k.mat('cyl', '#2a3054', 0, 3, 0, 0.3, 6, 0.3).glow('ball', '#fff0b8', 0, 6.3, 0, 1).mat('cone', '#2a3054', 0, 7, 0, 1.5, 0.7, 1.5);
    const h = halo('#ffd98a', 6, 0.6);
    h.position.set(e * 12.5, 6.3, -Z - 2);
    s.add(h);
  }
  // Ampul dizisi: lambadan lambaya
  k.at();
  for (let i = 0; i <= 40; i++) {
    const u = i / 40;
    k.glow('ball', BULBS[i % 4]!, (u - 0.5) * 44, 6.4 - Math.sin(((u * 3.52 + 0.24) % 1) * Math.PI) * 1.3, -Z - 1.9, 0.34);
  }
  // Küçük kardan adamlar
  obstacles.forEach((o, i) => {
    k.at(o.x, 0, o.z);
    k.mat('ball', SNOW, 0, 0.55, 0, o.r * 2, 1.9, o.r * 2).mat('ball', SNOW, 0, 1.75, 0, 1.7).mat('cyl', BULBS[(i + variant) % 4]!, 0, 1.32, 0, 1.55, 0.34, 1.55);
    for (const e of [-1, 1]) k.mat('ball', '#1b1f3a', e * 0.3, 2, 0.74, 0.2);
    k.mat('cone', '#ff8a1f', 0, 1.76, 1.1, 0.26, 0.8, 0.26, { rx: Math.PI / 2 }).mat('cyl', '#1b1f3a', 0, 2.6, 0, 1.5, 0.12, 1.5).mat('cyl', '#1b1f3a', 0, 2.95, 0, 0.95, 0.7, 0.95);
  });
  s.add(k.build());
  s.add(sign('BUZ PİSTİ', '#e8607f', '#fff6e6', 9, 1.9, 0, 3.4, -Z - 0.6, 0, '#fff6e6'));
  const snow = new Snowfall(260, 26, 22);
  s.add(snow.points);
  const centre = new THREE.Vector3();
  return { ...lights, power: powerSwitch(s), tick: (dt) => snow.update(dt, centre) };
}

/** Buz: karakterlerin hepsi seçilsin diye orta koyulukta; paten izleri, orta çizgi ve daireler */
function ice(): THREE.CanvasTexture {
  const [c, g] = canvas(1536, 896);
  g.fillStyle = '#6d93b4';
  g.fillRect(0, 0, 1536, 896);
  // Paten izleri
  g.lineCap = 'round';
  for (let i = 0; i < 130; i++) {
    const a = i * 2.39996;
    const x = ((i * 397) % 1536);
    const y = ((i * 211) % 896);
    g.strokeStyle = i % 3 ? '#ffffff24' : '#4f749533';
    g.lineWidth = 2 + (i % 3);
    g.beginPath();
    g.arc(x, y, 60 + ((i * 53) % 170), a, a + 0.5 + (i % 5) * 0.14);
    g.stroke();
  }
  g.lineWidth = 9;
  g.strokeStyle = '#e8607f88';
  g.strokeRect(62, 62, 1412, 772);
  g.beginPath();
  g.moveTo(768, 62);
  g.lineTo(768, 834);
  g.stroke();
  g.strokeStyle = '#ffffff66';
  g.beginPath();
  g.arc(768, 448, 150, 0, Math.PI * 2);
  g.stroke();
  return texture(c);
}
