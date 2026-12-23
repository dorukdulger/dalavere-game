/** Ev Salonu: yılbaşı gecesi oturma odası; kanepe, çam ağacı, televizyon, sehpalar. */
import * as THREE from 'three';
import { halo, Kit, sign } from '../../../shared/kit';
import { addLights, canvas, plane, powerSwitch, texture, type Place } from './place';
import { B, type Obstacle } from './sim';

const WOOD = '#7a4a2c';
const WALL = '#3d4a86';
const TRIM = '#f3ead8';
const BULBS = ['#ffd45e', '#ff5a6e', '#7fe0ff', '#8dff9a'];
const WALL_H = 8;
/** Yan duvarların ve arka duvarın yeri */
const WALL_X = 22;
const Z0 = -B.halfZ - 5.2;
const Z1 = B.halfZ + 2;
const TREE_X = -WALL_X + 3.2;
const TV_X = WALL_X - 3.6;

export function buildSalon(s: THREE.Scene, obstacles: Obstacle[], rugHue: number): Place {
  const lights = addLights(s, { sky: '#0c1030', hemi: ['#fff0e0', '#7a6a90', 1.9], lamp: ['#ffeccc', 2.2] });
  s.add(plane(WALL_X * 2, 60, 0, { map: parquet() }, Z0 + 30), plane(B.halfX * 2 + 2, B.halfZ * 2 + 2, 0.03, { map: rugTexture(rugHue) }));

  const k = new Kit();
  // Üç duvar aynı boyda, köşede birleşir; yalnız kameranın önü açık. Üstte kartonpiyer, altta süpürgelik
  const depth = 40;
  k.mat('box', WALL, 0, WALL_H / 2, Z0 - 0.3, WALL_X * 2 + 1.2, WALL_H, 0.6);
  for (const e of [-1, 1]) {
    k.mat('box', '#384480', e * (WALL_X + 0.3), WALL_H / 2, Z0 + depth / 2, 0.6, WALL_H, depth);
    k.mat('box', TRIM, e * (WALL_X - 0.1), 0.45, Z0 + depth / 2, 0.25, 0.9, depth).mat('box', TRIM, e * (WALL_X + 0.1), WALL_H + 0.15, Z0 + depth / 2, 1.1, 0.3, depth);
    // Duvarda çerçeveler
    for (const [i, z] of [-6, 0.5, 7].entries()) k.mat('box', '#e8c36a', e * (WALL_X - 0.1), 4.7, z, 0.25, 2.8, 3.6).mat('box', ['#ff9ec8', '#8fdcf5', '#b9a6ff'][(i + (e > 0 ? 1 : 0)) % 3]!, e * (WALL_X - 0.2), 4.7, z, 0.25, 2.1, 2.9);
  }
  k.mat('box', TRIM, 0, 0.45, Z0 + 0.1, WALL_X * 2, 0.9, 0.25).mat('box', TRIM, 0, WALL_H + 0.15, Z0 - 0.1, WALL_X * 2 + 1.4, 0.3, 1.1);
  // Pencereler: dışarıda gece ve kar
  for (const x of [-11.5, 11.5]) {
    k.mat('box', '#f3ead8', x, 4.6, Z0 + 0.35, 6.4, 4.6, 0.2).glow('box', '#1a2a6b', x, 4.6, Z0 + 0.48, 5.8, 4, 0.1).mat('box', '#f3ead8', x, 4.6, Z0 + 0.56, 0.2, 4, 0.1).mat('box', '#f3ead8', x, 4.6, Z0 + 0.56, 5.8, 0.2, 0.1);
    for (let i = 0; i < 12; i++) k.glow('ball', '#ffffff', x - 2.6 + ((i * 2.17) % 5.2), 2.9 + ((i * 1.31) % 3.4), Z0 + 0.55, 0.16);
    for (const e of [-1, 1]) k.mat('box', '#c43d5c', x + e * 3.5, 4.5, Z0 + 0.7, 1.2, 5.4, 0.3);
    k.mat('box', '#c43d5c', x, 7.1, Z0 + 0.75, 8.6, 0.6, 0.4);
  }
  // Işık zinciri
  for (let i = 0; i <= 34; i++) {
    const u = i / 34;
    k.glow('ball', BULBS[i % 4]!, (u - 0.5) * WALL_X * 1.9, 7.5 - Math.sin(((u * 4) % 1) * Math.PI) * 0.8, Z0 + 0.9, 0.34);
  }
  // Kanepe: arkada, ortada
  k.at(0, 0, Z0 + 2.4);
  k.mat('box', '#c9654f', 0, 0.8, 0, 10, 1.2, 2.6).mat('box', '#b5543f', 0, 2, -1, 10, 2.2, 0.9);
  for (const e of [-1, 1]) k.mat('box', '#b5543f', e * 5.2, 1.3, 0, 0.9, 1.8, 2.8).mat('box', e < 0 ? '#ffdc85' : '#90e6e2', e * 3.6, 1.9, -0.2, 1.6, 1.4, 0.6, { rx: -0.3, rz: e * 0.12 });
  // Çam ağacı: arka sol köşe
  k.at(TREE_X, 0, Z0 + 3.6);
  k.mat('cyl', WOOD, 0, 0.6, 0, 0.9, 1.4, 0.9);
  for (let i = 0; i < 4; i++) k.mat('cone', i % 2 ? '#1f7a52' : '#1a6b48', 0, 2.4 + i * 1.5, 0, 5.4 - i * 1.15, 3, 5.4 - i * 1.15);
  for (let i = 0; i < 26; i++) {
    const h = i / 26;
    const r = 2.5 * (1 - h) + 0.25;
    k.glow('ball', BULBS[i % 4]!, Math.sin(i * 2.4) * r, 1.6 + h * 5.6, Math.cos(i * 2.4) * r, 0.36);
  }
  k.glow('ball', '#fff1a8', 0, 8.6, 0, 0.9);
  // Ağacın altı ve sağ köşe: paketler
  for (const [x, z, w, h, c, r] of [[2.7, 1.2, 1.6, 1.2, '#e0203a', '#ffe9c4'], [3.4, -0.6, 1.2, 1.6, '#5cd6f7', '#ffffff'], [2.2, 2.7, 1.1, 0.8, '#ffdc85', '#e0203a']] as const) {
    k.mat('box', c, x, h / 2, z, w, h, w).mat('box', r, x, h / 2, z, w * 0.2, h + 0.04, w + 0.04).mat('box', r, x, h / 2, z, w + 0.04, h + 0.04, w * 0.2);
  }
  // Büfe ve televizyon: arka sağ
  k.at(TV_X, 0, Z0 + 2.2);
  k.mat('box', WOOD, 0, 1, 0, 6, 2, 2).mat('box', '#5f3820', 0, 1, 1.02, 5.6, 1.6, 0.05).mat('box', '#14162a', 0, 3.6, 0, 4.6, 2.8, 0.3);
  // Ön köşeler: saksı ve ayakkabılar
  for (const e of [-1, 1]) {
    k.at(e * (WALL_X - 1.7), 0, Z1 - 1);
    k.mat('cyl', '#d9826a', 0, 0.7, 0, 1.7, 1.4, 1.7);
    for (let i = 0; i < 7; i++) k.mat('ball', i % 2 ? '#3f9a62' : '#2f7a4e', Math.sin(i * 0.9) * 0.9, 2 + (i % 3) * 0.5, Math.cos(i * 0.9) * 0.9, 1.1, 1.5, 1.1);
  }
  // Mobilyalar (engeller)
  obstacles.forEach((o, i) => {
    k.at(o.x, 0, o.z, i * 0.7);
    if (o.r > 2) table(k, o.r);
    else pouf(k, o.r, ['#ff9ec8', '#8fdcf5', '#ffdc85', '#b9a6ff'][i % 4]!);
  });
  s.add(k.build());
  s.add(sign('2027', '#14162a', '#ffdc85', 4.2, 2.4, TV_X, 3.6, Z0 + 2.37));
  const star = halo('#ffe9a0', 6);
  star.position.set(TREE_X, 8.6, Z0 + 3.6);
  s.add(star);
  return { ...lights, power: powerSwitch(s) };
}

