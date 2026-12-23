/** Oyuncunun düz (2B) resmi: 3B karakterle aynı renk ve şapka. TV listelerinde ve telefonda renk noktası yerine kullanılır. */
import { PLAYER_COLORS } from './constants';

const INK = '#231530';
const line = `stroke="${INK}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"`;

/** HAT_NAMES ile aynı sırada; gövdenin tepesi y≈25 */
const HATS: readonly string[] = [
  // Noel Baba
  `<path d="M13 27C17 8 34 1 47 9c6 4 7 9 6 14-5-6-9-5-10 4z" fill="#d81e3a" ${line}/><rect x="10" y="22" width="40" height="9" rx="4.5" fill="#fff" ${line}/><circle cx="53" cy="24" r="5.5" fill="#fff" ${line}/>`,
  // Silindir
  `<rect x="19" y="3" width="26" height="24" rx="2" fill="#3a3146" ${line}/><rect x="19" y="17" width="26" height="6" fill="#d81e3a"/><rect x="10" y="24" width="44" height="6" rx="3" fill="#3a3146" ${line}/>`,
  // Taç
  `<path d="M14 29 11 9l11 9L32 4l10 14 11-9-3 20z" fill="#ffc93c" ${line}/><circle cx="32" cy="22" r="3" fill="#d81e3a"/>`,
  // Bere
  `<path d="M12 28C12 6 52 6 52 28z" fill="#3a6bff" ${line}/><rect x="10" y="23" width="44" height="8" rx="4" fill="#fff" ${line}/><circle cx="32" cy="9" r="5.5" fill="#fff" ${line}/>`,
  // Pervaneli
  `<path d="M14 28C14 10 50 10 50 28z" fill="#ff8a1f" ${line}/><path d="M32 14V6" ${line}/><path d="M32 6C24 0 14 2 14 6s10 5 18 0c8 5 18 4 18 0S40 0 32 6z" fill="#23d5ff" ${line}/>`,
  // Geyik
  `<path d="M22 27C18 18 15 14 14 5M17 15 8 11M42 27c4-9 7-13 8-22M47 15l9-4" fill="none" stroke="${INK}" stroke-width="7" stroke-linecap="round"/><path d="M22 27C18 18 15 14 14 5M17 15 8 11M42 27c4-9 7-13 8-22M47 15l9-4" fill="none" stroke="#b9763f" stroke-width="3" stroke-linecap="round"/>`,
  // Parti
  `<path d="M17 29 37 3l10 25z" fill="#22c7e8" ${line}/><path d="m25 19 17-3M20 26l25-5" stroke="#fff" stroke-width="3"/><circle cx="37" cy="5" r="4.5" fill="#ff5fb8" ${line}/>`,
  // Aşçı
  `<path d="M18 28V18C6 16 10 3 21 7c3-7 19-7 22 0 11-4 15 9 3 11v10z" fill="#fff" ${line}/><path d="M18 23h28" ${line}/>`,
  // Hale
  `<ellipse cx="32" cy="14" rx="17" ry="6" fill="none" stroke="${INK}" stroke-width="8"/><ellipse cx="32" cy="14" rx="17" ry="6" fill="none" stroke="#ffe066" stroke-width="4"/>`,
  // Viking
  `<path d="M14 22C4 20 3 10 6 4c2 8 8 9 12 11M50 22c10-2 11-12 8-18-2 8-8 9-12 11" fill="#fff" ${line}/><path d="M13 29C13 8 51 8 51 29z" fill="#a9b3c6" ${line}/><path d="M32 13v16" ${line}/>`,
  // Kovboy
  `<path d="M19 26C19 8 24 5 28 8c3 2 5 2 8 0 4-3 9 0 9 18z" fill="#a8672f" ${line}/><path d="M4 21c8 11 48 11 56 0-1 14-55 14-56 0z" fill="#a8672f" ${line}/>`,
  // Fiyonk
  `<path d="M40 21 24 12v17zM40 21l16-9v17z" fill="#ff5fb8" ${line}/><circle cx="40" cy="21" r="4.5" fill="#ff5fb8" ${line}/>`,
];

export interface AvatarLook { colorIndex: number; hat: number }

export function avatarSvg(p: AvatarLook | undefined, cls = ''): string {
  const color = PLAYER_COLORS[p?.colorIndex ?? -1]?.hex ?? '#8e98b0';
  const hat = p?.hat ?? 1;
  const nose = hat % 12 === 5 ? `<circle cx="32" cy="50" r="4" fill="#d81e3a" ${line}/>` : '';
  return `<svg class="av${cls ? ` ${cls}` : ''}" viewBox="0 0 64 72" aria-hidden="true"><path d="M32 25c15 0 25 9 25 23 0 13-10 21-25 21S7 61 7 48c0-14 10-23 25-23z" fill="${color}" ${line}/>`
    + `<ellipse cx="17" cy="55" rx="4" ry="2.6" fill="#ff5f7e" opacity=".55"/><ellipse cx="47" cy="55" rx="4" ry="2.6" fill="#ff5f7e" opacity=".55"/>`
    + `<circle cx="23.5" cy="46" r="6" fill="#fff" stroke="${INK}" stroke-width="1.6"/><circle cx="40.5" cy="46" r="6" fill="#fff" stroke="${INK}" stroke-width="1.6"/><circle cx="24.5" cy="46.5" r="3.2" fill="${INK}"/><circle cx="39.5" cy="46.5" r="3.2" fill="${INK}"/>`
    + `<path d="M27 57q5 4.5 10 0" fill="none" ${line}/>${nose}${HATS[hat % 12]}</svg>`;
}
