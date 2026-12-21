/**
 * Film jeneriği: "mutlu son" klibi oynarken önünde aşağıdan yukarı kayan yazılar.
 * Klip yazıdan önce biterse yazı karanlık zeminde sürer. Boşluk: geç, P: duraklat (flow yönetir).
 */

/** Kullanıcı kararı (Aralık 18): video kaynakları dışında her şey Doruk Dülger; hesap kitap Levent Alpöge */
const CREW: [string, string][] = [
  ['Yapımcı', 'Doruk Dülger'],
  ['Yönetmen', 'Doruk Dülger'],
  ['Fikir', 'Doruk Dülger'],
  ['Oyun tasarımı', 'Doruk Dülger'],
  ['Program', 'Doruk Dülger'],
  ['Sanat ve grafik', 'Doruk Dülger'],
  ['Videoları bulan', 'Doruk Dülger'],
  ['Kurgu', 'Doruk Dülger'],
  ['Müzik seçimi', 'Doruk Dülger'],
  ['Test', 'Doruk Dülger'],
  ['Hesap kitap', 'Levent Alpöge'],
];

export interface Credits {
  /** Yazı sonuna kadar kaydı (ya da geçildi) */
  done: Promise<void>;
  /** Klip bitti: arka plan koyulaşsın, yazı sürsün */
  solo(): void;
  pause(paused: boolean): void;
  skip(): void;
  stop(): void;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

export function creditsRoll(seconds: number, data: { players: string[]; sources: string[]; /** Bu gece Film Karesi oynandı mı (TMDB kaynak yazısı) */ frames?: boolean }): Credits {
  const root = document.createElement('div');
  root.className = 'credits';
  const rows = (list: [string, string][]) => list.map(([role, who]) => `<div class="cr-row"><span>${esc(role)}</span><b>${esc(who)}</b></div>`).join('');
  root.innerHTML = `<div class="cr-inner">
    <div class="cr-title">🎄 Yılbaşı Partisi 🎄</div>
    <div class="cr-sub">bir Doruk Dülger oyunu</div>
    <div class="cr-block">${rows(CREW)}</div>
    ${data.players.length ? `<div class="cr-head">Oynayanlar</div><div class="cr-grid">${data.players.map((p) => `<span>${esc(p)}</span>`).join('')}</div>` : ''}
    ${data.sources.length ? `<div class="cr-head">Video kaynakları</div><div class="cr-grid small">${data.sources.map((s) => `<span>${esc(s)}</span>`).join('')}</div>` : ''}
    ${data.frames ? '<div class="cr-head">Film kareleri</div><div class="cr-grid small"><span>TMDB (themoviedb.org)</span><span>This product uses the TMDB API but is not endorsed or certified by TMDB.</span></div>' : ''}
    <div class="cr-end">🦁 Mutlu son 🦁</div>
  </div>`;
  document.body.append(root);
  const inner = root.querySelector<HTMLElement>('.cr-inner')!;
  const anim = inner.animate([{ transform: 'translateY(100vh)' }, { transform: 'translateY(-100%)' }], { duration: seconds * 1000, easing: 'linear', fill: 'forwards' });
  let finish!: () => void;
  const done = new Promise<void>((r) => (finish = r));
  anim.onfinish = () => finish();
  const stop = () => {
    anim.cancel();
    root.remove();
    finish();
  };
  return {
    done,
    solo: () => root.classList.add('solo'),
    pause: (p) => (p ? anim.pause() : anim.play()),
    skip: stop,
    stop,
  };
}
