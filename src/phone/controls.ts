import { INPUT_HZ } from '../shared/constants';
import { hslToCss } from '../shared/color';
import { SIZE_MIN, SIZE_SPAN, type ControlLayout, type PlayerInput, type Summary } from '../shared/protocol';
import { suggestItems } from '../shared/text';
import { mountArena, type Arena } from './arena';

const STICK_RADIUS = 56;

export interface Controls {
  destroy(): void;
  /** TV'den gelen canlı durum (arena varsa) */
  stream?(data: unknown): void;
  /** Cevap geri çevrildi: kutu boşalsın, silmeden yenisi yazılsın */
  clearText?(): void;
}

/**
 * Aynı key'li düzen yeniden kurulunca (ör. ipucu değişti) kaydırıcı/yazı kaybolmasın. Yalnız ekrandaki düzeninki tutulur:
 * soru numaraları her oyunda baştan başlar, eski oyunun cevabı yeni soruda çıkmasın (kullanıcı, Aralık 23).
 */
const memory = new Map<string, { values: Record<string, number>; text: string }>();

/** Ton, doygunluk, açıklık (0,5 = saf renk, 1 = beyaz) */
const hsl = (h: number, s: number, l: number) => hslToCss({ h, s, l });

/**
 * Veriden kontrol yüzeyi kurar. Pointer Events ile parmak başına pointerId takibi yapar,
 * böylece iki düğme aynı anda çalışır. Değişince (en fazla 30 Hz) TAM durumu yollar.
 */
