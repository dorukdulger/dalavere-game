import * as THREE from 'three';
import { PLAYER_COLORS } from './constants';

const bodyMats = new Map<number, THREE.MeshStandardMaterial>();

/** Oyuncu renginde gövde malzemesi (karakter ve araba). Paylaşılır, silinmez. */
export function bodyMaterial(colorIndex: number): THREE.MeshStandardMaterial {
  let m = bodyMats.get(colorIndex);
  if (!m) {
    const hex = PLAYER_COLORS[colorIndex]?.hex ?? '#888888';
    m = new THREE.MeshStandardMaterial({ color: hex, metalness: 0.05, emissive: new THREE.Color(hex).multiplyScalar(0.12), roughness: 0.45 });
    bodyMats.set(colorIndex, m);
  }
  return m;
}

/** Şimdiye kadar oluşturulan gövde malzemeleri (sahne temizlenirken silinmesinler diye) */
export function bodyMaterials(): THREE.MeshStandardMaterial[] {
  return [...bodyMats.values()];
}
