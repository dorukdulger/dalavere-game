/**
 * İşletim sisteminin "duraklat" komutu (⏯ tuşu, kulaklık, macOS'un ortak medya kontrolü) klipleri dondurmasın.
 * Komutu kimse üstlenmezse tarayıcı çalan videoyu kendisi duraklatır ve oyun bunu bilmez: klip ilk karede kalır.
 * Üstlenip bir şey yapmamak yeter; oyunu duraklatmak P tuşunun işi.
 */
export function ignoreMediaKeys(session: Pick<MediaSession, 'setActionHandler'> | undefined = navigator.mediaSession) {
  for (const action of ['play', 'pause', 'stop'] as const) {
    try {
      session?.setActionHandler(action, () => undefined);
    } catch {
      /* eski tarayıcı bu komutu tanımıyor */
    }
  }
}
