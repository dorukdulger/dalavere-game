/**
 * Oyun alanı ekranın ortasında dururken sol üstteki listeye değmesin diye görüntü ne kadar küçülmeli? (1: hiç)
 * points: alanın çevresi, list: listenin sağ alt köşesi. Hepsi ekranın ortasına göre -1..1, y yukarı.
 */
export function clearZoom(points: { x: number; y: number }[], list: { x: number; y: number }, min = 0.6): number {
  for (let k = 1; k > min; k -= 0.01) if (!points.some((p) => p.x * k < list.x && p.y * k > list.y)) return k;
  return min;
}
