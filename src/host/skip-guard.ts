/**
 * Yöneticinin "Geç" komutunu süzer. Komut hangi ekranda basıldığını taşımaz: ekran kendiliğinden değişmişse
 * ya da çift dokunulduysa ikinci komut, kimsenin görmediği yeni ekranı atlardı.
 */
export const SKIP_GUARD_MS = 700;

export class SkipGuard {
  private until = 0;

  /** Yeni ekran açıldı */
  block(now: number) {
    this.until = now + SKIP_GUARD_MS;
  }

  /** Komut geçerli mi; geçerliyse hemen ardından geleni durdurur */
  pass(now: number): boolean {
    if (now < this.until) return false;
    this.block(now);
    return true;
  }
}
