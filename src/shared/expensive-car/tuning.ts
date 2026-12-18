/**
 * Pahalı Araba: tüm his ayarları burada. Telefonla deneyip buradan değiştir.
 * Geliştirme modunda (npm run dev) dosyayı kaydedince sayfa yenilenir.
 * Birimler: mesafe = metre benzeri dünya birimi, süre = saniye.
 */
export const CAR_TUNING = {
  // --- Hız ---
  /** Gaz otomatik: ulaşılan en yüksek hız */
  maxSpeed: 31,
  /** Saniyede hız artışı */
  accel: 16,
  /** Hedef hızın üstündeyken yavaşlama */
  drag: 10,

  // --- Dönüş ---
  /** Tam hızda dönüş (radyan/sn) */
  turnRate: 2.3,
  /** Düşük hızda dönüş çarpanı (0-1); 0'a yakınsa yerinde dönemez */
  lowSpeedTurn: 0.45,

  // --- Kayma ---
  /** Yanal tutuş: büyük = ray gibi, küçük = buz pateni */
  grip: 7,
  /** Hızlı virajda tutuş (kayma hissi) */
  driftGrip: 3.2,
  /** Bu hızın üstünde dönerken drift tutuşu kullanılır */
  driftSpeed: 22,

  // --- Pist ---
  roadHalfWidth: 11,
  /** Yol kenarından duvara kadar karlı alan */
  snowWidth: 9,
  /** Karda en yüksek hız */
  snowMaxSpeed: 15,
  /** Kapalı devrenin bir turu; laps × lapLength ≈ 60-70 sn yarış */
  lapLength: 640,
  laps: 3,
  /** Pist üreteci: en dar viraj yarıçapı (yol+kar iç kenarda katlanmasın, roadHalfWidth+snowWidth=20'den büyük) */
  minCurveRadius: 26,
  /** Pistin uzak iki parçası arası en az mesafe (karşılıklı duvarlar çakışmasın, ~2×(roadHalfWidth+snowWidth)'ten büyük) */
  minTrackGap: 52,
  /** Sınır süre */
  timeLimit: 100,
  /** İlk bitirenden sonra diğerlerine kalan süre */
  endAfterFirstFinish: 15,
  countdown: 3,

  // --- Çarpışma ---
  carRadius: 1.7,
  /** Araba-araba itme gücü */
  bumpPush: 9,
  /** Duvara sürtünce hız kaybı (saniyede oran) */
  wallFriction: 2.5,

  // --- Kutular ---
  boxSpacing: 210,
  boxRespawn: 3,
  boxRadius: 2.3,
  /** Sıralamada önde olanın Purna çıkarma ihtimali */
  purnaChanceLeader: 0.1,
  /** En sondakinin Purna çıkarma ihtimali */
  purnaChanceLast: 0.8,

  // --- Purna (kısa hızlanma) ---
  boostSpeed: 52,
  boostTime: 1.9,
  boostAccel: 60,

  // --- Kartopu (öndekini yavaşlatır) ---
  snowballFlight: 0.75,
  snowballSlowTime: 1.5,
  snowballSpeedFactor: 0.3,

  // --- Buz (arkaya bırakılır) ---
  iceRadius: 2.8,
  iceSpinTime: 1.0,
  iceLifetime: 25,
  iceGrip: 0.35,

  // --- Tos (rakibe çarpıp yoldan çıkarır) ---
  /** purna dışındaki eşyaların bu kadarı tos olur (kalanı kartopu/buz arasında bölüşülür) */
  tosChance: 0.25,
  /** Eşya kullanılınca bu süre boyunca aktif */
  ramTime: 1.2,
  /** Tos sırasında kısa hızlanma (çarpmak için yaklaşır) */
  ramBoostTime: 0.8,
  /** Çarpılan arabaya uygulanan itme hızı */
  ramImpulse: 26,
  /** Çarpılan araba bu kadar savrulur (dönerek) */
  ramSpinTime: 0.9,

  // --- Hız şeritleri (yolda parlayan oklar) ---
  padSpacing: 230,
  padRadius: 3.2,
  padBoostTime: 1.1,

  // --- Kamera & geride kalanlar ---
  /** TV kamerası lideri ve onun bu kadar gerisindekileri kadraja alır (geride kalan telefonundan izler; ışınlanma yok) */
  camPack: 60,
  /** Gerideki arabanın en yüksek hızına en fazla bu oranda ek (Mario Kart tarzı lastik bant; 0 = kapalı) */
  rubberBand: 0.12,
  /** Liderin bu kadar gerisinde lastik bant tam etkiye ulaşır */
  rubberBandGap: 150,
  /** Kestirmeden çıkınca çarpışmasız kalma süresi */
  ghostTime: 1.5,

  // --- Gizli kestirme ---
  shortcutSkip: 90,
  shortcutGateRadius: 3.4,
} as const;

export type CarTuning = typeof CAR_TUNING;
