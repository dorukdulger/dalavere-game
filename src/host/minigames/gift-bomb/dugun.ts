/** Düğün Salonu: örtülü yuvarlak masalar, ortada pist, arkada sahne, balonlar ve kat kat pasta. */
import * as THREE from 'three';
import { halo, Kit, sign } from '../../../shared/kit';
import { addLights, canvas, plane, powerSwitch, texture, type Place } from './place';
import { B, type Obstacle } from './sim';

const WALL = '#7a3358';
const GOLD = '#e8c36a';
const CREAM = '#f7ecdc';
const PASTEL = ['#ff9ec8', '#8fdcf5', '#ffdc85', '#b9a6ff'];
const WALL_H = 8.6;
const WALL_X = 22;
const Z0 = -B.halfZ - 6;

export function buildDugun(s: THREE.Scene, obstacles: Obstacle[], variant: number): Place {
  const lights = addLights(s, { sky: '#1c0f24', hemi: ['#ffeef4', '#7a5f8a', 1.9], lamp: ['#fff0d8', 2.1] });
  s.add(plane(WALL_X * 2, 60, 0, { map: marble() }, Z0 + 30), plane(B.halfX * 2 + 2, B.halfZ * 2 + 2, 0.03, { map: danceFloor() }));

  const k = new Kit();
  const depth = 40;
  k.mat('box', WALL, 0, WALL_H / 2, Z0 - 0.3, WALL_X * 2 + 1.2, WALL_H, 0.6).mat('box', GOLD, 0, WALL_H + 0.15, Z0 - 0.1, WALL_X * 2 + 1.4, 0.3, 1.1);
  for (const e of [-1, 1]) {
    k.mat('box', '#6e2d50', e * (WALL_X + 0.3), WALL_H / 2, Z0 + depth / 2, 0.6, WALL_H, depth).mat('box', GOLD, e * (WALL_X + 0.1), WALL_H + 0.15, Z0 + depth / 2, 1.1, 0.3, depth);
    // Sütunlar ve aplikler
    for (const z of [-9, -2.5, 4, 10.5]) {
      k.mat('box', CREAM, e * (WALL_X - 0.2), WALL_H / 2, z, 0.8, WALL_H, 1.3).mat('box', GOLD, e * (WALL_X - 0.25), 0.4, z, 1, 0.8, 1.6);
      k.glow('ball', '#ffe3a0', e * (WALL_X - 0.9), 5.4, z, 0.7);
      const h = halo('#ffcf80', 3.6, 0.5);
      h.position.set(e * (WALL_X - 1), 5.4, z);
      s.add(h);
    }
  }
  // Sahne perdesi: kıvrım kıvrım
  for (let i = 0; i < 26; i++) k.mat('cyl', i % 2 ? '#f3b6cf' : '#ffd3e2', (i - 12.5) * 0.92, 4, Z0 + 0.5, 1.05, 8, 0.9);
  // Sahne ve üstünde çalgıcıların eşyaları
  k.mat('box', '#5f3b52', 0, 0.6, Z0 + 2.4, 20, 1.2, 4).mat('box', GOLD, 0, 1.15, Z0 + 4.42, 20, 0.16, 0.1);
  for (const e of [-1, 1]) {
    k.mat('box', '#1f1a2e', e * 8.4, 2.9, Z0 + 2.2, 2, 3.4, 1.8);
    for (const y of [2.2, 3.7]) k.mat('cyl', '#4a4466', e * 8.4, y, Z0 + 3.12, 1.2, 0.1, 1.2, { rx: Math.PI / 2 });
  }
  // Davul
  k.at(4.4, 1.2, Z0 + 2.4);
  k.mat('cyl', '#e8607f', 0, 0.9, 0, 1.8, 1.1, 1.8, { rx: Math.PI / 2 }).mat('cyl', CREAM, 0, 0.9, 0.57, 1.6, 0.06, 1.6, { rx: Math.PI / 2 });
  for (const e of [-1, 1]) k.mat('cyl', GOLD, e * 1.3, 1.9, 0, 1.2, 0.07, 1.2, { rz: e * 0.25 }).mat('cyl', '#8a86a8', e * 1.3, 0.95, 0, 0.1, 1.9, 0.1);
  // Balon öbekleri
  for (const [x, z] of [[-13.2, Z0 + 2], [13.2, Z0 + 2]] as const) {
    k.at(x, 0, z);
    for (let i = 0; i < 13; i++) k.mat('ball', PASTEL[(i + variant) % 4]!, Math.sin(i * 2.4) * (1.5 - i * 0.07), 1 + i * 0.5, Math.cos(i * 2.4) * 1.1, 1.5, 1.7, 1.5);
  }
  // Pasta (sol arka) ve hediye masası (sağ arka)
  k.at(-18.4, 0, Z0 + 3);
  k.mat('cyl', CREAM, 0, 0.8, 0, 4, 1.6, 4);
  for (const [i, d] of [3, 2.2, 1.4].entries()) k.mat('cyl', '#fff6fb', 0, 2.1 + i * 1.05, 0, d, 1.05, d).mat('cyl', PASTEL[i]!, 0, 1.7 + i * 1.05, 0, d + 0.08, 0.2, d + 0.08);
  k.mat('ball', '#ff5a6e', 0, 5.1, 0, 0.6);
  k.at(18.4, 0, Z0 + 3);
  k.mat('box', CREAM, 0, 0.8, 0, 5, 1.6, 3);
  for (const [i, [x, z, w]] of ([[-1.5, 0, 1.3], [0.1, 0.3, 1.6], [1.6, -0.2, 1.2]] as const).entries()) k.mat('box', PASTEL[i]!, x, 1.6 + w / 2, z, w, w, w).mat('box', '#ffffff', x, 1.6 + w / 2, z, w * 0.2, w + 0.04, w + 0.04);

  // Masalar: yere inen örtü, altın kenar, ortada mum ve çiçek
  obstacles.forEach((o, i) => {
    k.at(o.x, 0, o.z, i);
    const d = o.r * 2;
    k.mat('cyl', CREAM, 0, 0.55, 0, d, 1.1, d).mat('cyl', GOLD, 0, 1.12, 0, d * 0.98, 0.05, d * 0.98).mat('cyl', '#fffaf2', 0, 1.16, 0, d * 0.88, 0.05, d * 0.88);
    for (let j = 0; j < 5; j++) k.mat('cyl', '#ffffff', Math.sin(j * 1.257) * o.r * 0.6, 1.22, Math.cos(j * 1.257) * o.r * 0.6, 0.85, 0.07, 0.85);
    for (let j = 0; j < 5; j++) k.mat('ball', PASTEL[(i + variant + (j % 2)) % 4]!, Math.sin(j * 1.257) * 0.34, 1.5, Math.cos(j * 1.257) * 0.34, 0.55);
    k.mat('cyl', '#ffffff', 0, 1.8, 0, 0.24, 0.9, 0.24).glow('ball', '#ffd45e', 0, 2.4, 0, 0.26, 0.42, 0.26);
  });
  s.add(k.build());
  s.add(sign('MUTLU YILLAR', '#5f3b52', '#ffe3a0', 9, 1.05, 0, 0.56, Z0 + 4.42));
  return { ...lights, power: powerSwitch(s) };
}