/** Yuvarlak sehpa: çay, baklava, mandalina */
function table(k: Kit, r: number) {
  k.mat('cyl', '#5f3820', 0, 0.45, 0, r * 0.7, 0.9, r * 0.7).mat('cyl', WOOD, 0, 1, 0, r * 2, 0.3, r * 2).mat('cyl', '#fff6e6', 0, 1.17, 0, r * 1.5, 0.05, r * 1.5);
  k.mat('cyl', '#3a6bff', 0, 1.4, 0, 1.7, 0.45, 1.7);
  for (const [x, z] of [[0.35, 0.2], [-0.35, 0.25], [0, -0.35]] as const) k.mat('ball', '#ff8a1f', x, 1.75, z, 0.65);
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1 + 0.5;
    const x = Math.sin(a) * r * 0.62;
    const z = Math.cos(a) * r * 0.62;
    k.mat('cyl', '#fffaf0', x, 1.24, z, 0.8, 0.08, 0.8).mat('cyl', '#b5391a', x, 1.5, z, 0.4, 0.5, 0.4);
  }
}

function pouf(k: Kit, r: number, color: string) {
  k.mat('ball', color, 0, 0.6, 0, r * 2, 1.5, r * 2).mat('ring', '#ffffff', 0, 0.62, 0, r * 2, r * 2, 1.4, { rx: Math.PI / 2 }).mat('ball', '#ffffff', 0, 1.34, 0, 0.4, 0.2, 0.4);
}

