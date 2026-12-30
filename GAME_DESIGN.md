# Dalavere: Tasarım Dokümanı

Bu dosya projenin tek doğru kaynağıdır. Kod ile doküman çelişirse doküman geçerlidir. Kural değişikliği önce buraya yazılır.

Hedef tarih: 31 Aralık 2026. 28 Aralık'tan sonra yeni özellik eklenmez.

---

## 1. Özet

Evde, tek büyük ekran (TV veya laptop) etrafında oynanan 3D parti oyunu. Herkes kendi telefonunu kumanda olarak kullanır. Kısa mini oyunlar oynanır, sonuca göre duruma uygun bir meme klibi patlar, puan tablosu görünür, sıradakine geçilir.

**Değişmez kurallar**

- 3-12 oyuncu. **Bot yok.** 3 kişiden az iken oyun başlamaz.
- Asıl olay büyük ekranda. Telefonda yalnızca kontroller ve kısa bilgi bulunur.
- Uygulama kurulmaz. Telefon QR okutur, tarayıcıdan girer.
- Oturum en fazla 1-2 saat.
- Her mini oyun tek cümleyle anlatılabilir ve en fazla 2 tür kontrol kullanır.
- Hiçbir meme klibi 35 saniyeyi geçmez (oyun içi müzik hariç).
- Oyun gecesi internet gerekmez. Yerel ağ yeterlidir.

## 2. Oyun akışı

```
Lobi → [ [Tanıtım → Mini oyun → Sonuç] × oyunun tur sayısı → Meme → Oyun sıralaması → Puan tablosu ] × oyunlar → Final

Game Show:
Lobi → Foto adımı → Açılış → [ Bölüm kartı → [ Oyun seçimi → Tanıtım → Mini oyun → Sonuç → Meme → Puan tablosu ] × 3-6 oyun
     → Bölüm sonu → Reklam arası ] × bölümler → "Puanlar sayılıyor" → Gecenin Özeti → Final
```

**Game Show bir yarışma programıdır (Aralık 23, kullanıcı isteği: "çok hızlı oyun oynuyoruz arka arkaya, biraz daha game show olsun"; `show.ts`, `show-stage.ts`, `show-lines.ts`, `night-sections.ts`):** oyunların arasında perdeli, ışıklı bir stüdyo ve silindir şapkalı bir sunucu var. Sunucu sesli konuşmaz, sözü altta tek satır yazar (Aralık 23: bilgisayar sesi denendi, kullanıcı istemedi). Alkış ve tezahürat yok (Aralık 23, kullanıcı: "çok irite edici"). Trampet, fanfar ve arka müzikler gerçek kayıttır (`public/sounds`, hepsi CC0; kaynaklar `KAYNAKLAR.md`). Tek Oyun ve Özel Seçim eski düz akışla kalır.
- **Açılış (gecede bir kez):** yarışmacılar tek tek sahneye düşer, sunucu şapkasına göre laf atar. Sırası gelenin telefonunda "Selam ver": karakteri zıplar.
- **Bölümler:** son 3 oyun hep **Büyük Final** (puanlar 2 kat). Kalanı eşit bölünür: 13 oyun 5+5+3; 20 oyun 5+4+4+4+3; 26 oyun 6+6+6+5+3.
- **Oyun seçimi ve koz (her oyundan önce; Aralık 23, kullanıcı isteği: "çark yerine oyuncu da seçse olur, ama seçmesinin sebebi ne"):** genel sıralamanın sonuncusu telefonundan **3 oyundan birini** seçer. Bütün oyunlar nasılsa oynanacağı için seçim, **kozunu** nereye koyacağındır: seçtiği oyunda **kendi puanı 1,5 kat**. Aynı kişi arka arkaya seçmez, eşitlikte kura. 25 sn seçmezse (telefonu kopuksa hemen) kurayla belirlenir. Seçenekler bu gece oynanmamış ve sıradakiyle aynı türden (sakin/aksiyon) oyunlardır; düzen bozulmaz. Koz tanıtım ekranında yazar.
- **Bölüm sonu:** genel sıralama sondan başa tek tek açılır, herkesin sütunu puanı kadar yükselir. Bölümde en çok puan toplayanın adı anılır. Sahnedeki diziliş sabittir, sonucu önceden söylemez. Bu tablo, o oyunun ardından gelen puan tablosunun yerine geçer.
- **Reklam arası:** 90 sn dolunca ya da bağlı herkes "Hazırım" deyince biter; o sırada oynayan klip yarıda kesilmez, sonu beklenir (Aralık 25, kullanıcı isteği; yöneticinin "Geç"i hemen bitirir). Televizyonda bu gece **hiç görülmemiş klipler** arka arkaya oynar (Aralık 23, kullanıcı: "gözükmeyen çok fazla meme vardı").
- **Son oyundan sonra genel tablo, genel sıralama klibi ve telefonda sıra gösterilmez:** şampiyon finalde belli olur.
- Oyun iptal edilirse (`Esc`) bölüm yine işler; iptal edilen oyunun puanı bölüm kazancına girmez. Yönetici her adımı "Geç" ile geçer.