function marble(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#a08a9a';
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#8d7788';
  g.fillRect(0, 0, 128, 128);
  g.fillRect(128, 128, 128, 128);
  const t = texture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(9, 12);
  return t;
}

/** Dans pisti: soluk iki tonlu kareler, altın çerçeve, ortada büyük yıldız */
function danceFloor(): THREE.CanvasTexture {
  const [c, g] = canvas(1536, 896);
  g.fillStyle = GOLD;
  g.fillRect(0, 0, 1536, 896);
  g.fillStyle = '#5c4766';
  g.fillRect(18, 18, 1500, 860);
  g.fillStyle = '#665070';
  for (let y = 0; y < 8; y++) for (let x = 0; x < 14; x++) if ((x + y) % 2) g.fillRect(18 + (x * 1500) / 14, 18 + (y * 860) / 8, 1500 / 14, 860 / 8);
  g.strokeStyle = '#e8c36a66';
  g.lineWidth = 6;
  g.strokeRect(48, 48, 1440, 800);
  g.globalAlpha = 0.16;
  g.fillStyle = '#ffe3a6';
  g.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8;
    const r = i % 2 ? 110 : 270;
    g.lineTo(768 + Math.sin(a) * r, 448 - Math.cos(a) * r);
  }
  g.fill();
  g.globalAlpha = 1;
  return texture(c);
}
