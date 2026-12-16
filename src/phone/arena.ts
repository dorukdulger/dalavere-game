/**
 * Zoomies: telefonda oyuncunun kendi 3B görüntüsü (arena3d.ts).
 * three.js yalnızca bu oyunda gerekir; ayrı parça olarak sonradan yüklenir, telefon paketi küçük kalır.
 */
export interface Arena {
  push(data: unknown): void;
  /** Yerel tahmin: SOL = −1, SAĞ = +1 */
  turn(delta: number): void;
  /** Dash'e basıldı (ekranda ZIP!) */
  boost(): void;
  destroy(): void;
}

const load = () => import('./arena3d');

/** Lobide boşken indir: oyun başlayınca beklemesin */
export function preloadArena() {
  load().catch(() => {});
}

export function mountArena(box: HTMLElement, me: string | undefined): Arena {
  let impl: Arena | null = null;
  let gone = false;
  let last: unknown = null;
  const msg = document.createElement('div');
  msg.className = 'az-loading';
  msg.textContent = 'Arena yükleniyor…';
  box.append(msg);
  load()
    .then((m) => {
      if (gone) return;
      msg.remove();
      impl = m.mountArena3D(box, me);
      if (last) impl.push(last);
    })
    .catch((e) => {
      msg.textContent = `Arena yüklenemedi (${String(e)}) · TV’ye bak 📺`;
    });
  return {
    push(d) {
      last = d;
      impl?.push(d);
    },
    turn: (d) => impl?.turn(d),
    boost: () => impl?.boost(),
    destroy() {
      gone = true;
      impl?.destroy();
      msg.remove();
    },
  };
}
