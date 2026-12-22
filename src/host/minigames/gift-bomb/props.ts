/** Hediye Bomba'nın her haritada aynı olan eşyaları: hediye, kahve, nazar boncuğu. */
import * as THREE from 'three';
import { halo, Kit } from '../../../shared/kit';
import type { ItemKind } from './sim';

/** Patlayacak hediye: kutu, fiyonk, yanan fitil. Merkezi kutunun ortası. */
export function giftModel(): { group: THREE.Group; mats: THREE.MeshLambertMaterial[]; spark: THREE.Sprite } {
  const kit = new Kit();
  kit.mat('box', '#ff3f5e', 0, 0, 0, 1.7, 1.4, 1.7).mat('box', '#ff6a82', 0, 0.62, 0, 1.86, 0.34, 1.86);
  kit.mat('box', '#ffe27a', 0, 0.02, 0, 0.34, 1.46, 1.76).mat('box', '#ffe27a', 0, 0.02, 0, 1.76, 1.46, 0.34).mat('box', '#ffe27a', 0, 0.64, 0, 0.36, 0.36, 1.92).mat('box', '#ffe27a', 0, 0.64, 0, 1.92, 0.36, 0.36);
  for (const e of [-1, 1]) kit.mat('ball', '#ffe27a', e * 0.36, 1.02, 0, 0.7, 0.42, 0.42, { rz: e * 0.5 });
  kit.mat('cyl', '#3a2a35', 0.12, 1.3, 0, 0.1, 0.7, 0.1, { rz: -0.3 });
  const group = kit.build();
  const mats = group.children.map((c) => (c as THREE.Mesh).material as THREE.MeshLambertMaterial);
  const spark = halo('#ffb040', 1.6, 0.95);
  spark.position.set(0.24, 1.7, 0);
  group.add(spark);
  return { group, mats, spark };
}

/** Yerdeki eşya: Türk kahvesi (hız) ya da nazar boncuğu (kalkan) */
export function itemModel(kind: ItemKind): THREE.Group {
  const k = new Kit();
  if (kind === 'coffee') {
    k.mat('cyl', '#ffffff', 0, 0, 0, 2, 0.14, 2).mat('cyl', '#ffffff', 0, 0.55, 0, 1.15, 1, 1.15).mat('cyl', '#5a2f18', 0, 1.06, 0, 0.95, 0.04, 0.95).mat('ring', '#ffffff', 0.72, 0.6, 0, 0.6).mat('ring', '#ff6fb5', 0, 0.75, 0, 1.18, 1.18, 1, { rx: Math.PI / 2 });
  } else {
    const disc = (c: string, d: number, z: number) => k.mat('cyl', c, 0, 1, z, d, 0.3, d, { rx: Math.PI / 2 });
    disc('#1c46c8', 2, 0);
    for (const e of [1, -1]) {
      disc('#ffffff', 1.25, e * 0.04);
      disc('#7fd4ff', 0.85, e * 0.08);
      disc('#101428', 0.42, e * 0.12);
    }
  }
  return k.build();
}