**Oyun blokları (Aralık 20, kullanıcı isteği):** Aynı oyun art arda oynanıyorsa (Özel Seçim'de "×3" ya da tek oyun modu) tur aralarında yalnız tur sonucu gösterilir. Oyunun son turundan sonra: o oyunun **toplam** puanına göre seçilen meme klibi → o oyunun sıralaması ("Hızlı Hesap sıralaması · 2 turun toplamı", yalnız birden çok tur oynandıysa) → genel puan tablosu. Test panelinde "🧩 blok" bunu dener.

**Aksiyon oyunları tek oyun, içinde birkaç tur (Aralık 22, kullanıcı isteği: "hepsi Zoomies gibi olsun"; `minigames/series.ts`):** Pahalı Araba, Ters Merdiven, Böcek İstilası ve Hediye Bomba **3 tur**, Zoomies **5 tur** oynanır; gecenin sırasında tek yer tutar. Tanıtım ve "Hazırım" bir kez gelir.
- **Tur puanı:** turda geçtiğin her kişi için 1, turu tek başına alana +1. Oyunun sıralaması bu puanların toplamıdır; gecenin puanı yalnız en sonda, bu sıralamadan bir kez verilir.
- **Ara tablo (5 sn):** tur bitince TV'de oyunun kendi tablosu çıkar, satırlar yeni yerine kayar; telefonda o turdaki sıran ve oyundaki toplamın. Sonraki tur tablonun arkasında kurulur, bekleme görünmez. Yönetici "Geç" ile hemen geçer.
- Sağ üstte "Tur 2/3", sonuncuda "Son tur" yazar (arabada "Yarış 2/3": orada "tur" pistin turudur).
- Tek Oyun ve Özel Seçim'de aksiyon oyununun iç tur sayısı 3/5/10 seçilir.

| Aşama | Süre | Büyük ekran | Telefon |
|---|---|---|---|
| Lobi | serbest | QR, katılanlar, meydandaki tezgâhlar | İsim, renk, "Hazırım"; sonra yürüme çubuğu (yönetici oyunu yürüyerek seçer) |
| Tanıtım | herkes hazır olunca; yarısından fazlası hazırsa en geç 30 sn sonra (Aralık 25) | Oyun adı, tek cümle kural, kontrol görseli, kim hazır (hazır olmayanın avatarı sönük) | Kural ve kontroller yazıyla + tek başına kocaman "Hazırım" (Aralık 22, kullanıcı isteği; kontroller oyun başlayınca görünür) |
| Mini oyun | sakin oyun 60-90 sn, aksiyon 2-3,5 dk (iç turlarıyla) | Oyun | Kontrol |
| Sonuç | 5 sn | Sıralama | Kendi sıran ve puanın |
| Meme | en fazla 30 sn (oyun bitince) | Tam ekran klip | Kilitli: "Ekrana bak" |
| Oyun sıralaması | 6 sn (oyun birden çok tur oynandıysa) | O oyunun turlarının toplamı | O oyundaki sıran |
| Puan tablosu | 6 sn (oyun bitince) | Animasyonlu sıralama | Toplam puanın |

Yalnız Game Show'da (sonuç 7 sn, puan tablosu 8 sn durur):

| Aşama | Süre | Büyük ekran | Telefon |
|---|---|---|---|
| Açılış | kişi başı 2,8 sn (8 kişiden fazlaysa 2,1) + 9 sn | Yarışmacılar tek tek sahneye çıkar | Sırası gelene "Selam ver" |
| Bölüm kartı | 5,5 sn | Bölümün adı, kaç oyun | "Ekrana bak" |
| Oyun seçimi | ~8 sn + seçmesini bekleme (en fazla 25) | Üç oyun kartı ve seçen kişi | Seçene üç oyun |
| Bölüm sonu | 4 kişide ~16 sn, 12 kişide ~21 sn | Sütunlar ve genel sıralama | Sonuç bitince sıran ve puanın |
| Reklam arası | en fazla 90 sn + oynayan klibin sonu | Klip, geri sayım, kim hazır | "Hazırım" |

**Uzunluk seçenekleri (Aralık 23, kullanıcı: "oyunların hepsini oynayabilmemiz lazım"):** Game Show 13 oyun (her oyun bir kez, ~45 dk), 20 oyun (~70 dk), 26 oyun (her oyun iki kez, ~90 dk). Varsayılan 13; en kısa seçenek her zaman açık oyun sayısıdır.

**Mini oyun sırası (`night-plan.ts`):** her oyun bir kez gelmeden hiçbiri tekrar etmez. Sakin ve aksiyon oyunları geceye eşit yayılır, gece aksiyonla kapanır, aynı oyun art arda gelmez. İç tur sayısı `registry.ts` → `rounds`.

**Geri sayım (Aralık 23, kullanıcı: "bazı oyunlar dan diye başlıyor"):** "Hazırım"dan sonra her oyun 3-2-1 ile başlar; sakin oyunlarda telefon bu sırada "Hazırlan…" der.

**Renkli anlatım (Aralık 23, kullanıcı isteği; `shared/mark.ts`):** oyun anlatımlarında düğme adı düğme gibi (`[GÜÇ]`), önemli söz sarı (`*…*`) yazılır; TV ve telefonda aynı.

**Oyun içi bildirimler (Aralık 23, kullanıcı: "nerede olduğumuzu göremiyoruz"):** kişilerin haberi ("yenildi", "düştü") sağ üst köşede küçük; yalnız herkesi ilgilendiren uyarı ortada, sürenin altında büyük çıkar (Ters Merdiven'de sol duvarda).

**Yönetici ve bilgisayarsız oynama (Aralık 22, kullanıcı isteği: "oyunu oynarken sürekli bilgisayarı meşgul etmemek lazım"):**
- Oyunlar meydanda **yılbaşı pazarı tezgâhlarıdır** (`lobby-stalls.ts`), alanlara ayrılır: girişte Sohbet, Hızlı Oyunlar, Game Show, Aksiyon, Özel Seçim; bir alanın önünde durunca o alanın oyunları açılır. Tur sayısı, Başlat ve Geri iki direkli tabeladır. Yönetici önündeki yuvarlak halıda **1,5 sn** (Başlat'ta 2) durunca seçilir: halının içi dolar, yükselen tık sesi gelir, dolunca 0,7 sn yeşil tik ve "✓ … Seçildi" görünür. Meydan ondan sonra değişir: eski tezgâhlar yere iner, yeniler sırayla yerden çıkar; yalnız yazısı değişen tezgâh yerinde kalır. **Fareyle tıklanınca beklemeden seçilir (Aralık 24, kullanıcı isteği):** tezgâhın her yeri tıklanır, onay tiki çıkmaz, geçiş iki kat hızlıdır; önceden lobinin görünmez katmanı tıklamaları yutuyordu. Yerleşim değişince ayağının altına gelen halı, çıkana kadar seçilmez; ekranda "Halıdan bir çık" yazar.
- Yönetici: ilk giren gerçek oyuncu. TV'deki katılımcı listesinden ya da yöneticinin kendi telefonundan tek dokunuşla başkasına geçer. Kopunca geçici olarak sıradaki kişi olur, dönünce geri alır. Sahte telefon ancak bağlı hiç gerçek oyuncu yokken yöneticidir (test; yön tuşlarıyla yürür).
- **Yönetici süren oyunu kesemez, geçemez (Aralık 25, kullanıcı isteği):** oyun oynanırken telefonunda düğmesi yoktur; önceki "Oyunu iptal et" kalktı. Takılan oyun için yalnız bilgisayarda `Esc` kalır.
- **Oyuncu çıkarma yalnız lobide (Aralık 25, kullanıcı isteği):** yöneticinin telefonunda "Oyuncular" listesi; her kişinin yanında "Yönetici yap" ve "Çıkar" (iki dokunuş). Oyunlar başlayınca sunucu çıkarmayı kabul etmez. Çıkarılan telefon kendiliğinden dönmez; "Yeniden katıl" derse adı ve görünümüyle gelir.
- Yöneticinin telefonunda ayrıca: "Beklemeden başla" (tanıtım), "Lobiye dön" (foto adımı ve tanıtım; yanlışlıkla olmasın diye iki dokunuş ister), "Geç" (sonuç, klip, tablo), "Tekrar oyna" / "Başka oyun seç" (gece sonu), Nadir Cevap'ta listede olmayan doğru cevabı sayma.
- Bilgisayar yalnız en başta gerekir: tarayıcı ses için bir "Başlat" tıklaması ister.

**Telefon tutuşu (Aralık 22, kullanıcı isteği):** her oyunun tercih ettiği tutuş `registry.ts` → `hold`. Tanıtımda TV'de büyük telefon çizimi, telefonda kart: "Telefonu yan çevir" (Pahalı Araba, Zoomies, Ters Merdiven, Böcek İstilası, Hediye Bomba) ya da "Telefonu dik tut" (diğerleri).

**Lobide üç mod:** Game Show (bütün oyunlar, 13/20/26 oyun), Tek Oyun (bir oyun 1/3/5/10 tur üst üste; aksiyonda 3/5/10), Özel Seçim (host sırayı kendi kurar: bir oyunu sıraya ekler, her eklemenin kaç tur üst üste oynanacağını — 1/3/5/10, aksiyonda en az 3 — ayrıca seçer; aynı oyun sıraya birden fazla kez, farklı tur sayılarıyla eklenebilir; toplam tur = tüm eklemelerin turlarının toplamı, karıştırılmadan tam o sırayla oynanır).

**Ev sahibi kontrolleri (ekrandaki bilgisayar):** Başlat, Duraklat (`P`), klibi geç (`Boşluk`), oyun müziğini aç/kapat (`M`), turu iptal et ve puansız geç (`Esc`, onay ister).

### Puanlama

- **Her oyunun değeri uzunluğuna göre (Aralık 23, kullanıcı isteği; önceden her oyun geçtiğin kişi başına 1 puandı, 4 kişide 3-2-1-0):** sakin oyunun birincisi **20**, aksiyon oyununun birincisi **30** puan alır; sonuncu 0, aradakiler geçtikleri kişi sayısıyla orantılı. Kişi sayısı değişse de oyunun değeri aynı kalır.
- Örnek, 4 kişi, beraberlik yok: sakin oyun 20, 13, 7, 0; aksiyon oyunu 30, 20, 10, 0.
- Aksiyon oyununun iç tur sayısı değiştirilirse puanı da orantılı değişir (Pahalı Araba 3 yarış 30, 10 yarış 100). Kural `registry.ts` `winPoints`. Tanıtım ekranında "Birinciye 30 puan" yazar.
- Beraberlikte iki taraf da birbirini geçmiş sayılmaz.
- **Son 3 oyunda puanlar iki katıdır** (tek oyun modunda son 3 tur). Ekranda açıkça duyurulur. Toplamı 3 ya da daha az olan gecede uygulanmaz (hepsi 2 kat olurdu, bir şey değiştirmezdi).
- **Beraberlik ve "sonuncu" (Aralık 22):** birinci olan hiç kimse sonuncu sayılmaz. Gece sonunda sonuncu ve sondan ikinci klibi yalnız o sırada tek başına olana çıkar (`finalRoles`); beraberlikte klipte hepsinin adı yazar.
- Final eşitliği: önce tur birinciliği sayısı, sonra tur ikinciliği sayısı. Hâlâ eşitse birincilik paylaşılır.

## 3. Mini oyunlar

Her mini oyun sonunda şunları döndürür: sıralama (beraberlik olabilir), her oyuncu için 0-100 arası **performans** ve yaşanan **olaylar**. Meme sistemi yalnızca bunlara bakar.

Süre dolunca oyun her durumda biter. Kimse oyun dışı kalıp 20 saniyeden uzun süre boş beklemez: elenenler telefondan ekrana zararsız tepki (emoji) atabilir.

### 3.1 Pahalı Araba (`expensive-car`)
- **Kural:** 2 turu ilk bitiren kazanır. (Aralık 22: 3 → 2 tur; üç yarış art arda oynandığı için. Bir yarış ~70 sn, oyunun tamamı ~3,5 dk, sınır 120 sn.)
- **Kontrol:** Telefonda altta **SOL · GÜÇ · SAĞ**. Gaz otomatiktir.
- **Araç (Aralık 18, kullanıcı kararı):** Arabalar klasik **açık mavi dolmuş**: beyaz tavan, yarı saydam camlar (sürücü karakter ve şapkası içeriden görünür), tavanda "DOLMUŞ" tabelası. Oyuncuyu ayırt etmek için bel şeridi ve tabela oyuncunun renginde.
- **Tur bildirimleri (Mario Kart Faz 3):** TV'de süre sayacının altında liderin turu ("TUR 2/3"); lider son tura girince "🏁 SON TUR!" duyurusu ve gösterge altın renge döner. Telefonda kendi turun artınca ortada "TUR 2/3", son turda "SON TUR! 🏁" (titreşimle).
- **Sürüş (Mario Kart v2 Faz A, Aralık 19):**
  - **Otomatik drift:** hızlıyken (18+) aynı yöne 0,4 sn basılı tutunca drift başlar; gövde viraja açılı durur, arka tekerleklerden kıvılcım çıkar. Tuttukça seviye artar: mavi (0,8 sn) → turuncu (1,6 sn) → mor (2,6 sn). Bırakınca (ya da 0,15 sn'den uzun karşı yöne basınca) 0,6 / 1,0 / 1,5 sn mini-turbo. Karşı yöne kısa dokunuş drifti bozmaz, viraj genişler. Duvar, kar ya da savrulma drifti ödülsüz bitirir. Telefonda üstte renkli "DRİFT ●●●" hapı.
  - **Hızlanmalar üst üste birikir** (en fazla 3 sn): drift, Purna, roket start, rüzgârlık (hız şeridi kendi süresini tazeler).
  - **Roket start:** geri sayımda "1" yazarken (1 sn) GÜÇ, ekranda da "1'de GÜÇ" yazar → 1,2 sn hızlanma ("🚀 ROKET START!"); "3"te basan motoru boğar (0,8 sn yavaş).
  - **Rüzgârlık:** bir arabanın ≤10 birim arkasında, ±15° açıyla 1,2 sn kalan 0,8 sn hızlanır (telefonda "💨 RÜZGÂR").
  - **Ters yön:** 1,5 sn pistin tersine gidince telefonda ortada "↩ TERS YÖN!" (titreşimle), TV satırında ↩.
  - **Savrulma (kartopu, buz, tos) Mario Kart gibi:** yön değişmez, gövde döner ve bitince eski yöne bakar; savrulurken hız düşer, tutuş azalır (tos yine yoldan çıkarır). Savrulurken ters yön sayılmaz.
- **Telefon görüntüsü (Mario Kart Faz 2):** Herkes kendi arabasını telefonunda arkadan 3B takip kamerasıyla görür (Zoomies'teki gibi); üstte tur, sıra, kalan süre ve eldeki eşya. Parkur telefonda aynı tohumdan kurulur, TV saniyede 15 durum paketi yollar; aradaki kareler TV ile aynı fizik koduyla tahmin edilir, kendi direksiyonun gecikmesiz uygulanır, TV'nin konumuyla fark yumuşakça kapanır. Kameranın önüne giren arkadaki araba gizlenir. Bitirince lideri izler. TV ortak sahneyi göstermeye devam eder. Düğmeler yerinde kalır. **Ekran boyutuna uyum (Aralık 20, kullanıcı isteği: "kamerayı yukarı çek, araç çok ortada, biraz aşağıda dursun"):** kamera daha yüksekte (8,2) ve daha ileri bakar; arabanın arka alt kenarı her telefonda düğmelerin üst kenarının 8 px üstüne oturur (görüntü gerektiği kadar yukarı ya da aşağı kayar; düğme yoksa ekranın %86'sı). Telefon yan tutulunca kamera biraz geri/yukarı çekilip görüş açısı genişler (dolmuş, önündeki yol ve ufuk birlikte sığar).
- **Parkur (Mario Kart Faz 1):** Kapalı devre; her oyunda rastgele tohumla düşük frekanslı dalgalı bir oval olarak kurulur (tur ~640 birim, 3 tur). Çok dar virajlı ya da kendine fazla yaklaşan pist reddedilip yeniden üretilir. Başlangıç çizgisi aynı zamanda bitiş çizgisidir, pistin en düz yerine konur; arabalar çizginin hemen arkasına dizilir. Hedef süre ~65 sn, sınır 100 sn. Aynı tohum her zaman aynı pisti verir (telefon da aynı pisti kendisi kurabilsin diye).
- **Pist temaları (Mario Kart v2 Faz C, Aralık 20; kullanıcı isteği: "mapi değiştirmemiz lazım ki test edelim"):** dört tema, her biri kendi gökyüzü, ışık, sis, zemin, yol ve kenar renkleri, yol dışı şerit, dekor ve pist şekliyle (`src/shared/expensive-car/themes.ts`, dekor `decor.ts`):
  - ❄️ **Karlı Şehir** (ilk pist): gece, kar yağar, neon binalar, karlı çamlar.
  - 🌉 **Boğaz Sahili:** gün batımı, deniz zemin, yeşil sahil şeridi ve kum, pastel yalılar, çamlar, uzakta asma köprü ve karşı yakada cami silüetleri. Yol dışı çim.
  - 🎈 **Kapadokya:** gündüz, kum zemin, peri bacaları, çalılar, gökte süzülen sıcak hava balonları, savrulan toz. Daha dolambaçlı pist.
  - 🌃 **Neon Gece:** koyu zemin üstünde pembe ızgara, yolun üstünden geçen neon kemerler, ışıklı kuleler.
  - **Seçim:** lobide Pahalı Araba seçilince (ve Özel Seçim'de Pahalı Araba'nın ayarında) "Pist" satırı: 🎲 Rastgele (her yarışta tohumdan) ya da belirli bir tema; ayar saklanır ve bütün Pahalı Araba yarışlarına uygulanır. Test panelinde de "🏎️ pist" seçimi var. Tema yarış başında TV'de duyurulur.
  - Tema TV'de seçilir, pakette (`th`) telefona gider; telefon aynı tohum + temayla birebir aynı parkuru kurar. Karlı Şehir'in pisti eski tohumlarla aynı kalır.
- **Sıralama:** Toplam ilerleme = tur × tur uzunluğu + tur içindeki mesafe; sıralama, lastik bant, kartopu hedefi ve performans bununla hesaplanır. Telefonda "Tur x/3 · n. sıradasın" görünür.
- **Eşyalar (Mario Kart Faz B, Aralık 20):** Kutuya çarpınca 1,2 sn eşya ruleti döner (bu sırada GÜÇ çalışmaz), sonra sıraya göre ihtimal tablosundan (`items.ts`) eşya çıkar: lidere savunma ve bozukluk, ortaya saldırı, sondakilere yetişme eşyaları. Simgeler kendi çizimimiz (`icons.ts`, Canvas 2D); TV sıralama satırında ve telefonun üst şeridinde görünür.
  - **Purna** kısa hızlanma · **3'lü Purna** üç kez · **Kartopu** dümdüz gider, duvardan 3 kez seker, ilk değdiğini savurur · **Güdümlü Kartopu** öndekini vurur · **Buz** arkaya bırakılır · **Tos** çarptığını yoldan çıkarır.
  - **Nazar Boncuğu** (yıldız): 6 sn dokunulmaz ve hızlı, renkli hale; değdiğini savurur. **Metrobüs** (kurşun): 3 sn otomatik pilot, çok hızlı, dokunulmaz.
  - **Elektrik Kesintisi** (yıldırım): öndeki herkes 3 sn küçülür ve yavaşlar, ekran kararır; iki kesinti arası en az 15 sn. **Zabıta** (mavi kabuk): lidere uçar, çevresindekileri durdurur; aynı anda tek zabıta.
  - **Bozukluk:** yolda 4'lü sıralar halinde; her biri en yüksek hızı %1 artırır (en çok 10), isabet alan 3 tane düşürür; eşya olarak +2. Tanıtımda ne işe yaradığı yazar.
  - Test panelinde "🎁 eşya" ile kutudan hep aynı eşya çıkar (yalnız `?debug`).
- **Zorlu pistler (Aralık 20, kullanıcı: "hepsi donut, sağa sola gitmek gerekmiyor"):** Pist artık devre üreteciyle kurulur: rastgele noktaların dışbükey kabuğu, kenar ortalarına içeri/dışarı itilmiş noktalar (girinti = U dönüşü, S), kübik B-spline, sonra yalnız sivri yerler yerel yumuşatılır (en dar yarıçap 20). Her pistte 40 m içinde ≥95° sert viraj ve ters yöne ≥80° dönüş şartı (testli, pistlerin >%90'ı; tutmazsa eski halka). Tur 800 m, süre 115 sn. Pist şekli tohum + temadan (`trackSeed`). Pistin iki parçası yaklaşınca yol orada daralır (duvarlar çakışmaz, parçalar arası ≥40). TV'de isim etiketleri ekranda sabit boyda (kameraya yakın arabanın adı ekranı kaplamaz). Farlar yolda aydınlık leke (havada koni değil).
- **Yol genişliği ve rampalar (Mario Kart Faz C, Aralık 20):** Yolun yarı genişliği pist boyunca 8,5–14 arasında yavaşça genişleyip daralır (tohumdan, ayrı rastgele akış: pist şekli aynı kalır). Dar virajda iç duvar katlanmasın diye viraj yarıçapıyla sınırlanır; başlangıç çizgisi çevresi hep 11. Kar, duvar, kenar çizgileri ve direkler genişliği izler. Her pistte 2 rampa (sonra 3): düz yerlerde, kutu/hız şeridi/bozukluk/kestirmeden uzak, aralarında en az çeyrek tur; yarısı tüm yolu kaplar, yarısı yolun bir yanında. Yeterince hızlı (14+) geçen 0,9 sn havada kalır (direksiyon zayıf, kar yavaşlatmaz, buz ve düz kartopu işlemez), inince kısa hızlanma alır. Zıplama paylaşılan fizikte; telefon da aynı rampayla tahmin eder.
- **Uzun, dönemeçli pistler ve yol tuzakları (Aralık 20, kullanıcı: "mapler daha uzun ve daha çok dönemeçli", "yere tuzaklar"):** Tur 800 → 1300 m, süre 165 sn (lider ~35 sn/tur). Pist "yıldız" üreteciyle kurulur: merkez çevresinde 16–22 nokta, yarıçapları içe-dışa zikzak (S), girintilerin ~%30'u derin (pist kendi üstüne katlanır, U dönüşü). Şart: en az 8 dönemeç (40 m'de ≥45°) ve toplam ≥1100° dönüş (eski pistler ~700°, düz halka 360°); tutmazsa eski kabuk üreteci. Rampa 3'e çıktı (aralarında en az tur/5; çok dönemeçli pistte düz yer yoksa 2). Ayarlar tek yerde: `loopOptions(tema)`. Turda ~her 140 m'de bir tuzak, yolun bir yanında (öbür yandan geçilir), kutu/şerit/bozukluk/rampa/kestirmeden uzak: **yağ birikintisi** (kar temasında **buzlanma**) buz eşyası gibi kaydırıp döndürür, **çukur** hızı yarıya indirip kısa sarsar. Havadaki, hayalet ve dokunulmaz (nazar, metrobüs) araba etkilenmez; aynı arabayı 1,2 sn içinde ikinci kez yakalamaz. Botlar önündeki tuzağın yanından geçer. Yer tohumdan: telefon da aynı yerde gösterir (yakalamayı TV yapar). Neon kemerler ve kestirme kapısı yola dik (altından/içinden geçilir).
- **Grafik ve his (Mario Kart Faz D, Aralık 20):** TV ve telefonda aynı model kodu (`animateCar`): ön tekerlekler direksiyona kırılır, driftte gövde dışa yatar, savrulunca kafada sarı yıldızlar döner, her arabanın altında yumuşak gölge (zıplarken yerde kalır, küçülür), gece pistlerinde (Karlı Şehir, Neon) farlardan ışık hüzmesi (telefonda kendi arabanınki gizli). Drift yerde kayma izi bırakır (havuzlu), seviye renginde kıvılcım; mini-turbo, hızlanma ve inişte parçacık. Telefonda hızlanırken kenarlardan hız çizgileri, bitirince konfeti ve titreşim; FPS 2 sn 40'ın altında kalırsa parçacık ve izler kapanır, çözünürlük 1×'e iner. TV'de bitişte havai fişek, drift/mini-turbo/roket sesleri, son turda müzik %12 hızlanır. Eşya kutusu parlak gökkuşağı dokulu.
- **Her yarış başka haritada (Aralık 23, kullanıcı isteği):** oyunun yarışları dört temayı sırayla dolaşır, aynı harita iki kez gelmez (`raceTheme`). Test için sabitlenen harita Game Show'da yok sayılır.
- **Gizli kestirme:** Her parkurda 1 tane, yeri değişir. İlk bulan `shortcut_found` olayını tetikler.
- **Kamera ve geride kalanlar (Aralık 18, kullanıcı kararı: ileri ışınlama yok):** TV kamerası lideri ve onun 60 birim gerisindekileri izler. Geride kalan **ışınlanmaz**; TV'nin sol altındaki mini haritada herkes görünür (Faz 2'den sonra herkes kendi arabasını telefonunda da görür). Gerideki araba Mario Kart tarzı hafif bir lastik bantla yetişebilir: liderin gerisinde kaldıkça en yüksek hızı en fazla %12 artar (150 birim geride tam etki). Gerideki oyuncuya Purna çıkma ihtimali de yüksektir.
- **Performans:** Alınan yol yüzdesi. Bitirenler için 100. Bitirenler arasındaki fark ayrıca saniye olarak kaydedilir.

### 3.2 Ters Merdiven (`reverse-escalator`)
- **Kural:** Aşağı akan merdivende en uzun kalan kazanır.
- **Kontrol (Aralık 16):** telefonda üç düğme yan yana: **SOL · ZIPLA · SAĞ**. SOL-SAĞ'a sırayla basınca koşarsın, aynı ayağa iki kez basmak tökezletir. Ortadaki ZIPLA ayrı bir düğmedir (eskiden iki ayağa birden basmaktı; hızlı SOL-SAĞ yanlışlıkla zıplatıyordu).
- **Akış:** Merdiven giderek hızlanır. Yukarıdan valiz gelir: ZIPLA ile 1 sn havada kalırsın; valiz için zıplayan **yer kaybetmez**, temiz atlayan biraz yükselir (Aralık 23, kullanıcı: "atlasak bile geriye düşüyoruz").
- **Görünürlük:** Oyuncu merdivenin tepesine çıkamaz, valiz yukarıdan görünerek gelir. Yaklaşınca karakterin üstünde ⚠️, telefonda "ZIPLA" çıkar.
- **Performans:** Hayatta kalınan sürenin yüzdesi. Süre dolunca kalanlar yüksekliğe göre sıralanır.
- **Canlandırma (Aralık 22, kullanıcı isteği; `climb.ts`):** karakter her basışta o ayağını basamağa atar, gövdesi yana yatar ve esner; valizin üstünden takla atar, inişte toz kalkar; yanlış ayakta sendeler, valiz çarpınca savrulur; düşmeye yakın paniğe kapılır; düşen hediyelerin içine uçar. Geri sayımda seyirciye bakar.

### 3.6 Böcek İstilası (`bug-invasion`)
- **Kural:** Böceklere değmeden en uzun dayanan kazanır.
- **Kontrol:** Yön çubuğu ve itme düğmesi (3 sn bekleme).
- **Akış:** Alan küçülür, böcekler çoğalır. 3 can. İtme beklemesizdir, diğer oyuncuyu kaydırır, can almaz. Böceğe çarpan kendi etrafında döner (kısa sersemleme) ve başında "-1 ❤️" çıkar.
- **Performans:** Hayatta kalınan sürenin yüzdesi.

### 3.7 Hediye Bomba (`gift-bomb`) — Aralık 22, kullanıcı isteği

Sıcak patates: elden ele dolaşan, içinde bomba olan hediye. Kurallar `gift-bomb/sim.ts` (ayarlar `B`, haritalar `MAPS`), haritaların görünüşü `salon.ts`, `pist.ts`, `dugun.ts`, sahne ve telefon `index.ts`.

- **Kural:** Hediye patlarken elinde olan elenir; son kalan kazanır.
- **Kontrol:** yön çubuğu ve **ATIL** (kısa atılma, 2,6 sn bekleme; hediye elindeyken 1,7 sn).
- **Hediye:** tavandan birinin eline iner (1,3 sn, kime geldiği bellidir). Elinde olan daha hızlı koşar; birine değince hediye ona geçer. Alan 0,6 sn sersemler, veren 1,2 sn hediye almaz: hediye iki kişi arasında gidip gelmez.
- **Fitil:** kalabalıkta 6–8,5 sn, az kişi kalınca 8,5–13 sn; süre yazmaz, hediyenin yanıp sönmesi ve tık sesi hızlanır. Patlama yakındakileri iter.
- **Aynı anda kaç hediye:** 1; 6 kişiden itibaren 2, 9 kişiden itibaren 3. Son iki kişide hep 1. Dağıtım adildir: hediyeyle en az başlayana verilir.
- **Tek can** (Aralık 22, kullanıcı kararı): kaç kişi olursa olsun patlayan elenir. 3 kişide tur ~28 sn. (Böcek İstilası 3 canda kaldı.)
- **Eşyalar (Aralık 23, kullanıcı isteği: farkları belli olsun):** ☕ kahve yalnız **hız** verir, korumaz (5 sn ×1,45 hız, ATIL 0,6 sn'de yenilenir; arkada iz). 🧿 nazar boncuğu tek **koruma**dır (bir kez hediyeyi geri çevirir; karakterin çevresinde baloncuk). Yerdeyken üstlerinde "HIZ" / "KORUMA" yazar, alınca TV'de ne yaptığı duyurulur.
- **Işıklar söner** (Aralık 22; önce yalnız ortam kararıyordu, "cozy" duruyordu): turda bir kez, 4,8 sn. Zifiri karanlık olur, isimler ve listedeki 🎁 gizlenir. 1,8 sn yalnız hediyenin titreyen kırmızı ışığı görünür; sonra o da söner ve hediye eli boş birine **ışınlanır**. Kimde olduğunu ışık gelene dek yalnız onun telefonu bilir (kırmızı alarm). Işınlanan hediyenin en az 5,5 sn fitili olur: karanlıkta patlamaz.
- **Üç harita** (Aralık 22, kullanıcı isteği), her turda sıradaki:
  - **Ev Salonu:** sehpalar, puflar; üç duvar aynı boyda, yalnız kameranın önü açık.
  - **Buz Pisti:** yer kaygan (`slip`): hız yavaş değişir, bırakınca kayarsın; ATIL hemen tutar. Kardan adamlar engel.
  - **Düğün Salonu:** sekiz masa, araları dar.
  - Engeller alçaktır, arkasındaki karakter görünür. Tur başında haritanın adı ve özelliği yazar.
- **Telefon:** hediye sendeyken ekran kırmızı olur, "HEDİYE SENDE! Birine değ!" yazar ve titrer. TV'deki listede de elinde hediye olanın adı kırmızıdır.
- **Performans:** hayatta kalınan sürenin yüzdesi. Aynı anda patlayanlar berabere. Bir tur 3 kişide ~30, 4–12 kişide 40–80 sn; 120 sn'yi geçerse kalanlar berabere.

### 3.8 Kısa ve sosyal oyunlar (Aralık 16-17)

Sabit, DOM tabanlı büyük ekran: kamera yok, herkes hep ekranda. Her biri 60-120 sn.

| Kimlik | Ad | Kural | Kontrol |
|---|---|---|---|
| `gossip` | Dedikodu | TV'de oyuncuların adlarıyla kurulmuş boşluklu bir cümle (ör. "Doruk, Ece'nin ____ hareketinden nefret ediyor."); adlar oyuncu renginde, Türkçe ekleriyle. Cümleye en az adı geçmiş oyuncular girer. Herkes telefonundan **kendi cevabını yazar**, cevaplar TV'de isimsiz tek tek açılır, sonra **herkes oy verir** (kendi cevabı telefonda çıkmaz). Oylama bitince TV'de "Oylama bitti!" yazar, oylar cevapların altına tek tek düşer, sonra kazanan parlar (Aralık 24, kullanıcı: "bir anda bitiyor"; 3-7 sn). Cevabına gelen her oy +1. Sonuçta TV'de en çok oy alan cevap öne çıkar; her cevabın yazarı ve aldığı oy sayısı, yanında puan durumu görünür. **Kimin kime oy verdiği TV'de görünmez**: herkes yalnız kendi cevabına kimin oy verdiğini telefonunda görür (o turun puanı ve toplamla birlikte). Herkes telefondan **TAMAM** deyince sonraki cümleye geçilir (bağlantısı kopan beklenmez). Oyun 5 cümle. Cümleler `content/gossip.json` içinde (`{1}` `{2}` `{3}` ad yuvası, `{1:in}` gibi ekler), oynanan cümle **o gece bir daha gelmez** (oyun ikinci kez seçilse de). | Yazı |
| `year-wrapped` | Kimin 2026'sı? | Herkes 3 soruya kendini ele veren kısa cevap yazar (Aralık 23, kullanıcı: "cevabı görünce aha bu kesin şu insandır denmeli"; sayı sorusu yok, 23 kişisel soru, 80 sn); kartlar gelir, kartın kime ait olduğunu bil. Bilen +2, kartın sahibi yanılttığı her kişi için +1 (en fazla 3) | Yazı, sonra oyuncu isimleri |
| `rare-answer` | Nadir Cevap | **7 soru**, hepsi **dar** (Aralık 22, kullanıcı isteği): "M ile başlayan bir ülke", "K ile başlayan bir kuş", "Bir Barış Manço şarkısı". **Puan cevabın ölçülmüş bilinirliğine göre (Aralık 23, kullanıcı isteği):** liste en bilinenden en az bilinene sıralıdır ve beş eşit dilime bölünür: ilk dilim +1, son dilim +5; aynısını yazanlar bölüşür (aşağı yuvarlanır). Listede olmayan ama yöneticinin saydığı cevap +3. Sonuçta her cevabın sırası ("16. / 18") ve kimsenin yazmadığı 3 nadir cevap görünür. **Kaynak:** Türkçe Vikipedi okunma sayıları (Wikimedia saatlik dökümleri, 27 Ekim-18 Aralık 2026 arası 12 akşam saati, en yoğun saat atılır); ülke, şehir, hayvan gibi genel adlarda bunun ve Türkçe film altyazılarındaki kelime sıklığının (ilk 50 bin kelime) yüzdelik sıra ortalaması; şarkılarda Deezer sıralaması. Ölçülemeyen ya da okunması birbirine çok yakın konular (ilçeler, semtler, yemekler, dizi karakterleri) çıkarıldı; 6 soruyu da kullanıcı eledi (Aralık 25; dosyada `off`, adları yazım denetimi için durur). Aynı gün kullanıcının örnekleriyle 5 soru geldi (Noel filmi, simgesi kırmızı uygulama, deniz/körfez/koy, KAR harfli ülke, vücuttan alınan şey); bunlarda bilinirlik App Store oy sayısı, YouTube izlenmesi ve Vikipedi'den. Sonra dört soru daha: Pixar filmi (IMDb oy sayısı ve Vikipedi), Harry Potter karakteri (YouTube) ve ölçüm saçma çıktığı için sırası kullanıcının onayıyla **elle** verilen iki soru: yılbaşı sofrası, para verip geceleme yeri. Toplam 53 soru. Her soruda 10-70 cevap (yalnız Harry Potter'da 93: az bilinen karakteri atmak en nadir cevabı yazanı cezalandırırdı), eş anlamlılarla ("Kıbrıs" = "KKTC"). **Telefonda öneri listesi çıkmaz (Aralık 24, kullanıcı: "2-3 harf yazıp bilmediğim cevabı seçebiliyorum"):** herkes kendi yazar, en yakın cevabı oyun bulur (`match.ts`): harf hatası, kulaktan yazım ("vaşington"), eksik ya da fazla kelime ("sarı çizmeli") affedilir; birkaç cevaba uyarsa en bilineni sayılır; başka bir sorunun cevabı olan ad ("Nijerya" ile "Nijer") yazım hatası sayılmaz. Harfli soruda başka harfle başlayan cevap kendiliğinden geçersiz. Listede olmayan cevap 0'dır ve TV'de "listede yok" yazar; doğruysa yönetici telefonundan (ya da TV'de tıklayarak) sayar, +3 olur (sonuç o zaman 5 sn uzar) | Yazı |
| `color-memory` | Renk Hafızası | Hedef renk 3 sn **telefonda** (tüm ekran) ve TV'de gösterilir; telefonda ton/doygunluk/**açıklık** (0 siyah, ortası saf renk, 1 beyaz) ile yeniden yap (**7 renk**). Hedefler 12 ayrı renk ailesinden elle seçilmiş canlı renklerdir, bir oyunda aynı aile gelmez, art arda gelen iki rengin tonu en az 60° ayrıdır (Aralık 23, kullanıcı: "çoğu renk aynı gibiydi"); kaydırıcılar da canlı bir renkle başlar. Sonuçta telefonda hedef ve senin rengin yan yana | 3 kaydırıcı + gönder |
| `quick-math` | Hızlı Hesap | 8 işlem, giderek zorlaşır (çarpma, 3 basamak, yüzde, kare, işlem önceliği). Sonuç yazılır | Sayı yazma |
| `film-frame` | Film Karesi | (Aralık 21, kullanıcı isteği; eski adı Emoji Film) TV'de bir filmden ya da diziden **4 kare zordan kolaya** sırayla açılır (28 sn'nin ilk 21'i), eskiler yanda küçük kalır. Tek cevap hakkı; erken bilen fazla alır. Cevap **tek bir film**: serinin başka filmi puanın %30'u. Bir oyunda seri başına en fazla bir film. **Türkçe ya da İngilizce ad** kabul, baştaki "The" yazılmasa da olur. Öneriler `content/films.json`, **8 soru**. Öneri listesinde **her film tek satırdır**, Türkçe adıyla (Aralık 23, kullanıcı: "hem Buz Devri hem Buz Devri 1 var"); "Buz Devri 1", "Ice Age 2" gibi diğer adlar yazılınca aynı satır çıkar, altında yazılan ad küçük durur. Serinin geneli ("Harry Potter") seçenek değildir. Aynı kural Bilgi Yarışması'nda da geçerli. Kareler filmin **kendi fragmanından gerçek sahnelerdir, afiş olmaz** (kullanıcı isteği); eski Türk filmlerinde filmin kendisinden. Anlar elle seçilir (`content/film-frames.json`): 1. kare yalnız mekân/ayrıntı, ana karakter görünmez; 4. kare filmi ele verir. `npm run frames` çıkarır (repoya konmaz). İndirilen oyunda kareler hazır gelir, kaynak koddan `npm run frames:download` indirir (Aralık 29, kullanıcı isteği; `content/frames-pack.json`'daki sha256 ile doğrulanır). Kareler inmemişse eski emoji soruları oynanır (`content/emoji-films.json`) | Yazı + öneri listesi |
| `trivia` | Bilgi Yarışması | **10 soru**, dört tür karışık (Aralık 22, kullanıcı isteği). **3 şıklı** (16 sn, kolaydan zora; `content/trivia-choice.json`), **3 ters köşe** (20 sn, şakalı şıklı soru; sonuçta espri satırı çıkar, bazısında her şık doğrudur; `content/trivia-ters.json` ve git'e girmeyen isteğe bağlı `content/trivia-ozel.json`), **2 kelime** (26 sn, esprili ipucu + harf kutuları: "Gelin promosyonu", 5 harf → çeyiz; harfler zamanla açılır, en az ikisi hep kapalı kalır, yanlış yazan yeniden dener; `content/trivia-words.json`), **2 yazmalı** (22 sn, öneri listeli; `content/trivia.json`, `content/answer-bank.json`; film cevaplarında İngilizce ad da doğru). Gecenin ilk kelime sorusu hep "Gelin promosyonu" (tanıtım klibinin devamı). Aynı gece soru tekrar etmez | Şık / yazı |

**Yazılı cevap değerlendirme:** büyük/küçük harf, Türkçe harf, noktalama yok sayılır; Roma rakamı = sayı ("Rocky IV" = "Rocky 4"); kısaltma noktaları birleşir ("G.O.R.A." = "gora"); uzun cevapta tek harf yazım hatası kabul ama sayı farklıysa asla; numaralı devam filminde alt başlık yazılmasa da olur. Doğru cevap 500-1000 puan (hızlı olan fazla).

**Gece Yarısı (`midnight`, Aralık 22):** TV'deki saat 2027'ye geri sayar, son saniyeler gizlenir; tam sıfırda telefondaki tek düğmeye (ŞİMDİ!) bas. Düğme ortada, yuvarlaktır; yanına değmek basmak sayılmaz (Aralık 23). 5 tur: 3 sn gizli, 5 sn gizli, hızlı akan saat, yavaş akan saat, son tur 2 kat. Tam sıfır 10 puan, 2 sn ve üstü sapma 0; erken ve geç eşit sayılır.

### 3.9 Aksiyon oyunlarına eklenenler (Aralık 17)

- Telefonda canlı durum: arabada sıran ve eşyan, merdivende yükseklik ve sıran, böcekte canın ve ayakta kalan sayısı.
- Parçacık ve kamera sarsıntısı (çarpma, düşme, eşya).
- **Ters Merdiven (50 sn):** olaylar: ⚡ elektrik kesildi (merdiven 3 sn durur), 🔥 indirim çılgınlığı (hızlanır), 🧳 valiz yağmuru (tüm şeritlere aynı anda valiz), **Güvenlik** (Aralık 23: tepede belirir; "DUR!" derken basan yakalanır, geri düşer ve sersemler; telefon kırmızı yanar, o sırada valiz gelmez). Olaylar 7-10 sn'de bir, bir turda sırası karışık, tekrar etmeden gelir. 📦 kargo yakalayan öndekine valiz yollar. 🛍️ poşet yakalayan 2,5 sn sprint atar.
- **Böcek İstilası (75 sn, çoğu tur ~50 sn'de biter):** masaya sırayla üç güç çıkar, ilk basan alır: 🧯 ilaç etrafı temizler, 🛡️ kalkan bir ısırığı karşılar (12 sn), 🧊 buz bütün böcekleri 4 sn yavaşlatır. 🕷️ Sürü bir yandan sıra halinde akar; alan daraldıkça sürü seyrelir, arasından hep geçilir. **Aralık 24 (kullanıcı: "sonlara doğru kaçmak imkânsız, daha uzun sürsün"):** kovalayan böcek 4 sn sonra vazgeçer (önceden hiç bırakmıyordu), hiçbir böcek oyuncudan hızlı değil, alan daha yavaş ve daha az küçülür. İtme gücü artırıldı (Aralık 17).
- **Pahalı Araba (yarış ~70 sn):** yolda parlayan hız şeritleri; liderlik değişince duyuru.

### 3.10 Zoomies (`zoomies`) — Aralık 16

gamebuddies.io'daki Zoomies'ten esinlenen ışık motoru (Tron / snake) oyunu. **Herkes kendi telefonundan oynar.**

- **Kural:** Motor hep ileri gider ve arkasında kalıcı ışık duvarı bırakır. Duvara, arena kenarına ya da herhangi bir ize (kendininki dahil) çarpan elenir. Son kalan turu alır. **5 tur**.
- **Kontrol:** telefonda alt kısımda büyük **◀ SOL · 💨 DASH · SAĞ ▶**. SOL/SAĞ 90° döndürür (gidiş yönüne göre). Hızlı çift dokunuş U dönüşü yapar (dönüşler arasında en az ~1 birim yol bekletilir, kendine çarpmaz). Dash 1 sn ×1,85 hız; her tur 1 hak.
- **Telefon ekranı:** tam ekran **3B, motorun arkasından takip kamerası** (gamebuddies havası). Gidiş yönü hep ileri; altta görüntünün üstünde yuvarlak ◀ SOL · 💨 DASH · ▶ SAĞ düğmeleri (dokunma alanı tüm sütun). Üstte tur, kalan oyuncu, dash/kalkan. Mini harita **yok**: genel durum için TV'ye bakılır. Dokununca motor ve kamera hemen döner (gecikme hissedilmez), TV onaylayınca yumuşakça eşitlenir. Dash'te ekranda "ZIP!" ve görüş açısı genişler. Elenince kamera yükselip arenayı yukarıdan gösterir.
- **Görünüm (TV ve telefon aynı dünya, Aralık 16):** çizgi film + Tron: mor zemin üstünde kalın turuncu ızgara (her tur başka zemin rengi), turkuaz arena duvarı, oyuncu renginde pastel ışık duvarları, yuvarlak "motor" karakterleri, elmas parçacıklar. Telefonda gün batımı göğü ve şehir silüeti.
- **TV:** hafif köşeden (20°), yukarıdan bakan 3B arena; kamera sabit, herkes hep ekranda. Arena, soldaki skor listesinin sağındaki boş alanı dolduracak kadar yakın (Aralık 16: tam köşe görünümü ekranın yarısını boş bırakıyordu). Arena daraldıkça kamera yaklaşır.
- **Telefon akıcılığı:** paketler arası motorlar hız × süre ile tahmin edilir. Yeni paket gelince eski ve yeni tahmin AYNI ana göre karşılaştırılır, fark kısa sürede sönen bir ofset olur (Aralık 16: bu fark yanlış anda hesaplanınca motor saniyede 12 kez bir kare durup yetişiyordu). TV her pakete saatini koyar; Wi-Fi paketleri toplu teslim etse de tahmin doğru yerde kalır. Konumlar 2 basamakla gider. Akıcılık ölçümü: telefonu `/play?azdebug=1` ile açınca kare kare konum `window.__azTrace`'e yazılır.
- **Daralma:** 20. sn'den sonra kenarlar kırmızıya döner ve içeri kayar (en küçük 24×24). Dışarıda kalan elenir. Tur en fazla 75 sn.
- **Puan:** turda senden önce elenen her oyuncu için 1, tek kalan +1 bonus. Aynı anda elenenler eşit. Toplam puana göre sıralama.
- **Turlar arası güç seçimi (12 sn):** herkese 3 rastgele güç sunulur, biri seçilir ve oyun sonuna kadar kalır: ⚡ Turbo (+%12 hız, 3 kez), 💨 Ekstra Dash (her tur +1 hak, 3 kez), 🛡️ Kalkan (her tur 1 çarpmadan kurtulur: 1,1 sn hayalet, duvardan seker), ✂️ Kısa İz (izin 80/50/32 birimden sonra arkadan silinir), 👻 Hayalet Dash (dash atarken izlerden geçer).
- **Ölünce:** izi 1,2 sn içinde söner ve engel olmaktan çıkar. Birinin izine çarpınca `birini-dusurme` anlık klibi. Zoomies'in anlık klipleri (`birini-dusurme`, `kendi-izine`, `son-iki`, `daralma`) **tur başına** bir kez; sonraki turlarda tekrar çalabilir (Aralık 18, kullanıcı kararı).
- **Ters kontrol turu (Aralık 18):** turların yarısından sonraki ilk tur (5 turda 3. tur) SOL sağa, SAĞ sola döndürür. TV'de tur başında "🔀 TERS TUR!" duyurusu ve üst satırda uyarı; telefonda geri sayımda açıklama ve üstte yanıp sönen "🔀 TERS". Telefonun gecikmesiz dönüş tahmini de ters döner.
- **İz dibi (Aralık 20, kullanıcı isteği):** başkasının izinin dibinden (baştan ize 1,6 birimden yakın) giden, 1 sn sonra ×1,45 hızlanır ve yakın kaldığı sürece hızlı gider; uzaklaşınca (köşelerde 0,2 sn pay) normale döner. Dash ile üst üste biner. Kendi izi sayılmaz. Hızlanınca motorun alevi yanar, TV'de (boşsa) "⚡ Ad iz dibinde!" duyurusu; telefonda üstte "⚡ İZ DİBİ…" (doluyor) → yanıp sönen "⚡ İZ DİBİ!".
- **Ağ:** simülasyon TV'de; TV saniyede 12 kez arena durumunu (`stream` mesajı: başlar, yönler, iz köşeleri) sunucu üzerinden bütün telefonlara yollar. Sunucu saklamaz; yavaş telefonda kuyruk birikirse kareyi atlar. Telefon aradaki kareleri hız ve yönle tahmin eder.

### 3.11 Gecenin Özeti (Wrapped)

Son turun klibi ve puan tablosundan hemen sonra (Aralık 20, kullanıcı isteği; önceden final klipleri Wrapped'den önce arka arkaya geliyordu): Spotify Wrapped tarzı tam ekran slaytlar (en çok oynanan oyun, birincilik kralı, hep ikinci, gecenin yükselişi, sonunculuk abonesi, kozunu en iyi oynayan, gecenin vurgunu, oyun ustaları, ilk 5). **Görünüm (Aralık 23, kullanıcı: "çok sade, daha şatafatlı"):** akan renkli zemin, dönen ışınlar, konfeti, slaydın kişisi dev karakter olarak zıplar, rakamlar sayarak artar, puan çubukları dolar; arkada müzik. Aynı anda her telefonda kişisel özet (sıran, birinciliklerin, en iyi ve en zor oyunun); Game Show'da özet boyunca telefon "Ekrana bak" der, sırayı finalden önce söylemez. Boşluk: sonraki slayt. İlk 5 slaytından önce "İşte sıralamalar · Sondan başlıyoruz" slaytı ve final klipleri (sonuncu → sondan ikinci → hep ikinci → şampiyon) girer; sonra ilk 5, sonra (parti modlarında) 2026 foto sunumu, sonra jenerik.

### 3.12 2026 foto sunumu (Aralık 20, kullanıcı isteği)

Yalnızca **Game Show** ve **Özel Seçim**'de (tek oyun test modunda yok).

- **Foto adımı:** "Dalavere başlıyor" klibinden hemen sonra, ilk turdan önce. Telefonda "📸 2026 özetin" ekranı: galeriden en fazla **10** foto, küçük resimler, ✕ ile silme, "Bitti ✅" ya da "Fotoğrafım yok, geç". TV'de kim kaç foto koydu (çipler), 3 dk geri sayım. Bağlı gerçek telefonların hepsi bitirince (sahteler beklenmez), 3 dk dolunca ya da Boşluk ile biter. Foto koymak zorunlu değil.
- **Sonradan ekleme:** yükleme Gecenin Özeti başlayana kadar açık kalır; bekleme/izleme/sonuç ekranlarında "📸 Foto ekle (n/10)" düğmesi.
- **Foto işleme:** telefon fotoyu küçültür (uzun kenar 1920, EXIF yönü uygulanır) ve webp (Safari'de jpeg) gönderir; telefonun açamadığı tür (Android'de HEIC) olduğu gibi gider. Sunucu JPEG, HEIC, AVIF, PNG ve WebP kabul eder, HEIC'i `libheif-js` ile ayrı iş parçacığında açar, hepsini `sharp` ile webp'ye çevirir (q80, meta veri silinir) ve `data/photos/` altında saklar. Fotolar yalnızca bu bilgisayarda ve yerel ağda kalır; yeni gecenin foto adımında öncekiler silinir.
- **Sunum:** ilk 5 slaytından sonra, jenerik kliplerinden önce. "2026 · Bizim yılımız" açılışı → kareler → bütün fotolardan mozaik ve "2026 böyle geçti 💛" (5 sn). Arkada `foto-sunumu` (Instant Crush) baştan çalar, mozaikte 3 sn'de söner. Süre en fazla 2,5 dk: kare 3-5 sn, 40 kareden fazlası 2'li/3'lü kolaj (6 foto → 30 sn, 40 → 150 sn, 120 → 40 üçlü kolaj). Kişilerin fotoları sunuma eşit yayılır, aynı kişi art arda gelmez. Yavaş yakınlaşma, 0,6 sn geçiş, dikey fotoda arkada bulanık kopya, köşede "📸 Ad". Fotolar Wrapped sırasında önden indirilir. Boşluk: sonraki kare · Escape: bitir · P: duraklat.
- **Test paneli:** Shift + oyun düğmesi = o oyunu parti modunda (foto adımı ve sunumuyla) aç · "📸 deneme fotoları (24)" sahteler adına örnek foto üretir · "📸 sil" · "▶ 📸 sunum" lobide sunumu hemen oynatır.

## 4. Meme sistemi

Meme'ler oyunun spikeridir. Üç yerde çıkarlar:

| Tür | Ne zaman | Süre |
|---|---|---|
| **Tanıtım** | Gecenin açılışında (`tanitim-genel`) ve her mini oyun o gece ilk kez açılırken (oyunun görülmemiş tanıtım klibi kaldıkça sonraki gelişlerinde de) | en az 15 sn, en fazla 35; daha kısa klip baştan oynar (Aralık 25, kullanıcı isteği; önceden en fazla 15'ti) |
| **Anlık** | Oyun sürerken bir olayda, köşede küçük görüntü ve ses (kutu videonun kendi oranında, kırpılmaz) | en fazla 15 sn (Aralık 23, Azrail klibi için; önceden 12) |
| **Sonuç** | Sonuç ekranından sonra, tam ekran (ekrana sığdırılır: dikey video dikey görünür) | en fazla 35 sn |

**Dikkat kuralları**

- **Oyun sonunda sırayla (Aralık 23, kullanıcı isteği; önceden tek klipti ve kliplerin çoğu hiç görünmüyordu):** olay klibi → sonuncu → birinci. **2-4 klip (Aralık 25, kullanıcı: "2'de çok az gelmeye başladı"; önceden tanıtım dahil en fazla 3'tü):** sonuncu ve birinci hep çalar, uyan olay varsa önlerine en fazla iki olay klibi gelir (`clipQueue`). Sıradaki oyunun tanıtımı ve "son 3 oyun" / "son oyun" duyurusu bu sayıya girmez. Olaylar: oyunda olup köşede çalamayanlar (köşe doluydu ya da okunması gereken foto), sonra gecenin gidişatı (lider devrildi, düşüş…). Önce bu gece görülmemiş klipler çalar. Bir yerin (olay, sonuncu, birinci) bütün klipleri birer kez oynadıysa aralarından rastgele biri tekrar eder; oyunda olup köşeye sığmayan olaylar burada tekrar etmez. **Favoriler (Aralık 25, kullanıcı yıldızladı):** `memes.txt`'de başlığı ★ ile başlayan klip 2-3 durumda durur, üstünden 12 klip geçince aynı gece yeniden çalabilir ve geceler arası hafızada iki kat pay alır. Boşluk ya da yöneticinin "Geç"i sıradakine atlar.
- Aynı anda en fazla 1 anlık meme, iki anlık arasında en az 10 sn, bir oyunda en fazla 4; aksiyon oyunlarında iç tur başına 3 (3 turda 9, Zoomies'te 15). Köşe doluyken gelen olay en fazla 1,5 sn bekler, sonra düşer: geç gelen klip olaydan kopuk duruyordu. Bu gece görülmüş klip ancak son köşe klibinden 25 sn sonra tekrar çalar. Oyunun klipleri tanıtımda yüklenir (`INSTANTS_OF_GAME`) (Aralık 22, kullanıcı isteği: arttırıldı ve hızlandı; Aralık 20'de 45 sn ve oyun başına 2 idi, ondan önce 10 sn ve sınırsız). Köşe kutusu en fazla ekran genişliğinin %35'i, yüksekliğinin %50'si (Aralık 24, kullanıcı: %25 × %36 çok küçüktü). Tur bitince köşedeki klip kapanır, sırada bekleyen de düşer: sonuç ekranına ve sonraki tura taşmaz. **Klip kimseyi örtmez, harita da küçülmez (Aralık 23, kullanıcı isteği):** klip oyuncuların en uzağındaki boş köşede açılır; biri yaklaşınca sönüp başka boş köşede sürer, tam boya yer yoksa önce %85'e, sonra %70'e küçülür, yer açılınca yeniden büyür (Aralık 30; yer, klibin gerçek oranına göre aranır: dikey klip boş yere küçülüyordu), dört köşe de doluysa saydamlaşır. Oyuncu listesinin, süre ve tur yazısının, yazılı oyunlarda soru ve şıkların üstüne de binmez (`corner-spot.ts`). Hediye Bomba'da soldaki oyuncu listesi de haritayı örtmez: salon ekranın tam ortasında simetrik durur, liste yan duvara gelir, kalabalıkta liste sıkışır ve salon gerekirse ortadan küçülür (Aralık 29, kullanıcı: "kamera yamuk"; önceden salon sağa kaydırılıyordu). Böcek İstilası'nda da masa aynı kuralla ortada durur (Aralık 30, kullanıcı: "yine map yamuk").
- Köşe klibinin altında **neden çıktığı** yazar (Aralık 20, kullanıcı isteği; önceden yalnızca ad vardı): "Ayşe kendi izine çarptı", "Cem izine çarptırdı: Burak", "Elektrikler kesildi, kaçın!". Yazılar `src/host/captions.ts`'te; oyun olayın ayrıntısını kendisi verebilir (`emit(olay, kişi, yazı)`). Tur sonunda tam ekran çıkan olay fotosu da aynı yazıyı taşır.
- Bir anlık durumun bütün klipleri görüldüyse aynı durum en erken 30 sn sonra tekrar çalar (Aralık 18: 90 sn Zoomies'in kısa turlarında tekrarı engelliyordu). Oyunlar her anlık olayı oyun başına 1 kez yayar (Dedikodu'da `kart-kazandi` 3 kez; Zoomies'te tur başına 1 kez).
- **Bu oyun mu, genel mi (Aralık 23, kullanıcı isteği: "hangisi hangisi bilmiyoruz"):** tam ekran klibin yazısının üstünde etiket durur: oyunun renginde "Zoomies oyununda" (Aralık 25, kullanıcı isteği; önceden "Bu oyun · Zoomies") ya da sarı "Genel sıralama" (`isNightWide`). Tablolarda ve telefondaki sonuçta da aynı ayrım var.
- **Yazı şeridi (Aralık 22, kullanıcı isteği):** klip yazısı en altta kendi siyah şeridindedir; görüntü şeridin üstünde kalan alana sığar, yazı görüntünün üstüne binmez (tam ekran ve köşe).
- Tam ekran klipte telefonlar kilitlenir, oyun sesi kısılır.
- **Her klibe bir hak (Aralık 23, kullanıcı isteği; Aralık 16'dan beri görülmemiş önce geliyordu):** her klip gecede bir kez oynar. Durumun bütün klipleri birer kez oynayınca haklar yenilenir, sıra her seferinde rastgeledir; başkası varken en son oynayan gelmez. Aynı dosya başka bir durumda çaldıysa hakkı kullanılmıştır. Oyun içi köşe klipleri bundan muaf: bazı olayların tek klibi var, tekrar çalabilirler. Sonuç klibinde, uyan durumlar arasında görülmemiş klibi olan ilk durum seçilir.
- **Tekrar etmesin (Aralık 25, kullanıcı: "bazı şeyler çok sık çıkıyor gibi"):** Büyük ekranın tarayıcısı hangi klibin ve sorunun kaç kez çıktığını geceler arasında da hatırlar (`src/host/history.ts`); en az çıkan önce gelir. Klipler, Film Karesi, Bilgi Yarışması, Kimin 2026'sı? ve Nadir Cevap için geçerlidir.
- **Kesilen sahneler:** 10 ve üstü turluk gecelerde jenerik klipleri (yapımcılar, oyuncular) ile mutlu son arasında hâlâ görülmemiş klipler kısa kısa gösterilir (en fazla 15 klip, her biri en fazla 8 sn; uzun yazı görselleri hariç). Boşluk: sıradaki, Escape: hepsini geç. Ayar: `flow.ts` `OUTTAKES`.
- Kaba hesap: 10 turluk gecede 35-40 klip anı var, kütüphanede ~64 ayrı klip. Görülmemiş önce + oyun içi anlar + kesilen sahneler ile neredeyse hepsi görünür; 20 turda hepsi.
- Durumun klibi yoksa listedeki bir sonraki uygun duruma geçilir. Hiçbiri yoksa meme aşaması atlanır. **Eksik klip asla hata vermez.**

### 4.1 Sonuç durumları (öncelik sırasıyla)

Durumlar üç yuvaya ayrılır (`clipSlot`): **olay**, **sonuncu** (1, 6, 6c, 7c), **birinci** (4, 5, 3b, 8). Her yuvada en üstteki uyan durum seçilir.

| # | Kimlik | Koşul |
|---|---|---|
| 1 | `ust-uste-sonuncu` | Aynı kişi art arda 3 tur tek başına sonuncu (tetiklenince sayaç sıfırlanır) |
| 2 | `lider-devrildi` | Genel liderlik el değiştirdi. 4. turdan itibaren |
| 3 | `siralamada-dusus` | Biri genel sıralamada tek turda 3+ basamak düştü (5 veya daha az oyuncuda 2+). 4. turdan itibaren |
| 4 | `ezici-galibiyet` | 1. ile 2. arasındaki performans farkı 25+, yarışta 5+ sn |
| 5 | `son-anda` | 1. ile 2. arasındaki fark 3 veya daha az, yarışta 0,5 sn veya daha az |
| 3b | `uyanis` | Bir önceki turun tek sonuncusu bu turu tek başına kazandı ("günaydın"). En az 3 kişi |
| 6 | `acik-ara-sonuncu` | Sondan ikinci ile sonuncu arasındaki performans farkı 25+ |
| 6c | `sonuncu` | Üsttekiler tutmasa da oyunun sonuncusu (en fazla 3 kişi berabereyse hepsinin adı yazar; kalabalık beraberlikte çıkmaz; birinci olan kimse sonuncu sayılmaz). Kendi klibi yoksa `acik-ara-sonuncu` ve `ust-uste-sonuncu` klipleri |
| 6b | `basabas-zirve` | Genel sıralamada 1. ile 2. arası 6 puan ya da daha az (ya da liderin %5'i). 3. turdan itibaren |
| 7 | `puan-ucurumu` | Genel 1. ile sonuncu arasındaki fark, o ana dek alınabilecek en yüksek puanın %60'ı veya üstü. 5. turdan itibaren, oyun başına 1 kez. Yazısı sonuncudan birinciye: "Can'dan Ece'ye · Ece uçtu gidiyor" |
| 7b | `orta-sirada` | Biri 4 tur üst üste genel sıralamanın ortasında (ne 1. ne sonuncu). En az 4 kişi, kişi başı gecede 1 kez (klibi çalınca) |
| 7c | `son-ikili` | Oyunun sıralamasında sonda tam 2 kişi berabere (en az 3 kişi). Yazı iki adı da gösterir |
| 7d | `dort-puan` | Biri oyunun kendi içinde (gecenin puanı değil) tam 4 puan topladı |
| 8 | `normal-galibiyet` | Diğerleri tutmazsa. Kazananın kişisel klibi varsa o oynar |

Eşikler tek bir ayar dosyasında (`situations.ts`) durur.

### 4.2 Özel anlar

| Kimlik | Ne zaman |
|---|---|
| `tanitim-genel` | Gecenin açılışı, ilk turdan önce |
| `tanitim-<oyun>` | İlgili mini oyun ilk kez açılırken |
| `kestirme` | Pahalı Araba'da gizli kestirme bulununca (anlık) |
| `purna` | Geridekine Purna çıkınca (anlık) |
| `birini-dusurme` | Bir oyuncu başka birini elettirince; Hediye Bomba'da hediyeyi son anda geçirip patlatınca (anlık) |
| `bomba-patladi` | Hediye Bomba'da hediye elde patlayınca (turun ilk son anda vermesi `birini-dusurme`, son ikiye indiren patlama `son-iki` çalar; turu bitirende klip yok) (anlık) |
| `bocek-isirdi` | Böcek İstilası'nda son can gidince (anlık) |
| `kacin` | Böcek İstilası'nda sürü gelince, Ters Merdiven'de elektrik kesilince, Hediye Bomba'da ışıklar sönünce (anlık) |
| `kendi-izine` | Zoomies'te biri kendi izine çarpınca (anlık) |
| `son-iki` | Zoomies ve Hediye Bomba'da 3+ kişilik turda son iki kişi kalınca (anlık) |
| `daralma` | Zoomies'te arena daralmaya başlayınca (anlık) |
| `fuze` | Pahalı Araba'da güdümlü kartopu birini vurunca (anlık) |
| `roket-yedi` | Pahalı Araba'da biri yarışta 2. kez güdümlü kartopu yiyince (yarış başına 1, anlık) |
| `zabita` | Pahalı Araba'da Zabıta kullanılınca (anlık) |
| `nazar` | Pahalı Araba'da Nazar Boncuğu takılınca, Hediye Bomba'da nazar hediyeyi geri çevirince (anlık) |
| `metrobus` | Pahalı Araba'da Metrobüs'e binilince (anlık, klip bekleniyor) |
| `yoldan-cikardi` | Pahalı Araba'da tos ile rakip yoldan çıkarılınca (anlık) |
| `mor-turbo` | Pahalı Araba'da mor seviye drift mini-turbosu (yarış başına 1, anlık) |
| `roket-start` | Pahalı Araba'da roket start (yarış başına 1, anlık) |
| `ters-yon` | Pahalı Araba'da biri 1,5 sn ters yönde gidince (yarış başına 1, anlık) |
| `cevapsiz` | Hızlı Hesap / Film Karesi / Bilgi Yarışması / Nadir Cevap'ta süre doldu, bağlı bir oyuncu hiç cevap vermedi (anlık) |
| `son-saniye` | Yazılı bilgi oyunlarında son 1,5 sn'de doğru cevap (anlık) |
| `mukemmel` | Renk Hafızası'nda 9+/10 renk · Kimin 2026'sı?'nda kartıyla herkesi yanıltan (anlık) |
| `berbat` | Renk Hafızası'nda denemiş ama 2,5/10 ya da altı · Kimin 2026'sı?'nda kartını herkesin bildiği (anlık) |
| `kart-kazandi` | Dedikodu'da turun en çok oy alan cevabı, tek başına kazandıysa (oyunun ilk üç turunda, anlık) |
| `seri-dogru` | Hızlı Hesap / Film Karesi / Bilgi Yarışması'nda biri 3 soru üst üste tam doğru bilince (oyun başına 1, anlık) |
| `yanlis-hesap` | Hızlı Hesap'ta biri yanlış sonuç yazınca (oyun başına 1, anlık) |
| `yakin-takip` | Pahalı Araba'da rüzgârlık hızlandırması ilk verilince (yarışta 1, anlık). Zoomies'te çalmaz (Aralık 23: orada tampon yok) |
| `foto-sunumu` | Gecenin sonundaki 2026 foto sunumunun müziği (Instant Crush, 2,5 dk) |
| `muzik-<oyun>` | O oyun sürerken arkada döngüde çalan müzik (tam ekran klipte durur, köşe klibinde kısılır) |
| `jenerik-temenni` | Foto sunumunun (Instant Crush) hemen ardından: "2027'ye doğru: plan yok, inanç tam" (Sergen Yalçın, arkada I Will Survive) |
| `jenerik-yapimcilar` | Gecenin sonunda, Wrapped'tan sonra: "Oyunu yaparken: Claude ve ben" |
| `jenerik-oyuncular` | Hemen ardından: "Oyunu oynayanlar: …" (tüm oyuncu adları) |
| `son-3-tur` | Son 3 tur başlarken, puan ikiye katlanma duyurusuyla (tam ekran). Yazısı sonuncudan birinciye: "Can'dan Ece'ye · BÜYÜK FİNAL, puanlar 2 kat!"; ikisinden biri tek kişi değilse yalnız duyuru |
| `son-tur` | Son tura girerken (3+ turluk gecede, tam ekran) |
| `final-sondan-ikinci` | Finalde sondan ikinci için |
| `final-cok-ikinci` | Finalde genel ikinci için (Aralık 20; önceden "en çok tur ikincisi", şampiyonla aynıysa hiç çalmıyordu) |
| `final-sonuncu` | Finalde sonuncu için |
| `final-birinci` | Finalde şampiyon için, tek klip |

Gece sonu sırası (Aralık 20): son turun klibi → puan tablosu → Gecenin Özeti (Wrapped) → "İşte sıralamalar" → final klipleri (sonuncu → sondan ikinci → en çok ikinci → şampiyon) → ilk 5 slaytı → 2026 foto sunumu (parti modlarında, foto varsa) → jenerik klipleri (2027'ye doğru → yapımcılar → oyuncular) → kesilen sahneler (uzun gecelerde) → `jenerik-kapanis` (mutlu son + kayan yazı) → kürsü. Kürsüde butonlar yan yana (üst üste biniyordu), beraberlikte aynı basamaktakiler eşit aralıkla yayılır ve isimleri farklı yükseklikte durur.

**Film jeneriği (Aralık 18, kullanıcı kararı):** `jenerik-kapanis` (mutlu son) klibi oynarken önünde ~34 sn'de aşağıdan yukarı kayan yazı: "Dalavere · bir Doruk Dülger oyunu"; Yapımcı, Yönetmen, Fikir, Oyun tasarımı, Program, Sanat ve grafik, Videoları bulan, Kurgu, Müzik seçimi, Test → **Doruk Dülger**; Hesap kitap → **Levent Alpöge**; Oynayanlar (o gecenin oyuncuları); Video kaynakları (memes.txt linklerindeki hesaplar, en çok kullanılandan aza, `/api/memes` `sources`); "🦁 Mutlu son". Ekip ve alt başlık `content/jenerik-ozel.json` ile değiştirilebilir; "Proje sahibi: dorukdulger" satırı sabittir. Klip yazıdan önce biterse yazı karanlık zeminde sürer; klip yoksa yalnız yazı. Boşluk: hepsini geç, P: duraklat. Sonra kürsü.

**Puan durumu:** Oyun sonucunda yalnız o oyundan kazanılan puan görünür (TV tablosunda ve telefonda "Zoomies oyununda" etiketi, tabloda oyunun rengi); gecenin toplamı yalnız "Gecenin puan durumu" tablosundadır (sarı "Genel" etiketi; Aralık 23, önceden ikisi yan yanaydı ve karışıyordu). Genel tabloda satırlar yeni sıraya kayar, sıra değişimi (▲/▼) yazar. Puan çubukları sade görünümle kalktı (Aralık 22).

### 4.3 Ayarlar

**TV ayarları (Aralık 21, kullanıcı isteği):** büyük ekranda sağ altta ⚙️. Oyun sürerken burada **Lobiye dön** da var (onay sorar; çok oyunlu gece kayıtlıdır, lobiden sürdürülür). **Oyun müziği** açılıp kapatılır (oyun ortasında da; kısayol `M`), seçim bu bilgisayarda saklanır. Yalnız oyun sırasında dönen müziği (`muzik-<oyun>`) keser; klipler, efektler ve foto sunumunun müziği etkilenmez. Oyun sürerken ⚙️ yalnız fare oynayınca görünür. Telefonda ayar yoktur.

Lobide her durum tek tek açılıp kapatılabilir. Mini oyuna özel durumlar yalnızca o oyun açıksa listelenir. Seçimler bir sonraki oyun için hatırlanır.

### 4.4 Klipleri hazırlama

Kaynak liste `content/memes.txt`. Satır biçimi:

```
durum | ad | link | başlangıç-bitiş | başlık | ses
```

- Dosyanın başında örnek satır ve bütün durumların açıklaması durur (Aralık 25, kullanıcı isteği: isteyen link ve saniye yazıp klip ekleyebilsin). Yeni durum eklenince oraya da yazılır; test denetler. Listede olmayan durumda `npm run memes` uyarır.

- `npm run memes` listeyi okur, `yt-dlp` ile indirir, `ffmpeg` ile keser ve `content/memes/<durum>/<ad>.mp4` olarak kaydeder.
- Çıktı: H.264 + AAC, en fazla 720p, ses seviyesi eşitlenmiş (`loudnorm`).
- Aralık boşsa ilk 30 sn alınır. 35 sn'den uzun aralık 35'e kırpılır (müzikte 180).
- 5. sütun **başlık**: klibin okunur adı (ekranda ve listelerde görünür). `npm run memes` her klip için küçük resim de üretir (`content/.thumbs`).
- Listeden silinen satırın klibi de silinir (elle atılanlara dokunulmaz).
- Linki `LINK_YOK` olan satırlar atlanır ve sonda listelenir.
- İşlenmiş ve satırı değişmemiş klip yeniden indirilmez. Aynı link birden çok satırdaysa bir kez indirilir.
- Bir klibin hatası diğerlerini durdurmaz. Sonda başarılı / atlanan / hatalı özeti basılır.
- X giriş isterse: `npm run memes -- --browser chrome` (`yt-dlp --cookies-from-browser`).
- Komutlar kabuk metni birleştirerek değil, argüman dizisiyle çalıştırılır.
- **Hazır paket (Aralık 21, kullanıcı isteği):** listeyle uğraşmak istemeyen `npm run memes:download` ile klipleri tek dosyada indirir (GitHub Releases, `content/memes-pack.json`'daki sha256 ile doğrulanır). Var olan dosyanın üstüne yazmaz, yalnız satırı değişmiş hazır klibi yeniler. Satırın sonunda `kes` yazan kliplerin siyah şeritleri atılır (Aralık 30, kullanıcı isteği: dikey klipler köşede küçük kalıyordu). Oyun müziği pakette, foto sunumunun müziği (uzun ticari şarkı) değil. Üretmek: `npm run memes:pack`.
- Klasöre elle atılan `.mp4`, `.webm`, `.jpg`, `.png` dosyaları da tanınır. Görseller (okunması gereken fotolar) **10 sn** gösterilir, alt yazı fotonun üstüne binmez. Görselin satırına aralık yazılırsa o kadar kalır (ör. `0:00-1:30` = 90 sn, en fazla 120).
- Videosuz tweet: içindeki fotoğraf(lar) otomatik indirilir (fxtwitter, olmazsa vxtwitter). Birden çok foto (ör. uzun yazının ekran görüntüleri) alt alta tek uzun görsel yapılır; TV'de ekranın ~%60'ı genişliğinde ortada durur ve yukarıdan aşağı yavaşça kayar (başta 4 sn, sonda 3 sn bekler).
- Anlık bir durumun görseli köşede gösterilmez (okunamaz): olay o oyunda olduysa, oyun sonundaki olay kliplerinden biri olarak **tam ekran** çıkar.

### 4.5 Oyuncunun kendi meme'i

- Lobide telefondan video seçilir, aralık belirlenir (en fazla 30 sn) ve bir duruma ya da **"ben kazanınca çalsın"** seçeneğine atanır.
- En fazla 100 MB. Sunucu `ffmpeg` ile aynı biçime çevirir (iPhone HEVC/.mov dahil) ve ilerlemeyi gösterir.
- Dosya adı sunucuda üretilir, telefondan gelen ad yol olarak kullanılmaz.
- Ev sahibi yüklenenleri lobide görüp silebilir.

## 5. Teknik yapı

**Yığın:** TypeScript, Vite, Three.js, Node.js 22.12+, `ws`. Dış araçlar: `ffmpeg`, `yt-dlp`. Veritabanı, hesap ve bulut yok.

```
Telefonlar --girdi--> Node sunucu --girdi--> Büyük ekran (oyun burada çalışır)
Telefonlar <--arayüz durumu-- Node sunucu <--durum-- Büyük ekran
```

- **Oyun simülasyonu yalnızca büyük ekranın tarayıcısında çalışır.** Telefonlar girdi yollar, fizik bilmez. Böylece senkron sorunu doğmaz.
- Sunucu oyuncuları, bağlantıları, mesaj iletimini, dosya yüklemeyi ve son skor kaydını yönetir.
- Tek oda vardır. `npm start` ile tek port üzerinden çalışır: `/` büyük ekran, `/play` telefon.

### 5.1 Klasörler

```
src/
  shared/      protokol tipleri, sabitler
  server/      http, ws, yükleme, klip listesi
  host/        sahne, akış yöneticisi, yarışma programı (show*.ts), puanlama, meme yöneticisi
    minigames/<kimlik>/   her mini oyun kendi klasöründe
  phone/       lobi, genel kontroller (çubuk, düğme, direksiyon, şık)
tools/         memes.ts, fake-phones.ts
content/       memes.txt, lines.json, memes/
```

### 5.2 Mini oyun sözleşmesi

```ts
interface MiniGame {
  id: string;
  title: string;
  rule: string;                       // tek cümle
  isAvailable(ctx: GameContext): boolean;
  init(ctx: GameContext): Promise<void>;
  start(): void;
  onInput(playerId: string, input: PlayerInput): void;
  update(dt: number): void;
  isFinished(): boolean;
  getResult(): MiniGameResult;
  dispose(): void;                    // sahne, dinleyici ve GPU kaynakları temizlenir
}

interface MiniGameResult {
  ranking: string[][];                // [["a"], ["b","c"], ["d"]] = b ve c berabere
  performance: Record<string, number>;// 0-100
  marginSeconds?: number;             // yalnızca yarış: 1. ve 2. arası
}
```

- Mini oyun başka mini oyunu import etmez. Puan ve meme bilmez, yalnızca `ctx.emit("shortcut_found", playerId)` gibi olay yayar.
- İçinde birkaç tur olan oyun `registry.ts` → `rounds` ile tanımlanır; `Series` her tur için yeni bir oyun kurar, eskisini söker. Mini oyun bunu bilmez. Akış için oyunun kimliği `gift-bomb*5` gibi iç tur sayısını da taşıyabilir.
- `ctx.roundOver(başlık, satırlar)` / `ctx.roundStart()`: ara tablo telefonlara gider, sonra kontroller döner. `ctx.setAlarm(oyuncu, yazı | null)`: kontrolleri yeniden kurmadan telefonu kırmızıya çevirir ve titretir. `skip?()`: yönetici "Geç" deyince ara tablo kısalır.
- Mini oyun hata fırlatırsa akış yöneticisi turu puansız geçer, gece devam eder.
- Telefon kontrol düzeni mini oyundan veri olarak gelir. Yeni oyun için telefona özel kod yazmak gerekmemelidir.
- İstisna: telefonda canlı oyun görüntüsü gereken oyunlar (Zoomies) düzende `arena` alanını kullanır; telefon bunu `src/phone/arena.ts` ile çizer. Canlı durum `ctx.stream(data)` ile `stream` mesajı olarak gider (sunucu saklamaz, yalnızca iletir). Zoomies'in 3B dünyası `src/shared/zoomies-world.ts`'te ortak; three.js telefona yalnızca bu oyun için ayrı parça olarak (lobide boştayken) iner.

### 5.3 Bağlantı

- Telefon `playerId` değerini ve katılınca aldığı gizli anahtarı `localStorage` içinde tutar. Koparsa otomatik bağlanır, ikisiyle aynı oyuncu olarak döner. Kimlikler herkese gittiği için anahtarsız gelen yeni oyuncu sayılır; foto yükleme ve silme de anahtarı ister.
- Büyük ekran yalnız sunucunun çalıştığı bilgisayarda ya da terminalde yazan `?tv=` adresiyle açılır (`server/access.ts`). Yanlışlıkla açan telefona katılma bağlantısı gösterilir.
- Girdi en fazla 30 Hz gönderilir. Her mesaj tam durumu taşır, kaybolan mesaj takılı düğme bırakmaz. Bağlantı kopunca girdi sıfırlanır.
- Oyun ortasında kopan oyuncunun karakteri durur ve diğerleri gibi sıralanır. Oyun başladığında bağlı değilse o tura girmez, 0 puan alır.
- **Kimse beklerken kilitlenmesin (Aralık 24, kullanıcı: "tüm oyunlardaki flow'u etkileyebilecek durumlar"):**
  - Tanıtım ekranı açıkken geri dönen ya da yeni gelen o oyuna girer (oyun onunla yeniden kurulur, Hazırım diyenler hazır kalır).
  - Tanıtımda bağlı kişi 3'ün altına düşerse oyun kendi başlamaz; yönetici "Beklemeden başla" diyebilir.
  - Oyunda bütün telefonlar birden koparsa oyun durur, biri dönünce sürer.
  - Dedikodu sonucunda yarısı TAMAM deyince (ya da 90 sn sonra) kalanlar için 20 sn geri sayım başlar.
  - Duraklatma (P) klibin süresini de durdurur. Basılı tutulan tuş ekranları art arda geçmez.
  - Lobide kopup hiç dönmeyen, gecenin tablosuna girmez. Adını yazmadan gelen, oyun ortasında telefonundan yazabilir.
  - TV'nin sunucuyla bağlantısı yenilenince telefonlara güncel ekranları yeniden gönderilir. Telefon 5 sn'de bir bağlantısını yoklar; ses gelmezse yeniden bağlanır.
- Sonradan gelen oyuncu bir sonraki turda, 0 puanla katılır.
- Tur arasında bağlı oyuncu 3'ün altına düşerse oyun bekler: "En az 3 kişi gerekli."
- Gece başlarken (fotoğraf adımından sonra) ve her turdan sonra sunucuda `data/night.json`'a yazılır; yeni gece eski kaydı siler. Kayıt en çok 12 saat geçerlidir. Büyük ekran ya da sunucu yeniden başlarsa lobide "Kaldığın yerden devam et" çıkar: puanlar, sıradaki oyunlar ve oyuncular geri gelir. Gece bitince kayıt silinir.

### 5.4 Bilinen tuzaklar

- **HTTP ve telefon:** Yerel ağda `http://` güvenli bağlam sayılmaz. Telefonda jiroskop, Wake Lock ve `crypto.randomUUID` kullanılmaz. Kontroller tamamen dokunmatiktir.
- **Ekran kapanması:** Lobide "Otomatik kilidi kapat" hatırlatması gösterilir.
- **iPhone Safari:** Tam ekran API'sine güvenilmez. `100dvh`, güvenli alan boşlukları ve `touch-action: none` kullanılır. Çift dokunma yakınlaştırması ve metin seçimi engellenir.
- **Çoklu dokunma:** İki düğme aynı anda çalışmalıdır. Pointer Events, parmak başına `pointerId` takibiyle kullanılır.
- **Ses:** Tarayıcı sesli otomatik oynatmayı engeller. Büyük ekranda ilk adım bir "Başlat" tıklamasıdır.
- **Yanlış IP:** Bilgisayarda birden çok ağ arayüzü olabilir. Lobide IP seçilebilir, QR ona göre yenilenir, adres yazıyla da gösterilir.
- **Güvenlik duvarı:** Windows ilk çalıştırmada izin ister. Misafir Wi-Fi cihazları birbirinden yalıtabilir. İkisi de README'de anlatılır.
- **Titreşim:** iPhone'da yoktur, oynanış için gerekli olamaz.

### 5.5 Performans hedefi

Orta seviye laptopta 12 oyuncu ile 1080p'de 60 FPS. Telefon paketi 300 KB altında (gzip), Three.js içermez. Sıradaki tur için olası klipler önceden yüklenir.

## 6. Görünüm

- **Pastel neon (Aralık 22, kullanıcı seçimi: "pastel neon karışımı"):** lacivert zemin, pembe = asıl düğme (Başlat, Hazırım, Gönder), mavi = ikinci seçenek ve seçili ayar, sarı = "şu an önemli olan" yazı (birinci, doğru cevap). Her oyunun bir pastel rengi var (`shared/theme.css` → `--oyun`): menü kartı, tanıtım başlığı ve süre çubuğu aynı rengi taşır, zemine de hafif tonu karışır. Renk Hafızası nötr gridir (renk algısı şaşmasın).
- **Yazı:** her yerde Nunito, pakete gömülü (internet gerekmez). Shrikhand yalnız 3B dükkân tabelalarında.
- **Geri dönüş (Aralık 24, kullanıcı: "ana lobiye hiçbir şekilde dönemiyorum"):** lobideki her ekrandan en çok iki adımda ana lobiye dönülür. Özel Seçim'de "Vazgeç" her zaman ana lobiye götürür ve sırayı siler; onaylanmış sıranın yanında "Ana menü" durur. Sürdürülen gece bitince "Tekrar oyna" o gecenin seçimine döner.
- **Lobi (Aralık 22, kullanıcı isteği: eski düzen):** solda QR ve ayarlar, ortada ağacı ve apartmanlarıyla karlı meydan (kamera uzakta, önü yürümeye boş) ve oyun tezgâhları, sağda katılımcı listesi (hazır olan tikli, yönetici çerçeveli).
- **Oyun ve sonuç ekranları sade (kullanıcı isteği: "daha minimalist"):** düz zemin, kutusuz büyük metin, süs emojisi yok. Oyuncular kısa oyunların altında yalnız avatarıyla durur: cevaplayan parlar.
- 3B sahneler low-poly, gölgeli, parlak renkli; TV'den 3 metre uzaktan okunur. Göstergeler tek tip koyu cam.
- Oyuncular özgün, basit, tombul karakterlerdir: yuvarlak gövde, büyük gözler, pembe yanaklar, göz kırpma. 3B'de ağız yok (gövdeye gömülünce burun deliği gibi duruyordu; Aralık 22). 12 ayırt edilebilir renk, ayrıca isim etiketi ve farklı bir şapka (yalnızca renge güvenilmez). Aynı renk ve şapka 2B avatar olarak listelerde de kullanılır (`shared/avatar.ts`).
- Büyük ekranda yazılar en az 32 px. Bir anda tek ana mesaj.
- Arayüz dili Türkçe, samimi ve kısa. Kod ve dosya adları İngilizce, durum kimlikleri bu dokümandaki gibi.

- **Yarış ışığı (Aralık 22, kullanıcı isteği: "daha belirgin"):** dört pist de aydınlık; dolmuşun tavanı beyaz, gövdesi açık mavi görünür. Tavanda oyuncu renginde bant var, TV'de kim kim belli olur. Eşya kutuları iri ve sık (150 m'de bir); aynı eşya bir oyuncuya son iki eşyasının hemen ardından tekrar gelmez.

## 7. Yapım sırası

Her aşama çalışır halde biter. Kabul testi geçmeden sonrakine geçilmez.

| Aşama | Tarih | İçerik | Kabul testi |
|---|---|---|---|
| 1 | 16-17 Aralık | Sunucu, QR, lobi, yeniden bağlanma, sahte telefon aracı | 3 gerçek telefon katılır. Biri kilitlenip açılınca aynı oyuncu olarak döner |
| 2 | 18-19 Aralık | Akış, puanlama, Pahalı Araba | 3 gerçek, 9 sahte telefonla 3 tur hatasız biter |
| 3 | 20-21 Aralık | Meme sistemi, `npm run memes`, Ters Merdiven | Her durum test panelinden tetiklenir. Klipsiz durum oyunu bozmaz |
| 4 | 22-24 Aralık | Böcek İstilası (Helikopter kapsam dışı) | 10 turluk tam oyun biter |
| 5 | 25-27 Aralık | Kısa ve sosyal oyunlar, Zoomies, telefondan yükleme, sesler | iPhone ve Android'den yüklenen video oyunda oynar |
| 6 | 28-30 Aralık | Yalnızca test ve hata düzeltme, internetsiz prova | Gerçek TV, gerçek Wi-Fi, en az 3 kişiyle tam oyun |

**Kesilenler (Aralık 21, kullanıcı kararı):** Helikopter, Ondan Koyma Cano, 10 Numara Dans ve Repliği Tamamla yapılmayacak (bkz. 9). Süre yetmezse sıradaki kesinti telefondan meme yüklemedir.

## 8. Test

- `npm run phones -- 8`: 8 sahte telefon bağlar ve rastgele girdi yollar. **Yalnızca geliştirme aracıdır, oyunda bot olarak sunulmaz.**
- `/?debug=1`: mini oyunu doğrudan açma, meme durumu tetikleme, FPS.
- Birim testleri: puanlama (beraberlik ve çift puan dahil), durum seçimi ve önceliği, `memes.txt` okuma.

## 9. Kapsam dışı

İnternet üzerinden oynama, hesap, bot, mağaza, çoklu oda, mobil uygulama, kart veya parkur sistemi.

**Yapılmayacak mini oyunlar (Aralık 21, kullanıcı kararı):** Helikopter (`helicopter`), Ondan Koyma Cano (`ice-cream`), 10 Numara Dans (`dance`), Repliği Tamamla (`finish-the-line`). Tasarımları git geçmişinde duruyor.
