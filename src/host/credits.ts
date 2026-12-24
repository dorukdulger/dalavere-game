/**
 * Film jeneriği: "mutlu son" klibi oynarken önünde aşağıdan yukarı kayan yazılar.
 * Klip yazıdan önce biterse yazı karanlık zeminde sürer. Boşluk: geç, P: duraklat (flow yönetir).
 */

import { escapeHtml as esc } from './board';
import { loadContent } from './minigames/_party/content';

/** Jeneriğin değiştirilebilen kısmı: content/jenerik-ozel.json (git'e girmez), yoksa buradaki */
export interface CreditList {
  subtitle: string;
  /** [görev, kişi] */
  crew: [string, string][];
}

/** Dosyadan değiştirilemez: her jeneriğin sonunda çıkar */
const OWNER = 'dorukdulger';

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
export const DEFAULT_CREDITS: CreditList = { subtitle: 'bir Doruk Dülger oyunu', crew: CREW };

const MAX_CREW = 40;
const text = (v: unknown): v is string => typeof v === 'string' && !!v.trim();

/** Eksik ya da bozuk alan varsayılana düşer; ekip satırlarından yalnız bozuk olan atlanır */
export function parseCredits(raw: unknown): CreditList {
  const r = (raw && typeof raw === 'object' ? raw : {}) as { subtitle?: unknown; crew?: unknown };
  const crew = (Array.isArray(r.crew) ? r.crew : []).filter((x): x is [string, string] => Array.isArray(x) && x.length === 2 && x.every(text)).slice(0, MAX_CREW);
  return {
    subtitle: typeof r.subtitle === 'string' ? r.subtitle.trim() : DEFAULT_CREDITS.subtitle,
    crew: crew.length ? crew : DEFAULT_CREDITS.crew,
  };
}

export const loadCredits = (): Promise<CreditList> => loadContent<unknown>('jenerik-ozel').then(parseCredits, () => DEFAULT_CREDITS);

export interface CreditsData {
  list: CreditList;
  players: string[];
  sources: string[];
  /** Bu gece Film Karesi oynandı mı (kaynak yazısı) */
  frames?: boolean;
}

export interface Credits {
  /** Yazı sonuna kadar kaydı (ya da geçildi) */
  done: Promise<void>;
  /** Klip bitti: arka plan koyulaşsın, yazı sürsün */
  solo(): void;
  pause(paused: boolean): void;
  skip(): void;
  stop(): void;
}

export function creditsHtml(data: CreditsData): string {
  const rows = (list: [string, string][]) => list.map(([role, who]) => `<div class="cr-row"><span>${esc(role)}</span><b>${esc(who)}</b></div>`).join('');
  return `<div class="cr-inner">
    <div class="cr-title">Yılbaşı Partisi</div>
    ${data.list.subtitle ? `<div class="cr-sub">${esc(data.list.subtitle)}</div>` : ''}
    <div class="cr-block">${rows(data.list.crew)}</div>
    ${data.players.length ? `<div class="cr-head">Oynayanlar</div><div class="cr-grid">${data.players.map((p) => `<span>${esc(p)}</span>`).join('')}</div>` : ''}
    ${data.sources.length ? `<div class="cr-head">Video kaynakları</div><div class="cr-grid small">${data.sources.map((s) => `<span>${esc(s)}</span>`).join('')}</div>` : ''}
    ${data.frames ? '<div class="cr-head">Film kareleri</div><div class="cr-grid small"><span>Filmlerin kendi fragmanlarından</span><span>Hakları yapımcılarına aittir</span></div>' : ''}
    <div class="cr-head">Proje sahibi</div><div class="cr-grid"><span>${OWNER}</span></div>
    <div class="cr-end">Mutlu son</div>
  </div>`;
}

export function creditsRoll(seconds: number, data: CreditsData): Credits {
  const root = document.createElement('div');
  root.className = 'credits';
  root.innerHTML = creditsHtml(data);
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
