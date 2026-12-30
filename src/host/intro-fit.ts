/** Bundan küçük yazı koltuktan okunmaz */
const SMALLEST = 0.6;
const STEP = 0.03;

/**
 * Tanıtım her ekrana sığar: anlatımı uzun oyunda (Hediye Bomba) ya da basık ekranda içerik, boşluklarıyla birlikte
 * sığana kadar küçülür. Kısa anlatımlı oyunlar tam boyda kalır.
 */
export function fitIntro(intro: HTMLElement) {
  const body = intro.querySelector<HTMLElement>('.intro-body');
  if (!body) return;
  const pad = getComputedStyle(intro);
  const wide = intro.clientWidth - parseFloat(pad.paddingLeft) - parseFloat(pad.paddingRight);
  const tall = intro.clientHeight - parseFloat(pad.paddingTop) - parseFloat(pad.paddingBottom);
  if (wide <= 0 || tall <= 0) return;
  for (let size = 1; ; size -= STEP) {
    intro.style.setProperty('--boy', size.toFixed(2));
    const chips = body.querySelector<HTMLElement>('.chips');
    if (size - STEP < SMALLEST || (body.offsetHeight <= tall && (chips?.scrollWidth ?? 0) <= wide)) return;
  }
}
