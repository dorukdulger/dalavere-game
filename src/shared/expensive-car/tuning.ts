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

  // --- Otomatik drift ve mini-turbo (Mario Kart) ---
  /** Bu hızın üstünde aynı yöne bu kadar basılı tutunca drift başlar */
  driftMinSpeed: 18,
  driftStartHold: 0.4,
  /** Drift yönüne dönüş çarpanı (daha keskin) */
  driftTurn: 1.3,
  /** Karşı yöne basılırken drift yönüne dönüş çarpanı (viraj genişler) */
  driftCounterTurn: 0.45,
  /** Karşı yöne bundan uzun basılırsa drift biter (ödüllü) */
  driftCounterRelease: 0.15,
  /** Seviye eşikleri (sn): mavi, turuncu, mor */
  driftLevels: [0.8, 1.6, 2.6],
  /** Seviyeye göre mini-turbo süresi (sn) */
  miniTurbo: [0.6, 1.0, 1.5],
  /** Hızlanmalar üst üste eklenir, en fazla bu kadar birikir (sn) */
  boostMax: 3,

  // --- Roket start ---
  /** "BAŞLA!"dan önceki bu kadar sn içinde GÜÇ'e basan hızlanır */
  rocketWindow: 0.5,
  rocketBoost: 1.2,
  /** Bundan erken basan motoru boğar: bu kadar sn yavaş kalkar */
  stallBefore: 2,
  stallTime: 0.8,

  // --- Rüzgârlık (slipstream) ---
  draftDistance: 10,
  /** Arkasında sayılmak için en fazla açı (radyan, ~15°) */
  draftAngle: 0.26,
  draftTime: 1.2,
  draftBoost: 0.8,

  // --- Savrulma (kartopu, buz, tos): yalnızca görsel dönüş, yön korunur ---
  /** Savrulurken en yüksek hız çarpanı */
  spinSpeedFactor: 0.35,
  /** Savrulurken yanal tutuş (az: çarpmanın itmesi arabayı kaydırır) */
  spinGrip: 1,

  // --- Ters yön ---
  /** Bu kadar sn ters gidince uyarı */
  wrongWayAfter: 1.5,

  // --- Pist ---
  /** Yolun ortalama yarı genişliği (başlangıç çizgisinde hep bu) */
  roadHalfWidth: 11,
  /** Faz C: yol genişleyip daralır (yarı genişlik aralığı) */
  roadMinHalfWidth: 8.5,
  roadMaxHalfWidth: 14,
  /** Yol kenarından duvara kadar karlı alan */
  snowWidth: 9,

  // --- Rampalar (Faz C) ---
  rampCount: 3,
  /** Rampanın yol boyunca uzunluğu ve kalkış kenarının yüksekliği (görsel) */
  rampLength: 7,
  rampHeight: 1.3,
  /** Havada kalma süresi ve en yüksek nokta */
  rampAirTime: 0.9,
  rampJump: 4.2,
  /** İnişte hızlanma (Mario Kart'taki rampa hızlanması gibi) */
  rampBoost: 0.8,
  /** Bundan yavaş giden zıplamaz */
  rampMinSpeed: 14,
  /** Havada direksiyon etkisi */
  rampAirSteer: 0.35,
  /** Karda en yüksek hız */
  snowMaxSpeed: 15,
  /** Kapalı devrenin bir turu (kullanıcı isteği, Aralık 20: "daha uzun, daha çok dönemeçli": 800 → 1300). Lider ~35 sn/tur, yarış ~105 sn */
  lapLength: 1300,
  /** Pist üreteci: yıldız devrenin nokta sayısı, girinti derinliği, derin U dönüşü olasılığı */
  circuitPoints: [16, 22] as [number, number],
  circuitDepth: [0.3, 0.5] as [number, number],
  circuitDeepChance: 0.3,
  /** En az dönemeç (40 m'de ≥ 45°) ve toplam dönüş (derece; düz halka 360, eski pistler ~700) */
  minBends: 8,
  minTurning: 1100,
  laps: 3,
  /** Pist üreteci: en dar viraj yarıçapı (yol+kar iç kenarda katlanmasın; dar virajda yol roadWidths ile daralır) */
  minCurveRadius: 20,
  /** Pistin uzak iki parçası arası en az mesafe (karşılıklı duvarlar çakışmasın, ~2×(roadHalfWidth+snowWidth)'ten büyük) */
  minTrackGap: 40,
  /** Sınır süre */
  timeLimit: 165,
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
  boxSpacing: 150,
  boxRespawn: 3,
  boxRadius: 2.7,
  /** Kutuya çarpınca eşya ruleti bu kadar döner (sn); bu sırada GÜÇ çalışmaz */
  rouletteTime: 1.2,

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
  // --- Yol tuzakları (kullanıcı isteği, Aralık 20: "maplerde yere tuzaklar") ---
  /** Turda tuzaklar arası ortalama mesafe (m) */
  trapSpacing: 140,
  /** Yağ birikintisi / buzlanma yarıçapı: buz eşyası gibi kaydırır */
  slickRadius: 2.6,
  /** Çukur yarıçapı: hız yarıya iner, kısa sarsılır */
  potholeRadius: 1.9,
  potholeSpeedKeep: 0.5,
  potholeSlowTime: 0.8,
  potholeSpinTime: 0.3,
  /** Aynı arabayı tuzaklar en erken bu kadar sonra yeniden yakalar */
  trapCooldown: 1.2,
  iceSpinTime: 1.0,
  iceLifetime: 25,
  iceGrip: 0.35,

  // --- Düz kartopu (yeşil kabuk gibi): dümdüz gider, duvardan seker ---
  shotSpeed: 62,
  shotBounces: 3,
  shotLife: 4,
  shotRadius: 1.9,

  // --- Tos (rakibe çarpıp yoldan çıkarır) ---
  /** Eşya kullanılınca bu süre boyunca aktif */
  ramTime: 1.2,
  /** Tos sırasında kısa hızlanma (çarpmak için yaklaşır) */
  ramBoostTime: 0.8,
  /** Çarpılan arabaya uygulanan itme hızı */
  ramImpulse: 26,
  /** Çarpılan araba bu kadar savrulur (dönerek) */
  ramSpinTime: 0.9,

  // --- Nazar Boncuğu (yıldız): dokunulmaz ve hızlı, çarptığını savurur ---
  starTime: 6,
  starSpeed: 42,
  /** Nazarlı/metrobüslü arabanın çarptığına uygulanan itme ve savrulma */
  starImpulse: 18,
  starSpinTime: 0.8,

  // --- Elektrik Kesintisi (yıldırım): öndekiler küçülür ve yavaşlar ---
  shrinkTime: 3,
  shrinkSpeedFactor: 0.6,
  /** Küçülen arabanın boyu */
  shrinkScale: 0.55,
  /** İki kesinti arası en az (sn): bu sürede kutudan yenisi çıkmaz */
  blackoutCooldown: 15,

  // --- Zabıta (mavi kabuk): lideri bulur, durdurur ---
  zabitaSpeed: 85,
  zabitaBlastRadius: 7,
  zabitaSpinTime: 1.3,
  zabitaSlowTime: 1.6,

  // --- Metrobüs (kurşun): otomatik pilot ---
  metroTime: 3,
  metroSpeed: 60,
  /** Otomatik pilot bu kadar nokta ilerideki yol ortasına yönelir */
  metroLook: 9,

  // --- Bozukluk (para) ---
  coinMax: 10,
  /** Her bozukluk en yüksek hızı bu oranda artırır */
  coinBonus: 0.01,
  /** Çarpılınca düşen bozukluk */
  coinDrop: 3,
  /** Eşya olarak çıkınca verilen bozukluk */
  coinItem: 2,
  coinRadius: 1.9,
  coinRespawn: 10,
  coinSpacing: 170,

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
