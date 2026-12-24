/** Sıralama tablosu satırları: gecenin puan tablosu ve oyun içi ara sıralama aynı görünür. */
import { avatarSvg } from '../shared/avatar';
import type { PlayerInfo } from '../shared/protocol';

export interface BoardRow {
  info: PlayerInfo | undefined;
  place: number;
  /** Bu turda kazandığı (ör. "+4") */
  gain?: string;
  total: string | number;
  /** Satırın durduğu sıra (canlandırmada eski sırası) */
  index: number;
  /** İsmin yanında küçük not */
  note?: string;
  /** ▲2 / ▼1 (hazır HTML) */
  arrow?: string;
}

export function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
}

export function boardRow(r: BoardRow): string {
  const p = r.info;
  return `<div class="r${r.place === 1 ? ' first' : ''}" style="transform:translateY(calc(var(--rh) * ${r.index}))">
      <span class="pl">${r.place}</span>${avatarSvg(p)}
      <span class="nm">${escapeHtml(p?.name ?? '?')}${p && !p.connected ? ' 📴' : ''}${r.note ? ` <small>${escapeHtml(r.note)}</small>` : ''}</span>
      <span class="arrow">${r.arrow ?? ''}</span>
      <span class="gain">${r.gain ?? ''}</span><span class="tot">${r.total}</span></div>`;
}

/** Tablo neyin tablosu: tek oyunun mu, gecenin mi. gameId: oyunun rengi */
export interface BoardOf { scope: string; gameId?: string }

/** Oyunun etiketi: klipte, tabloda ve telefonda aynı yazar */
export const inGame = (title: string) => `${title} oyununda`;

/** title ve small hazır metin (kaçışı burada yapılır) */
export function boardHtml(title: string, small: string, rows: BoardRow[], of: BoardOf): string {
  const n = Math.max(1, rows.length);
  return `<div class="board"${of.gameId ? ` data-game="${of.gameId}"` : ''}><h2><span class="scope${of.gameId ? '' : ' genel'}">${escapeHtml(of.scope)}</span>${escapeHtml(title)}${small ? `<small>${escapeHtml(small)}</small>` : ''}</h2>
      <div class="rows" style="--rh: min(3.9rem, calc((100vh - 13rem) / ${n})); height: calc(var(--rh) * ${rows.length})">${rows.map(boardRow).join('')}</div></div>`;
}

/** Satırlar yeni sıralarına kayar, toplamlar eskisinden yenisine sayar. totals: satır sırasıyla [eski, yeni] */
export function settleBoard(root: ParentNode, totals: [number, number][]) {
  root.querySelectorAll<HTMLElement>('.rows .r').forEach((el, i) => {
    el.style.transform = `translateY(calc(var(--rh) * ${i}))`;
    el.querySelector('.arrow')?.classList.add('show');
    countUp(el.querySelector('.tot') as HTMLElement, ...totals[i]!);
  });
}

function countUp(el: HTMLElement, from: number, to: number) {
  const t0 = performance.now();
  const step = () => {
    const k = Math.min(1, (performance.now() - t0) / 900);
    el.textContent = String(Math.round(from + (to - from) * k));
    if (k < 1) requestAnimationFrame(step);
  };
  step();
}

/** Sıra değişimi oku: from ve to 1'den */
export function moveArrow(from: number, to: number): string {
  return from > to ? `<b class="up">▲${from - to}</b>` : from < to ? `<b class="down">▼${to - from}</b>` : '';
}