export function mountControls(container: HTMLElement, layout: ControlLayout, send: (state: PlayerInput) => void, playerId?: string): Controls {
  const pad = document.createElement('div');
  pad.className = layout.exact ? 'pad tek' : 'pad';
  container.append(pad);

  for (const key of memory.keys()) if (key !== layout.key) memory.delete(key);
  const mem = layout.key ? memory.get(layout.key) : undefined;
  const state: PlayerInput = { stick: { x: 0, y: 0 }, buttons: {} };
  if (layout.sliders?.length) {
    state.values = {};
    for (const sl of layout.sliders) state.values[sl.id] = mem?.values[sl.id] ?? sl.value ?? 0.5;
  }
  if (layout.text) state.text = mem?.text ?? '';
  const remember = () => {
    if (layout.key) memory.set(layout.key, { values: { ...(state.values ?? {}) }, text: state.text ?? '' });
  };

  const pointers = new Map<number, { kind: 'stick' } | { kind: 'btn'; id: string } | { kind: 'slider'; id: string; track: HTMLElement }>();
  const btnEls = new Map<string, HTMLElement>();
  const cleanups: (() => void)[] = [];

  // ---------------------------------------------------------- kilitli
  if (layout.locked) {
    const msg = document.createElement('div');
    msg.className = 'locked';
    if (layout.swatches?.length) {
      const row = document.createElement('div');
      row.className = 'swatches';
      for (const sw of layout.swatches) {
        const cell = document.createElement('div');
        cell.innerHTML = '<i></i><span></span>';
        (cell.firstChild as HTMLElement).style.background = sw.color;
        cell.querySelector('span')!.textContent = sw.label;
        row.append(cell);
      }
      msg.append(row);
    }
    msg.append(document.createTextNode(layout.locked));
    pad.append(msg);
    if (layout.fill) {
      pad.classList.add('filled');
      pad.style.background = layout.fill;
    }
  }

  const column = !layout.locked && (layout.grid || layout.sliders?.length || layout.text || layout.summary);
  pad.classList.toggle('col', !!column);

  // ---------------------------------------------------------- düğmelerin üstünde özet kartı
  if (!layout.locked && layout.summary) pad.append(renderSummary(layout.summary));

  // ---------------------------------------------------------- önizleme (renk / boyut)
  let preview: HTMLElement | null = null;
  let shape: HTMLElement | null = null;
  if (!layout.locked && layout.colorPreview) {
    preview = document.createElement('div');
    preview.className = 'color-preview';
    pad.append(preview);
  }
  if (!layout.locked && layout.sizePreview) {
    preview = document.createElement('div');
    preview.className = 'size-frame';
    shape = document.createElement('div');
    shape.className = `size-shape ${layout.sizePreview}`;
    preview.append(shape);
    pad.append(preview);
  }

  // ---------------------------------------------------------- kaydırıcılar
  const sliderEls = new Map<string, { track: HTMLElement; fill: HTMLElement; knob: HTMLElement }>();
  if (!layout.locked) {
    for (const sl of layout.sliders ?? []) {
      const row = document.createElement('div');
      row.className = 'slider';
      const label = document.createElement('span');
      label.className = 'slabel';
      label.textContent = sl.label;
      const track = document.createElement('div');
      track.className = 'strack';
      const fill = document.createElement('div');
      fill.className = 'sfill';
      const knob = document.createElement('div');
      knob.className = 'sknob';
      track.append(fill, knob);
      row.append(label, track);
      pad.append(row);
      sliderEls.set(sl.id, { track, fill, knob });
      track.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        track.setPointerCapture(e.pointerId);
        pointers.set(e.pointerId, { kind: 'slider', id: sl.id, track });
        setSlider(sl.id, e.clientX, track);
      });
      track.addEventListener('pointermove', (e) => {
        const p = pointers.get(e.pointerId);
        if (p?.kind === 'slider') setSlider(p.id, e.clientX, p.track);
      });
    }
  }

  function setSlider(id: string, clientX: number, track: HTMLElement) {
    const r = track.getBoundingClientRect();
    const v = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
    state.values![id] = Math.round(v * 1000) / 1000;
    paintSliders();
    remember();
    schedule();
  }

  function paintSliders() {
    const vals = state.values ?? {};
    for (const [id, el] of sliderEls) {
      const v = vals[id] ?? 0;
      el.knob.style.left = `${v * 100}%`;
      el.fill.style.width = layout.colorPreview ? '0' : `${v * 100}%`;
    }
    if (layout.colorPreview) {
      const h = vals.h ?? 0, sat = vals.s ?? 0, l = vals.l ?? 0.5;
      const color = hsl(h, sat, l);
      if (preview) preview.style.background = color;
      const hueStops = Array.from({ length: 7 }, (_, i) => hsl(i / 6, Math.max(0.2, sat), Math.min(0.75, Math.max(0.3, l)))).join(',');
      sliderEls.get('h')?.track.style.setProperty('background', `linear-gradient(90deg, ${hueStops})`);
      sliderEls.get('s')?.track.style.setProperty('background', `linear-gradient(90deg, ${hsl(h, 0, l)}, ${hsl(h, 1, l)})`);
      sliderEls.get('l')?.track.style.setProperty('background', `linear-gradient(90deg, #000, ${hsl(h, sat, 0.5)}, #fff)`);
      for (const el of sliderEls.values()) el.knob.style.background = color;
    }
    if (shape && layout.sizePreview) {
      const frac = SIZE_MIN + SIZE_SPAN * (vals.size ?? 0);
      const pct = `${frac * 100}%`;
      if (layout.sizePreview === 'bar') {
        shape.style.width = pct;
        shape.style.height = '10%';
      } else {
        shape.style.width = pct;
        shape.style.height = pct;
      }
    }
  }

  // ---------------------------------------------------------- yazı (+ öneri listesi)
  let inlineSubmit: HTMLElement | null = null;
  let clearText: (() => void) | null = null;
  if (!layout.locked && layout.text) {
    const row = document.createElement('div');
    row.className = 'answer-row';
    // Serbest cevap satıra sığmayınca alta geçer, kutu büyür (Aralık 30: uzun cevabın başı görünmüyordu)
    const wraps = !layout.text.numeric && !layout.text.suggestions;
    const input = document.createElement(wraps ? 'textarea' : 'input');
    if (input instanceof HTMLTextAreaElement) input.rows = 1;
    input.className = 'answer-input';
    input.placeholder = layout.text.placeholder;
    input.maxLength = layout.text.maxLength;
    input.autocomplete = 'off';
    input.autocapitalize = 'off';
    input.spellcheck = false;
    input.enterKeyHint = 'send';
    if (layout.text.numeric && input instanceof HTMLInputElement) {
      input.inputMode = 'numeric';
      input.pattern = '[0-9]*';
    }
    input.value = state.text ?? '';
    row.append(input);
    pad.append(row);
    const fit = () => {
      if (!wraps) return;
      input.style.height = 'auto';
      input.style.height = `${input.scrollHeight}px`;
    };
    if (wraps) {
      window.addEventListener('resize', fit); // telefon yan çevrilince satır sayısı değişir
      cleanups.push(() => window.removeEventListener('resize', fit));
      requestAnimationFrame(fit); // yeniden kurulan ekranda yazı hazır gelir; ölçü GÖNDER eklendikten sonra belli olur
    }
    inlineSubmit = row;
    const sugg = document.createElement('div');
    sugg.className = 'sugg';
    pad.append(sugg);
    const list = layout.text.suggestions ?? [];
    const renderSugg = () => {
      sugg.innerHTML = '';
      if (!list.length || !input.value.trim()) return;
      const items = suggestItems(list, input.value, 8); // en uzun seri 8 film (Harry Potter)
      // Tam yazılmış olanı tekrar önerme
      if (items.length === 1 && items[0]!.name === input.value) return;
      for (const { name, via } of items) {
        const b = document.createElement('button');
        b.className = 'sug';
        b.textContent = name;
        if (via) b.append(Object.assign(document.createElement('small'), { textContent: via }));
        // pointerdown'da seç: klavye kapanmasın
        b.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          input.value = name;
          state.text = name;
          remember();
          schedule();
          renderSugg();
        });
        sugg.append(b);
      }
    };
    input.addEventListener('input', () => {
      // Yapıştırılan yazıdaki satır sonları boşluk olur
      if (/[\r\n]/.test(input.value)) input.value = input.value.replace(/[\r\n]+/g, ' ');
      fit();
      state.text = input.value;
      remember();
      schedule();
      renderSugg();
    });
    const box: HTMLElement = input; // iki tür kutunun ortak olayları
    box.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        tapButton('submit');
      }
    });
    // Bazı Android klavyeleri Enter'ı tuş olarak değil doğrudan satır sonu olarak yollar
    box.addEventListener('beforeinput', (e) => {
      if (e.inputType !== 'insertLineBreak' && e.inputType !== 'insertParagraph') return;
      e.preventDefault();
      tapButton('submit');
    });
    renderSugg();
    // Kutuyu telefon kendisi boşaltmaz: bağlantı koptuysa ya da oyun duraklatıldıysa cevap TV'ye ulaşmamıştır
    clearText = () => {
      input.value = state.text = '';
      fit();
      remember();
      renderSugg();
    };
    setTimeout(() => input.focus(), 50);
  }

  // ---------------------------------------------------------- yön çubuğu & düğmeler
  let stickZone: HTMLElement | null = null;
  let base: HTMLElement | null = null;
  let knob: HTMLElement | null = null;
  let origin = { x: 0, y: 0 };
  const left = document.createElement('div');
  left.className = 'side';
  const right = document.createElement('div');
  right.className = 'side';
  const center = document.createElement('div');
  center.className = 'side center';
  const grid = document.createElement('div');
  grid.className = layout.grid ? 'choices' : 'btnrow';

  let arena: Arena | null = null;
  if (!layout.locked) {
    if (column) pad.append(grid);
    else if (layout.arena) {
      // Tam ekran 3B görüntü; altta üstüne binen büyük düğmeler (SOL · DASH/GÜÇ · SAĞ)
      pad.classList.add('arena');
      const box = document.createElement('div');
      box.className = 'arena-box';
      const row = document.createElement('div');
      row.className = 'arena-row';
      row.append(left, center, right);
      pad.append(box, row);
      arena = mountArena(box, playerId, layout.arena);
      cleanups.push(() => arena?.destroy());
    } else pad.append(left, center, right);

    if (layout.stick && !column) {
      stickZone = document.createElement('div');
      stickZone.className = 'stick-zone';
      stickZone.innerHTML = '<div class="label"><i></i>Parmağını sürükle</div>';
      base = document.createElement('div');
      base.className = 'stick-base';
      knob = document.createElement('div');
      knob.className = 'stick-knob';
      stickZone.append(base, knob);
      left.append(stickZone);
      stickZone.addEventListener('pointerdown', (e) => {
        if ([...pointers.values()].some((p) => p.kind === 'stick')) return;
        e.preventDefault();
        stickZone!.setPointerCapture(e.pointerId);
        pointers.set(e.pointerId, { kind: 'stick' });
        const r = stickZone!.getBoundingClientRect();
        origin = { x: e.clientX - r.left, y: e.clientY - r.top };
        base!.style.display = knob!.style.display = 'block';
        base!.style.left = `${origin.x}px`;
        base!.style.top = `${origin.y}px`;
        moveStick(e);
      });
      stickZone.addEventListener('pointermove', (e) => {
        if (pointers.get(e.pointerId)?.kind === 'stick') moveStick(e);
      });
    }

    for (const b of layout.buttons) {
      const el = document.createElement('button');
      el.className = 'btn';
      if (layout.arena) {
        // Yuvarlak düğme: büyük simge + küçük yazı ("◀ SOL" → ◀ / SOL); dokunma alanı tüm sütun
        const [icon, ...rest] = b.label.split(' ');
        const orb = document.createElement('span');
        orb.className = 'orb';
        orb.innerHTML = '<b></b><small></small>';
        orb.firstElementChild!.textContent = icon ?? '';
        orb.lastElementChild!.textContent = rest.join(' ');
        el.append(orb);
      } else if (column) el.textContent = b.label;
      else {
        // Dokunma alanı bütün sütun, görünen düğme altta (başparmağın durduğu yer)
        const cap = document.createElement('span');
        cap.className = 'cap';
        cap.textContent = b.label;
        el.append(cap);
      }
      if (b.color) {
        el.style.setProperty('--c', b.color);
        if (textOn(b.color) !== '#fff') el.classList.add('acik');
      }
      if (b.variant === 'card') el.classList.add('answer-card');
      else if (b.label.length > 14) el.classList.add('long');
      if (inlineSubmit && b.id === 'submit') {
        el.classList.add('inline');
        inlineSubmit.append(el);
      } else (column ? grid : b.side === 'left' ? left : b.side === 'center' ? center : right).append(el);
      btnEls.set(b.id, el);
      state.buttons[b.id] = false;
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        // Kullanıcı (Aralık 23): süre oyununda düğmenin yanına değmek de basmak sayılıyordu
        if (layout.exact && el.firstElementChild && !el.firstElementChild.contains(e.target as Node)) return;
        el.setPointerCapture(e.pointerId);
        pointers.set(e.pointerId, { kind: 'btn', id: b.id });
        setButton(b.id, true);
        try {
          navigator.vibrate?.(12);
        } catch {
          /* iPhone'da yok */
        }
      });
    }
    if (!left.childElementCount) left.remove();
    if (!center.childElementCount) center.remove();
    if (!right.childElementCount) right.remove();
  }

  function moveStick(e: PointerEvent) {
    const r = stickZone!.getBoundingClientRect();
    let dx = e.clientX - r.left - origin.x;
    let dy = e.clientY - r.top - origin.y;
    const len = Math.hypot(dx, dy);
    if (len > STICK_RADIUS) {
      dx = (dx / len) * STICK_RADIUS;
      dy = (dy / len) * STICK_RADIUS;
    }
    knob!.style.left = `${origin.x + dx}px`;
    knob!.style.top = `${origin.y + dy}px`;
    const x = dx / STICK_RADIUS;
    const y = -dy / STICK_RADIUS;
    const dead = Math.hypot(x, y) < 0.12;
    state.stick = { x: dead ? 0 : round(x), y: dead ? 0 : round(y) };
    schedule();
  }

  function setButton(id: string, down: boolean) {
    if (state.buttons[id] === down) return;
    state.buttons[id] = down;
    arena?.button(id, down);
    btnEls.get(id)?.classList.toggle('down', down);
    flush(); // basış hemen gitsin
  }

  /** Klavyeden "Gönder": bas-bırak */
  function tapButton(id: string) {
    setButton(id, true);
    setTimeout(() => setButton(id, false), 80);
  }

  function release(pointerId: number) {
    const p = pointers.get(pointerId);
    if (!p) return;
    pointers.delete(pointerId);
    if (p.kind === 'btn') {
      if (![...pointers.values()].some((o) => o.kind === 'btn' && o.id === p.id)) setButton(p.id, false);
    } else if (p.kind === 'stick') {
      state.stick = { x: 0, y: 0 };
      if (base && knob) base.style.display = knob.style.display = 'none';
      schedule();
    }
  }

  function releaseAll() {
    for (const id of [...pointers.keys()]) release(id);
  }

  const onUp = (e: PointerEvent) => release(e.pointerId);
  pad.addEventListener('pointerup', onUp);
  pad.addEventListener('pointercancel', onUp);
  pad.addEventListener('lostpointercapture', onUp);
  const onHide = () => releaseAll();
  window.addEventListener('blur', onHide);
  document.addEventListener('visibilitychange', onHide);
  pad.addEventListener('contextmenu', (e) => e.preventDefault());

  // Gönderim: değişiklik olunca en fazla 30 Hz, ayrıca her 400 ms'de bir tam durum.
  let lastSent = 0;
  let pending = 0;
  const minGap = 1000 / INPUT_HZ;
  function schedule() {
    const wait = minGap - (performance.now() - lastSent);
    if (wait <= 0) return flush();
    if (!pending) pending = window.setTimeout(flush, Math.max(0, wait));
  }
  function flush() {
    clearTimeout(pending);
    pending = 0;
    lastSent = performance.now();
    const msg: PlayerInput = { stick: { ...state.stick }, buttons: { ...state.buttons } };
    if (state.values) msg.values = { ...state.values };
    if (state.text !== undefined) msg.text = state.text;
    send(msg);
  }
  const keepAlive = window.setInterval(flush, 400);
  paintSliders();
  if (grid.querySelector('.answer-card')) {
    fitCards(grid);
    const ro = new ResizeObserver(() => fitCards(grid));
    ro.observe(grid);
    cleanups.push(() => ro.disconnect());
  }
  requestAnimationFrame(() => paintSliders()); // önizleme ölçüleri yerleşimden sonra belli olur
  const onResize = () => paintSliders();
  window.addEventListener('resize', onResize);
  cleanups.push(() => window.removeEventListener('resize', onResize));
  flush();

  return {
    destroy() {
      releaseAll();
      flush();
      clearInterval(keepAlive);
      clearTimeout(pending);
      window.removeEventListener('blur', onHide);
      document.removeEventListener('visibilitychange', onHide);
      cleanups.forEach((c) => c());
      pad.remove();
    },
    stream(data: unknown) {
      arena?.push(data);
    },
    clearText() {
      clearText?.();
    },
  };
}

