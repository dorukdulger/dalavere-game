/**
 * Pahalı Araba pist temaları (Faz C, Aralık 20).
 * Kullanıcı isteği: "mapi değiştirmemiz lazım ki test edelim". Her tema kendi gökyüzü, ışık, zemin,
 * yol renkleri, dekor ve pist şekli ayarlarıyla gelir. Tema TV'de seçilir (ayar ya da tohum) ve
 * pakette (`th`) telefona gider; telefon aynı tohum + tema ile birebir aynı parkuru kurar.
 * Saf veri + sahne kurucu; dekor course.ts'te.
 */
import * as THREE from 'three';
import type { LoopOptions } from './track';
import { CAR_TUNING as T } from './tuning';

export const THEME_IDS = ['kar', 'bogaz', 'kapadokya', 'neon'] as const;
export type ThemeId = (typeof THEME_IDS)[number];
/** Ayar: belirli bir tema ya da her yarışta rastgele */
export type ThemeChoice = ThemeId | 'rastgele';

export interface Theme {
  id: ThemeId;
  name: string;
  icon: string;
  /** gök ve sis */
  sky: string;
  fog: { color: string; near: number; far: number };
  hemi: { sky: string; ground: string; intensity: number };
  sun: { color: string; intensity: number; x: number; y: number; z: number };
  fill: { color: string; intensity: number };
  /** zemin (pistten uzak) */
  ground: string;
  road: string;
  /** orta çizgi */
  line: string;
  /** sol / sağ kenar şeridi */
  edgeL: string;
  edgeR: string;
  /** yol dışı şerit (yavaşlatan) ve kenar seti */
  verge: string;
  bank: string;
  /** yol dışı şeridin adı (telefonda "❄️ Karda!" gibi) */
  offroad: string;
  /** direk ampulleri */
  bulbs: string[];
  post: string;
  /** yağan parçacık: kar / toz / yok */
  particles: { kind: 'snow' | 'dust' | 'none'; color: string; size: number };
  /** Pist şekli: harmonik genlik çarpanı (büyük = dolambaçlı) ve basıklık aralığı */
  shape: { wiggle: number; aspect: [number, number] };
}

export const THEMES: Record<ThemeId, Theme> = {
  kar: {
    id: 'kar',
    name: 'Karlı Şehir',
    icon: '❄️',
    sky: '#0a0f33',
    fog: { color: '#2b2f66', near: 60, far: 280 },
    hemi: { sky: '#dfe9ff', ground: '#7f86b8', intensity: 2.3 },
    sun: { color: '#eef4ff', intensity: 2.1, x: -40, y: 80, z: -30 },
    fill: { color: '#ff5fb8', intensity: 0.6 },
    ground: '#dfe8ff',
    road: '#4d5580',
    line: '#ffffff',
    edgeL: '#23d5ff',
    edgeR: '#ff3fa4',
    verge: '#dfe8ff',
    bank: '#ffffff',
    offroad: '❄️ Karda!',
    bulbs: ['#ff3fa4', '#23d5ff', '#ffd84a'],
    post: '#30365e',
    particles: { kind: 'snow', color: '#ffffff', size: 0.35 },
    shape: { wiggle: 1, aspect: [1.1, 1.4] },
  },
  bogaz: {
    id: 'bogaz',
    name: 'Boğaz Sahili',
    icon: '🌉',
    sky: '#7cc4f0',
    fog: { color: '#ffd9b8', near: 90, far: 330 },
    hemi: { sky: '#fff4e6', ground: '#a9b7c4', intensity: 2.3 },
    sun: { color: '#fff0dc', intensity: 2.2, x: 90, y: 75, z: -90 },
    fill: { color: '#8a6dff', intensity: 0.45 },
    ground: '#3d93c9',
    road: '#565c72',
    line: '#ffe9b0',
    edgeL: '#ffffff',
    edgeR: '#e8343a',
    verge: '#7cc163',
    bank: '#5ea34a',
    offroad: '🌿 Çimlerde!',
    bulbs: ['#ffd27a', '#fff0c0', '#ffb070'],
    post: '#2b2b33',
    particles: { kind: 'none', color: '#ffffff', size: 0.3 },
    shape: { wiggle: 1.15, aspect: [1.25, 1.5] },
  },
  kapadokya: {
    id: 'kapadokya',
    name: 'Kapadokya',
    icon: '🎈',
    sky: '#9fd3ff',
    fog: { color: '#e8d5b8', near: 70, far: 300 },
    hemi: { sky: '#f3f8ff', ground: '#d9b48c', intensity: 2.0 },
    sun: { color: '#fff6e6', intensity: 2.1, x: -60, y: 90, z: 40 },
    fill: { color: '#ffc58a', intensity: 0.5 },
    ground: '#e0b98a',
    road: '#655a5c',
    line: '#fff6e0',
    edgeL: '#ff8a3d',
    edgeR: '#ffffff',
    verge: '#d9a873',
    bank: '#c48b5c',
    offroad: '🏜️ Kumda!',
    bulbs: ['#ff8a3d', '#ffd84a', '#ff5f5f'],
    post: '#6b4a34',
    particles: { kind: 'dust', color: '#f3dcb8', size: 0.25 },
    shape: { wiggle: 1.35, aspect: [1.0, 1.25] },
  },
  neon: {
    id: 'neon',
    name: 'Neon Gece',
    icon: '🌃',
    sky: '#150a35',
    fog: { color: '#2a1558', near: 60, far: 270 },
    hemi: { sky: '#cfc4ff', ground: '#6a4ca8', intensity: 2.1 },
    sun: { color: '#e6dcff', intensity: 1.8, x: 30, y: 70, z: 50 },
    fill: { color: '#ff3fa4', intensity: 0.9 },
    ground: '#1c0f42',
    road: '#4a3a86',
    line: '#ffd84a',
    edgeL: '#23d5ff',
    edgeR: '#ff3fa4',
    verge: '#301a66',
    bank: '#8a4dff',
    offroad: '⚡ Pist dışı!',
    bulbs: ['#23d5ff', '#ff3fa4', '#5dff8a'],
    post: '#2a1a5e',
    particles: { kind: 'none', color: '#ffffff', size: 0.3 },
    shape: { wiggle: 1.15, aspect: [1.15, 1.45] },
  },
};

