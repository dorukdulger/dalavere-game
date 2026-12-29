/**
 * 2026 foto sunumu için telefondan foto yükleme.
 * Foto telefonda küçültülür (uzun kenar 1920, EXIF yönü uygulanır) ve webp (olmazsa jpeg) olarak gönderilir;
 * sunucu webp'ye çevirip saklar. Yüklemeler sırayla yapılır, düşen bir kez yeniden denenir.
 */
import { PLAYER_KEY_HEADER } from '../shared/protocol';
import { PHOTO_MAX_EDGE, PHOTO_MAX_PER_PLAYER, type PhotoInfo } from '../shared/photos';

export interface PhotoState {
  open: boolean;
  max: number;
  mine: PhotoInfo[];
}

interface Pending {
  key: number;
  file: File;
  /** Önizleme (küçültülmüş foto hazır olunca) */
  preview: string | null;
  status: 'prep' | 'up' | 'fail';
  error?: string;
  blob?: Blob;
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((res) => canvas.toBlob(res, type, quality));
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      res(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      rej(new Error('açılamadı'));
    };
    img.src = url;
  });
}

/** Fotoyu küçültür: uzun kenar ≤ 1920, webp (Safari üretemezse jpeg). Açılamazsa null. */
export async function shrinkPhoto(file: File): Promise<Blob | null> {
  let src: ImageBitmap | HTMLImageElement;
  let w: number;
  let h: number;
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    src = bmp;
    w = bmp.width;
    h = bmp.height;
  } catch {
    try {
      const img = await loadImage(file); // <img> EXIF yönünü kendisi uygular
      src = img;
      w = img.naturalWidth;
      h = img.naturalHeight;
    } catch {
      return null;
    }
  }
  if (!w || !h) return null;
  const k = Math.min(1, PHOTO_MAX_EDGE / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * k));
  canvas.height = Math.max(1, Math.round(h * k));
  const g = canvas.getContext('2d');
  if (!g) return null;
  g.drawImage(src, 0, 0, canvas.width, canvas.height);
  if ('close' in src) src.close();
  const webp = await toBlob(canvas, 'image/webp', 0.85);
  const out = webp && webp.type === 'image/webp' ? webp : await toBlob(canvas, 'image/jpeg', 0.85);
  canvas.width = canvas.height = 0; // iOS: tuval belleğini hemen bırak
  return out;
}

export class PhotoUploader {
  state: PhotoState = { open: false, max: PHOTO_MAX_PER_PLAYER, mine: [] };
  pending: Pending[] = [];
  /** Seçilenlerden sığmayanlar (bilgi notu için) */
  dropped = 0;
  private nextKey = 1;
  private busy = false;
  private listeners = new Set<() => void>();

  constructor(private me: () => { id: string; key: string } | null) {}

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private changed() {
    for (const fn of [...this.listeners]) fn();
  }

  setState(s: PhotoState) {
    this.state = s;
    this.changed();
  }

  get count(): number {
    return this.state.mine.length;
  }

  /** Daha kaç foto seçilebilir (yüklenmekte olanlar dahil) */
  get room(): number {
    return Math.max(0, this.state.max - this.count - this.pending.filter((p) => p.status !== 'fail').length);
  }

  get uploading(): boolean {
    return this.pending.some((p) => p.status !== 'fail');
  }

  addFiles(files: FileList | File[]) {
    const list = [...files].filter((f) => !f.type || f.type.startsWith('image/') || /\.(heic|heif|hif|avif|jpe?g|png|webp)$/i.test(f.name));
    const take = list.slice(0, this.room);
    this.dropped = list.length - take.length;
    for (const file of take) this.pending.push({ key: this.nextKey++, file, preview: null, status: 'prep' });
    this.changed();
    void this.pump();
  }

  retry(key: number) {
    const p = this.pending.find((x) => x.key === key);
    if (!p || p.status !== 'fail') return;
    if (this.room <= 0 && this.count >= this.state.max) return;
    p.status = p.blob ? 'up' : 'prep';
    p.error = undefined;
    this.changed();
    void this.pump();
  }

  discard(key: number) {
    const i = this.pending.findIndex((x) => x.key === key && x.status === 'fail');
    if (i < 0) return;
    const [p] = this.pending.splice(i, 1);
    if (p!.preview) URL.revokeObjectURL(p!.preview);
    this.changed();
  }

  async remove(id: string): Promise<void> {
    const me = this.me();
    if (!me) return;
    this.state = { ...this.state, mine: this.state.mine.filter((m) => m.id !== id) };
    this.changed();
    await fetch(`/api/photos/${encodeURIComponent(id)}?pid=${encodeURIComponent(me.id)}`, { method: 'DELETE', headers: { [PLAYER_KEY_HEADER]: me.key } }).catch(() => undefined);
  }

  /** Sırayla: küçült → yükle (telefonun belleği ve ağı yorulmasın) */
  private async pump() {
    if (this.busy) return;
    this.busy = true;
    try {
      for (;;) {
        const p = this.pending.find((x) => x.status === 'prep' || x.status === 'up');
        if (!p) break;
        if (!p.blob) {
          const blob = await shrinkPhoto(p.file).catch(() => null);
          // Telefon açamadıysa (ör. Android'de HEIC) olduğu gibi gönder; sunucu dener
          p.blob = blob ?? p.file;
          if (blob) p.preview = URL.createObjectURL(blob);
          p.status = 'up';
          this.changed();
        }
        const res = await this.upload(p.blob);
        if (res.ok) {
          const i = this.pending.indexOf(p);
          if (i >= 0) this.pending.splice(i, 1);
          if (p.preview) URL.revokeObjectURL(p.preview);
          if (!this.state.mine.some((m) => m.id === res.photo.id)) this.state = { ...this.state, mine: [...this.state.mine, res.photo] };
        } else {
          p.status = 'fail';
          p.error = res.error;
        }
        this.changed();
      }
    } finally {
      this.busy = false;
    }
  }