/** Cevap kartları (Dedikodu oylaması): yazı, bütün kartlara sığan en büyük puntoda; kısa cevap biraz daha iri olabilir */
function fitCards(grid: HTMLElement) {
  const cards = [...grid.querySelectorAll<HTMLElement>('.answer-card')];
  const fits = (c: HTMLElement) => c.scrollHeight <= c.clientHeight + 1 && c.scrollWidth <= c.clientWidth + 1;
  let px = 32;
  const all = (size: number) => {
    for (const c of cards) c.style.fontSize = `${size}px`;
    return cards.every(fits);
  };
  while (px > 14 && !all(px)) px--;
  for (const c of cards) {
    let own = Math.min(32, px + 6);
    while (own > px && (c.style.fontSize = `${own}px`) && !fits(c)) own--;
    c.style.fontSize = `${own}px`;
  }
}

const round = (v: number) => Math.round(v * 100) / 100;

/** Açık renk üstünde koyu, koyu renk üstünde beyaz yazı */
function textOn(hex: string): string {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return '#fff';
  const [r, g, b] = [m[1], m[2], m[3]].map((h) => parseInt(h!, 16) / 255) as [number, number, number];
  return 0.299 * r + 0.587 * g + 0.114 * b > 0.6 ? '#111' : '#fff';
}

/** Biçimli özet kartı (ör. Dedikodu tur sonucu) */
function renderSummary(s: Summary): HTMLElement {
  const div = (cls: string, text?: string) => {
    const d = document.createElement('div');
    d.className = cls;
    if (text !== undefined) d.textContent = text;
    return d;
  };
  const box = div('summary');
  if (s.big) box.append(div(`sum-big${s.dim ? ' dim' : ''}`, s.big));
  for (const r of s.rows ?? []) {
    const row = div(`sum-row${r.small ? ' small' : ''}`);
    row.append(div('sum-label', r.label));
    if (r.chips?.length) {
      const chips = div('sum-chips');
      for (const c of r.chips) {
        const chip = div('sum-chip', c.label);
        chip.style.background = c.color;
        chip.style.color = textOn(c.color);
        chips.append(chip);
      }
      row.append(chips);
    }
    if (r.text) row.append(div(r.quote ? 'sum-quote' : 'sum-text', r.text));
    box.append(row);
  }
  if (s.foot) box.append(div('sum-foot', s.foot));
  return box;
}
