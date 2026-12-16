/** Telefon ve büyük ekran AYNI formülü kullanır: renk her yerde aynı hesaplanır. */
export interface HSB { h: number; s: number; b: number }

export function hsbToRgb({ h, s, b }: HSB): [number, number, number] {
  const f = (n: number) => {
    const k = (n + h * 6) % 6;
    return b - b * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return [f(5), f(3), f(1)];
}

export function hsbToCss(c: HSB): string {
  const [r, g, b] = hsbToRgb(c);
  return `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`;
}

/** Ton-Doygunluk-Açıklık: açıklık 0 = siyah, 0,5 = saf renk, 1 = beyaz (parlaklık sezgisel olsun diye) */
export interface HSL { h: number; s: number; l: number }

export function hslToRgb({ h, s, l }: HSL): [number, number, number] {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h * 12) % 12;
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0), f(8), f(4)];
}

export function hslToCss(c: HSL): string {
  const [r, g, b] = hslToRgb(c);
  return `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`;
}