export const isThemeId = (v: unknown): v is ThemeId => typeof v === 'string' && (THEME_IDS as readonly string[]).includes(v);

/**
 * Aynı oyunun art arda yarışları hep başka temada (kullanıcı, Aralık 23: "3 tur aynı haritada yarıştık").
 * seed: ilk yarışın tohumu · race: kaçıncı yarış, 1'den. Dört yarışta dört tema, sonra yeniden.
 */
export function raceTheme(seed: number, race: number): ThemeId {
  const order = [...THEME_IDS];
  let h = (seed ^ 0x5bd1e995) >>> 0;
  for (let i = order.length - 1; i > 0; i--) {
    h = (Math.imul(h ^ (h >>> 15), 0x27d4eb2d) + 0x9e3779b9) >>> 0;
    const j = (h >>> 11) % (i + 1);
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return order[(race - 1) % order.length]!;
}

const skies = new Map<ThemeId, THREE.Texture>();

/** Ufukta sise karışan, tepede koyulaşan gök; gece temalarında yıldızlı (paylaşılır, temizlenmez) */
function skyOf(t: Theme): THREE.Texture {
  const old = skies.get(t.id);
  if (old) return old;
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const g = c.getContext('2d')!;
  const top = `#${new THREE.Color(t.sky).multiplyScalar(isNightTheme(t) ? 0.75 : 0.7).getHexString()}`;
  const grad = g.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, top);
  grad.addColorStop(0.38, t.sky);
  grad.addColorStop(0.5, t.fog.color);
  grad.addColorStop(1, t.fog.color);
  g.fillStyle = grad;
  g.fillRect(0, 0, 1024, 512);
  if (isNightTheme(t)) {
    g.fillStyle = '#fff';
    for (let i = 0; i < 420; i++) {
      const y = ((i * 0.61803) % 1) ** 1.3 * 225;
      g.globalAlpha = (0.3 + ((i * 0.377) % 1) * 0.7) * (1 - y / 240);
      g.beginPath();
      g.arc((i * 397.13) % 1024, y, i % 11 ? 0.7 : 1.3, 0, 7);
      g.fill();
    }
    g.globalAlpha = 1;
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  skies.set(t.id, tex);
  return tex;
}

/** Temanın gök, sis ve ışıklarıyla boş sahne (TV ve telefon aynı) */
export function themeScene(t: Theme): THREE.Scene {
  const scene = new THREE.Scene();
  scene.background = skyOf(t);
  scene.fog = new THREE.Fog(t.fog.color, t.fog.near, t.fog.far);
  const hemi = new THREE.HemisphereLight(t.hemi.sky, t.hemi.ground, t.hemi.intensity);
  const sun = new THREE.DirectionalLight(t.sun.color, t.sun.intensity);
  sun.position.set(t.sun.x, t.sun.y, t.sun.z);
  const fill = new THREE.DirectionalLight(t.fill.color, t.fill.intensity);
  fill.position.set(50, 20, 40);
  scene.add(hemi, sun, fill);
  return scene;
}

/** Ayar deposu anahtarı (TV'de, lobi ve test paneli yazar, oyun okur) */
/** Pist şeklinin tohumu: tema da katılır (aynı tohum farklı temada farklı pist; Karlı Şehir'de tohumun kendisi) */
export function trackSeed(seed: number, id: ThemeId): number {
  const salt: Record<ThemeId, number> = { kar: 0, bogaz: 0x3b9ac9ff, kapadokya: 0x6d2b79f5, neon: 0x1b873593 };
  return (seed ^ salt[id]) >>> 0;
}

/** Temanın pist üreteci ayarları (TV, telefon ve testler aynısını kullanır) */
export function loopOptions(id: ThemeId): LoopOptions {
  const sh = THEMES[id].shape;
  return {
    minRadius: T.minCurveRadius, minGap: T.minTrackGap, wiggle: sh.wiggle, aspect: sh.aspect,
    style: 'star', points: T.circuitPoints, depth: T.circuitDepth, deepChance: T.circuitDeepChance,
    minBends: T.minBends, minTurning: T.minTurning,
  };
}

/** Gece pisti mi (gök koyu): farlar yanar */
export function isNightTheme(t: Theme): boolean {
  const c = parseInt(t.sky.slice(1), 16);
  const lum = (0.299 * ((c >> 16) & 255) + 0.587 * ((c >> 8) & 255) + 0.114 * (c & 255)) / 255;
  return lum < 0.3;
}

export const THEME_STORE_KEY = 'yp_car_theme';
