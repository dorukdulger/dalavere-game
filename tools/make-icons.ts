/**
 * Uygulama ikonu: gülen telefon (kullanıcı seçimi, Aralık 24). Ana ekran PNG'lerini ve sekme ikonunu üretir.
 * Kullanım: npx tsx tools/make-icons.ts
 */
import { writeFileSync } from 'node:fs';
import sharp from 'sharp';

const INK = '#17133a';
const BLUE = '#5cd6f7';
const GOLD = '#ffdc85';
const line = (w: number) => `stroke="${INK}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;

const DEFS = '<defs><radialGradient id="z" cx=".5" cy=".42" r=".75"><stop offset="0" stop-color="#ff9bcd"/><stop offset=".6" stop-color="#ff6fb5"/><stop offset="1" stop-color="#d9468f"/></radialGradient></defs>';

/** Yüz oyundaki karakterlerle aynı (shared/avatar.ts) */
const FACE = `<g transform="translate(256 206) scale(.78)">
<ellipse cx="-86" cy="42" rx="22" ry="14" fill="#ff5f8e" opacity=".55"/><ellipse cx="86" cy="42" rx="22" ry="14" fill="#ff5f8e" opacity=".55"/>
<circle cx="-46" cy="0" r="34" fill="#fff" ${line(8)}/><circle cx="46" cy="0" r="34" fill="#fff" ${line(8)}/>
<circle cx="-41" cy="3" r="19" fill="${INK}"/><circle cx="41" cy="3" r="19" fill="${INK}"/>
<circle cx="-34" cy="-5" r="6.5" fill="#fff"/><circle cx="48" cy="-5" r="6.5" fill="#fff"/>
<path d="M-28 50Q0 78 28 50" fill="none" ${line(12)}/></g>`;

const PHONE = `<g transform="rotate(10 256 256)"><rect x="148" y="72" width="216" height="368" rx="44" fill="${INK}"/><rect x="166" y="92" width="180" height="328" rx="28" fill="${BLUE}"/>
${FACE}
<circle cx="211" cy="350" r="33" fill="#fff" ${line(9)}/><path d="M221 334v32l-26-16z" fill="${INK}"/>
<circle cx="301" cy="350" r="33" fill="${GOLD}" ${line(9)}/><path d="M291 334v32l26-16z" fill="${INK}"/></g>`;

const CONFETTI = `<rect x="82" y="143" width="28" height="14" rx="5" fill="#fff" transform="rotate(30 96 150)"/><rect x="406" y="323" width="28" height="14" rx="5" fill="#fff" transform="rotate(-30 420 330)"/>
<circle cx="100" cy="330" r="11" fill="${GOLD}"/><circle cx="416" cy="150" r="11" fill="${GOLD}"/><circle cx="104" cy="424" r="10" fill="${BLUE}"/><circle cx="408" cy="80" r="10" fill="${BLUE}"/>`;

const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">${DEFS}${body}</svg>\n`;

/** Köşeleri telefon yuvarlar: zemin kenara kadar dolu, telefon Android'in güvenli dairesinin içinde */
const HOME = svg(`<rect width="512" height="512" fill="url(#z)"/>${CONFETTI}${PHONE}`);
/** Sekmede 16-32 px: konfeti yok, telefon büyük */
const TAB = svg(`<rect width="512" height="512" rx="112" fill="url(#z)"/><g transform="translate(256 256) scale(1.24) translate(-256 -256)">${PHONE}</g>`);

for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180]] as const) {
  // Saydamlık yok: iPhone saydam yeri siyah gösterir
  await sharp(Buffer.from(HOME), { density: 144 }).resize(size, size).flatten({ background: '#ff6fb5' }).png({ compressionLevel: 9 }).toFile(`public/${name}`);
  console.log('yazıldı:', name);
}
writeFileSync('public/favicon.svg', TAB);
console.log('yazıldı: favicon.svg');