  private async upload(blob: Blob): Promise<{ ok: true; photo: PhotoInfo } | { ok: false; error: string }> {
    const me = this.me();
    if (!me) return { ok: false, error: 'Bağlantı yok' };
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const r = await fetch(`/api/photos?pid=${encodeURIComponent(me.id)}`, {
          method: 'POST',
          body: blob,
          headers: { 'content-type': blob.type || 'application/octet-stream', [PLAYER_KEY_HEADER]: me.key },
        });
        const data = (await r.json().catch(() => ({}))) as { photo?: PhotoInfo; error?: string };
        if (r.ok && data.photo) return { ok: true, photo: data.photo };
        // Sunucu reddettiyse (sınır, bozuk dosya) yeniden denemek boşuna
        if (r.status < 500) return { ok: false, error: data.error ?? 'Yüklenemedi' };
      } catch {
        /* ağ hatası: bir kez daha dene */
      }
      await new Promise((r) => setTimeout(r, 1200));
    }
    return { ok: false, error: 'Yüklenemedi' };
  }
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export interface PanelOptions {
  /** step: gecenin başındaki foto adımı (Bitti / Geç) · modal: sonradan ekleme (Kapat) */
  mode: 'step' | 'modal';
  onDone?: () => void;
  onClose?: () => void;
}

/** Foto seçme / önizleme / silme paneli. Durum değiştikçe kendini günceller. */
export function mountPhotoPanel(container: HTMLElement, up: PhotoUploader, opts: PanelOptions): { destroy(): void } {
  const root = el('div', `photo-panel ${opts.mode}`);
  const head = el('div', 'pp-head');
  head.append(el('h1', undefined, '2026 özetin'));
  head.append(el('p', undefined, `Yılın en güzel anları: gecenin sonunda hep birlikte büyük ekranda izleyeceğiz. En fazla ${up.state.max} foto.`));
  const grid = el('div', 'pp-grid');
  const note = el('div', 'pp-note');
  const input = el('input') as HTMLInputElement;
  input.type = 'file';
  input.accept = 'image/*';
  input.multiple = true;
  input.hidden = true;
  input.onchange = () => {
    if (input.files?.length) up.addFiles(input.files);
    input.value = '';
  };
  const pick = el('button', 'pp-pick');
  pick.onclick = () => input.click();
  const actions = el('div', 'pp-actions');
  const done = el('button', 'pp-done');
  done.onclick = () => (opts.mode === 'step' ? opts.onDone?.() : opts.onClose?.());
  actions.append(done);
  root.append(head, pick, input, grid, note, actions);
  container.append(root);

  const update = () => {
    const n = up.count;
    const full = up.room <= 0;
    pick.disabled = full || !up.state.open;
    pick.textContent = !up.state.open ? 'Foto yükleme kapandı' : full ? `✅ ${up.state.max}/${up.state.max} doldu` : n || up.pending.length ? `➕ Foto ekle (${n}/${up.state.max})` : '📷 Galeriden foto seç';
    grid.innerHTML = '';
    for (const m of up.state.mine) {
      const cell = el('div', 'pp-cell');
      const img = el('img');
      img.src = m.url;
      img.alt = '';
      img.loading = 'lazy';
      const x = el('button', 'pp-x', '✕');
      x.setAttribute('aria-label', 'Sil');
      x.onclick = () => void up.remove(m.id);
      cell.append(img, x);
      grid.append(cell);
    }
    for (const p of up.pending) {
      const cell = el('div', `pp-cell ${p.status}`);
      if (p.preview) {
        const img = el('img');
        img.src = p.preview;
        img.alt = '';
        cell.append(img);
      }
      const st = el('div', 'pp-st', p.status === 'prep' ? '⏳ Hazırlanıyor' : p.status === 'up' ? '⬆️ Yükleniyor' : `⚠️ ${p.error ?? 'Yüklenemedi'}`);
      cell.append(st);
      if (p.status === 'fail') {
        const row = el('div', 'pp-fail');
        const again = el('button', undefined, '↻ Tekrar');
        again.onclick = () => up.retry(p.key);
        const drop = el('button', undefined, '✕');
        drop.onclick = () => up.discard(p.key);
        row.append(again, drop);
        cell.append(row);
      }
      grid.append(cell);
    }
    note.textContent = up.dropped > 0 ? `En fazla ${up.state.max} foto: fazlası alınmadı.` : up.uploading ? 'Yükleniyor… Bu ekranda kalman gerekmiyor.' : '';
    if (opts.mode === 'step') {
      done.textContent = n || up.uploading ? (up.uploading ? 'Bitti ✅ (yükleme sürüyor)' : 'Bitti ✅') : 'Fotoğrafım yok, geç';
      done.className = n || up.uploading ? 'pp-done primary' : 'pp-done ghost';
    } else {
      done.textContent = 'Kapat';
      done.className = 'pp-done ghost';
    }
  };
  const off = up.onChange(update);
  update();
  return {
    destroy() {
      off();
      root.remove();
    },
  };
}
