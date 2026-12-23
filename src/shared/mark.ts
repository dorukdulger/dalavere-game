/**
 * Anlatım satırlarında renkli vurgu (kullanıcı, Aralık 23: "önemli direktifler renkli olmalı").
 * [GÜÇ] → düğme gibi, *hızlı kalkış* → altın yazı. TV ve telefon aynısını kullanır.
 */
const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

export function markHtml(text: string): string {
  return esc(text).replace(/\[([^\]]+)\]/g, '<b class="tus">$1</b>').replace(/\*([^*]+)\*/g, '<b class="vurgu">$1</b>');
}