function parquet(): THREE.CanvasTexture {
  const [c, g] = canvas(1024, 512);
  const tones = ['#9a6a48', '#a37250', '#8f6142', '#ab7a57'];
  for (let y = 0; y < 16; y++) {
    for (let x = -1; x < 8; x++) {
      g.fillStyle = tones[(x * 7 + y * 5 + 14) % 4]!;
      g.fillRect(x * 128 + (y % 2) * 64, y * 32, 127, 31);
    }
  }
  const t = texture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 4);
  return t;
}

/** Kilim: kenarda baklava dizisi, ortası soluk ve düz ki on iki oyuncu renginin hepsi üstünde seçilsin */
function rugTexture(hue: number): THREE.CanvasTexture {
  const [c, g] = canvas(1536, 896);
  const [base, edge, mark] = [['#4a4d68', '#e8607f', '#ffe3a6'], ['#46605f', '#f0a35e', '#fff0cf'], ['#5a4a66', '#5fc7d8', '#ffe3a6']][hue % 3]!;
  g.fillStyle = edge!;
  g.fillRect(0, 0, 1536, 896);
  g.fillStyle = mark!;
  g.fillRect(16, 16, 1504, 864);
  g.fillStyle = edge!;
  g.fillRect(26, 26, 1484, 844);
  g.fillStyle = base!;
  g.fillRect(84, 84, 1368, 728);
  const diamond = (x: number, y: number, r: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(x, y - r);
    g.lineTo(x + r, y);
    g.lineTo(x, y + r);
    g.lineTo(x - r, y);
    g.fill();
  };
  const band = (x: number, y: number) => {
    diamond(x, y, 22, mark!);
    diamond(x, y, 11, base!);
  };
  for (let i = 0; i <= 26; i++) for (const y of [55, 841]) band(55 + (i * 1426) / 26, y);
  for (let i = 1; i < 14; i++) for (const x of [55, 1481]) band(x, 55 + (i * 786) / 14);
  // Ortada soluk büyük desen
  g.globalAlpha = 0.16;
  for (const x of [408, 768, 1128]) {
    diamond(x, 448, 250, mark!);
    diamond(x, 448, 190, base!);
    diamond(x, 448, 120, mark!);
  }
  g.globalAlpha = 1;
  return texture(c);
}
