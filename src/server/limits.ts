/**
 * Ağdaki bozuk ya da kötü niyetli bir cihaz geceyi bozamasın: güvenlik başlıkları, mesaj hızı ve bağlantı sayısı sınırı.
 * Sınırlar normal oyunun çok üstündedir; bir telefonun onlara takılması beklenmez.
 */

/** Her cevapta. no-referrer: adresteki ?tv= anahtarı başka yere sızmasın */
export const BASE_HEADERS: Record<string, string> = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'cross-origin-resource-policy': 'same-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
};

/**
 * Yalnız kendi dosyalarımız çalışır, dışarıya bağlantı kurulmaz. Geliştirme modunda verilmez (Vite satır içi betik ekler).
 * ws: ayrıca yazılı, çünkü eski Safari 'self' içinde saymıyor.
 */
export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "font-src 'self' data:",
  "connect-src 'self' ws: wss:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

/** Bir telefonun saniyede harcayabildiği hak ve birikebilen en fazla hak */
export const RATE_PER_SECOND = 200;
export const RATE_BURST = 400;
/** Herkese yayılan mesajlar (ad, renk, hazır, emoji...) girdiden pahalıdır */
export const BROADCAST_COST = 10;

/** Dolan kova: hak bitince mesaj yok sayılır. Girdi hep tam durumu taşıdığı için düşen mesaj takılı düğme bırakmaz. */
export class RateLimit {
  private tokens = RATE_BURST;
  private last: number;

  constructor(now: number) {
    this.last = now;
  }

  take(cost: number, now: number): boolean {
    this.tokens = Math.min(RATE_BURST, this.tokens + (Math.max(0, now - this.last) / 1000) * RATE_PER_SECOND);
    this.last = now;
    if (this.tokens < cost) return false;
    this.tokens -= cost;
    return true;
  }
}

/** Aynı adresten açık en fazla bağlantı. İkinci modemin arkasındaki bütün oda tek adres görünebilir, 12 kişinin üstünde kalmalı. */
export const MAX_SOCKETS_PER_ADDRESS = 30;
