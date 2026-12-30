import { describe, expect, it } from 'vitest';
import { clearZoom } from '../src/host/clear-zoom';

const circle = (r: number) => Array.from({ length: 48 }, (_, k) => ({ x: Math.sin((k / 48) * Math.PI * 2) * r, y: Math.cos((k / 48) * Math.PI * 2) * r }));

describe('oyun alanı listenin altında kalmaz', () => {
  it('liste alana değmiyorsa görüntü küçülmez', () => {
    expect(clearZoom(circle(0.5), { x: -0.6, y: -0.2 })).toBe(1);
    // Köşedeki kısa liste yuvarlak alana değmez
    expect(clearZoom(circle(0.9), { x: -0.8, y: 0.7 })).toBe(1);
  });

  it('liste değiyorsa alan tam listenin yanına kadar küçülür', () => {
    const k = clearZoom(circle(0.8), { x: -0.6, y: -0.2 });
    expect(k * 0.8).toBeLessThanOrEqual(0.61);
    expect(k * 0.8).toBeGreaterThan(0.58);
  });

  it('çok geniş listede bile alan okunur boyda kalır', () => {
    expect(clearZoom(circle(0.9), { x: -0.1, y: -0.9 })).toBe(0.6);
  });
});
