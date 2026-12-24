/** Tanıtımda çoğunluk hazır olunca kalanlar bu kadar beklenir (sn) */
export const INTRO_WAIT = 30;

/** Geri sayım başlasın mı: bağlı gerçek telefonların yarısından fazlası "Hazırım" dedi */
export const mostReady = (ready: number, connected: number) => ready * 2 > connected;
