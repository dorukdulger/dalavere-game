/**
 * Telefonda oyuncunun kendi 3B görüntüsü: Zoomies (arena3d.ts) ve Pahalı Araba (arena-car.ts).
 * three.js yalnızca bu oyunlarda gerekir; ayrı parça olarak sonradan yüklenir, telefon paketi küçük kalır.
 */
export type ArenaKind = 'zoomies' | 'expensive-car';

export interface Arena {
  push(data: unknown): void;
  /** Düğme basıldı/bırakıldı: yerel tahmin gecikme hissettirmesin */
  button(id: string, down: boolean): void;
  destroy(): void;
}

/** Zoomies görüntüsünün kendi arayüzü (ayrık dönüş, dash) */
export interface ZoomArena {
  push(data: unknown): void;
  /** Yerel tahmin: SOL = −1, SAĞ = +1 */
  turn(delta: number): void;
  /** Dash'e basıldı (ekranda ZIP!) */
  boost(): void;
  destroy(): void;
}

type Mount = (box: HTMLElement, me: string | undefined) => Arena;

const loaders: Record<ArenaKind, () => Promise<Mount>> = {
  zoomies: () =>
    import('./arena3d').then((m) => (box: HTMLElement, me: string | undefined): Arena => {
      const z = m.mountArena3D(box, me);
      return {
        push: (d) => z.push(d),
        button(id, down) {
          if (!down) return;
          if (id === 'l' || id === 'r') z.turn(id === 'l' ? -1 : 1);
          else if (id === 'boost') z.boost();
        },
        destroy: () => z.destroy(),
      };
    }),
  'expensive-car': () => import('./arena-car').then((m) => m.mountCarArena),
};

/** Lobide boşken indir: oyun başlayınca beklemesin */
export function preloadArena() {
  for (const load of Object.values(loaders)) load().catch(() => {});
}

export function mountArena(box: HTMLElement, me: string | undefined, kind: ArenaKind): Arena {
  let impl: Arena | null = null;
  let gone = false;
  let last: unknown = null;
  const held = new Map<string, boolean>();
  const msg = document.createElement('div');
  msg.className = 'az-loading';
  msg.textContent = 'Görüntü yükleniyor…';
  box.append(msg);
  loaders[kind]()
    .then((mount) => {
      if (gone) return;
      msg.remove();
      impl = mount(box, me);
      for (const [id, down] of held) if (down) impl.button(id, true);
      if (last) impl.push(last);
    })
    .catch((e) => {
      msg.textContent = `Görüntü yüklenemedi (${String(e)}) · TV’ye bak 📺`;
    });
  return {
    push(d) {
      last = d;
      impl?.push(d);
    },
    button(id, down) {
      held.set(id, down);
      impl?.button(id, down);
    },
    destroy() {
      gone = true;
      impl?.destroy();
      msg.remove();
    },
  };
}
