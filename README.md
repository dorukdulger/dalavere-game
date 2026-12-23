# 🎄 Yılbaşı Partisi

Tek büyük ekran, herkesin telefonu kumanda. Kurallar ve plan: [GAME_DESIGN.md](GAME_DESIGN.md).

## Kurulum

1. [Node.js 20+](https://nodejs.org) kur.
2. Bu klasörde: `npm install`
3. Memeler için iki yol var:
   - **Hazır paket (kolay):** `npm run memes:download` → bizim klipleri tek seferde indirir, başka araç gerekmez.
   - **Kendi listen:** `ffmpeg` ve `yt-dlp` kur: `winget install Gyan.FFmpeg yt-dlp.yt-dlp` (sonra terminali yeniden aç)

## Çalıştırma

| Komut | Ne yapar |
|---|---|
| `npm run dev` | Geliştirme modu. Kodu kaydedince sayfa yenilenir. |
| `npm run build` | Tip kontrolü + üretim paketi (`dist/`) |
| `npm start` | Üretim modu (oyun gecesi bunu kullan, önce `npm run build`) |
| `npm test` | Birim ve bağlantı testleri |
| `npm run phones -- 8` | 8 sahte telefon bağlar (yalnızca test) |
| `npm run memes:download` | Hazır klip paketini indirir (~145 MB) |
| `npm run frames` | Film Karesi oyununun karelerini indirir (yt-dlp ve ffmpeg ister, bkz. Film kareleri) |
| `npm run memes` | `content/memes.txt` listesindeki klipleri indirir ve keser |

Sunucu açılınca terminalde adresler yazar:

- **Büyük ekran:** `http://localhost:3000/` → "Başlat"a tıkla (ses için gerekli), F11 ile tam ekran.
- **Telefonlar:** lobideki QR'ı okutur. QR yanlış adresi gösteriyorsa lobideki listeden başka IP seç.
- **Test paneli:** `http://localhost:3000/?debug=1` → FPS, sahte oyuncu ekleme, oyunu doğrudan başlatma, yapay hata.

Port değiştirmek için: `set PORT=4000 && npm start` (PowerShell: `$env:PORT=4000; npm start`).

### Ana menü (hub)

Büyük ekranda bir kez "Başlat"a tıkla (ses için); sonrası telefondan. Oyunlar lobideki meydanda pazar tezgâhlarıdır ve alanlara ayrılır (Sohbet, Hızlı Oyunlar, Aksiyon): **yönetici** karakteriyle bir alanın önünde durunca oyunları açılır, oyunun önünde 1,5 sn durunca seçilir (tek oyun 1/3/5/10 tur, aksiyon oyunları en az 3, **Game Show** 13/20/26 oyun ya da **Özel Seçim**), sonra Başlat tabelasının önünde durur. Fareyle tıklamak da olur.

**Game Show** bir yarışma programıdır: sunucu yarışmacıları sahneye alır, her oyunu genel sıralamanın sonuncusu telefonundan seçer (o oyunda kendi puanı 1,5 kat), bölüm sonlarında puanlar sondan başa açıklanır ve reklam arası verilir. Son 3 oyun puanların iki kat olduğu Büyük Final'dir. 13 oyunluk gecede her oyun bir kez oynanır.

Yönetici ilk giren kişidir; sağdaki katılımcı listesinde bir isme tıklayınca ya da yöneticinin telefonundan başkasına geçer. Tanıtımda "Beklemeden başla", aralarda "Geç", gece sonunda "Tekrar oyna" / "Başka oyun seç" onun telefonunda çıkar.

Şu an açık oyunlar:

- **🎁 Sosyal:** Dedikodu (oyuncuların adlarıyla kurulan cümlelerde boşluk doldurma), Kimin 2026'sı? (Wrapped kartları), Nadir Cevap (listeden seç)
- **⚡ Kısa:** Renk Hafızası, Hızlı Hesap, Film Karesi, Bilgi Yarışması, Gece Yarısı (saat gizlenir, tam sıfırda bas)
- **🏃 Aksiyon:** Pahalı Araba, Ters Merdiven, Böcek İstilası, Hediye Bomba (elinde patlamadan başkasına geçir), Zoomies (ışık motorları; herkes kendi telefon ekranından oynar). Her biri tek oyundur ama içinde 3 tur (Zoomies'te 5) ve ara puan tablosu vardır

Gece sonunda **Gecenin Özeti** (Spotify Wrapped tarzı slaytlar + herkesin telefonunda kişisel özet) oynar, sonra kürsü.

### Tek başına denemek

1. `npm run dev`, bilgisayarda `http://localhost:3000/?debug=1` aç, Başlat'a tıkla.
2. Telefonla QR'ı okut, Hazırım'a bas, karakterini çubukla yürüt. Yalnız sahteler varken yönetici sahtedir: yön tuşlarıyla yürür.
3. Test panelinde oyun simgeli düğmeler (ör. `🏎️ 1`, `🛗 3`): eksik oyuncuları sahte telefonla tamamlar ve o oyunu 1 ya da 3 tur başlatır. Sahte oyuncuları otopilot oynar, sen telefonla katılırsın.
4. Test panelindeki açılır listeden her meme durumunu tek tek **▶ tam** / **▶ anlık** ile tetikleyebilirsin.

## His ayarları

| Oyun | Dosya |
|---|---|
| Pahalı Araba (hız, dönüş, kayma, çarpışma, kamera, hız şeritleri) | [expensive-car/tuning.ts](src/host/minigames/expensive-car/tuning.ts) |
| Ters Merdiven (akış hızı, adım, valiz, olaylar, poşet) | `ESCALATOR_TUNING` → [reverse-escalator/index.ts](src/host/minigames/reverse-escalator/index.ts) |
| Zoomies (hız, dash, daralma, çarpışma) | `Z` → [zoomies/sim.ts](src/host/minigames/zoomies/sim.ts); tur sayısı, güçler → `T`, `PERKS` → [zoomies/index.ts](src/host/minigames/zoomies/index.ts) |
| Zoomies görünümü (renkler, zemin temaları, iz yüksekliği) | `THEMES` ve sabitler → [zoomies-world.ts](src/shared/zoomies-world.ts); telefon kamerası `CAM` → [arena3d.ts](src/phone/arena3d.ts); TV kamera açısı `T.camElev`, `T.camAzim` → [zoomies/index.ts](src/host/minigames/zoomies/index.ts) |
| Böcek İstilası (alan, böcek sıklığı, itme, ilaç, sürü) | `BUG_TUNING` → [bug-invasion/index.ts](src/host/minigames/bug-invasion/index.ts) |
| Hediye Bomba (hız, atılma, fitil, hediye sayısı, eşyalar; haritalar ve kayganlık) | `B`, `MAPS` → [gift-bomb/sim.ts](src/host/minigames/gift-bomb/sim.ts); karanlık → `DARK` [gift-bomb/index.ts](src/host/minigames/gift-bomb/index.ts) |
| Aksiyon oyunlarının iç tur sayısı | `rounds` → [registry.ts](src/host/minigames/registry.ts); ara tablo süresi → [series.ts](src/host/minigames/series.ts) |
| Meme durum eşikleri (4.1) | [situations.ts](src/host/situations.ts) |
| Meme süreleri (köşe 15 sn, görsel 10 sn) | [shared/memes.ts](src/shared/memes.ts); köşe klipleri arası (10 sn), köşe boyutu (`CORNER_SIZE`), yer değiştirmesi [corner-spot.ts](src/host/corner-spot.ts), uzun yazı kayması → [host/memes.ts](src/host/memes.ts); oyun başına köşe klibi sınırı `CORNER_CLIPS`, oyun sonundaki olay klibi sayısı `RESULT_EVENTS` ve kesilen sahneler `OUTTAKES` → [flow.ts](src/host/flow.ts) |

`npm run dev` açıkken dosyayı kaydet, büyük ekran yenilenir; test panelinden hemen dene.

## İçerik dosyaları (yeniden derlemeden düzenlenir)

| Dosya | Ne |
|---|---|
| `content/films.json` | Film/dizi veritabanı: `{ "tr", "year", "en"?, "aka"?, "series"?, "tv"? }` — Türkçe ve İngilizce ad ve `aka` içindekiler doğru sayılır; aynı `series` kısmi puan alır |
| `content/emoji-films.json` | Kareler inmemişse Film Karesi'nin yedek emoji soruları: `{ "emoji", "answer", "hint"? }` — `answer` films.json'daki Türkçe ad olmalı; `hint` TV'de 💡 satırı |
| `content/trivia-choice.json` | Bilgi Yarışması'nın şıklı soruları: `{ "q", "a", "wrong": [3 şık], "level": 1-3 }` |
| `content/trivia-ters.json` | Bilgi Yarışması'nın ters köşe soruları: `{ "q", "a", "wrong": [3 şık], "note"?: "sonuçta çıkan espri", "all"?: true }` (`all`: her şık doğru) |
| `content/trivia-ozel.json` | İsteğe bağlı, aynı biçim. Git'e girmez: yalnız bu bilgisayarda kalacak sorular için |
| `content/trivia-words.json` | Bilgi Yarışması'nın kelime soruları: `{ "q": "ipucu", "a": "cevap", "accept"? }` (3-12 harf) |
| `content/trivia.json` | Bilgi Yarışması'nın yazmalı soruları: `{ "q", "a", "kind", "accept"?, "tol"? }` — kind: person/country/city/place/element/planet/film/other/number/year |
| `content/answer-bank.json` | Bilgi Yarışması öneri listeleri (türe göre); doğru cevabı ele vermesin diye bol çeldirici |
| `content/rare-prompts.json` | Nadir Cevap soruları (dar tut: 10-70 cevap); `answers`: geçerli cevap listesi, **en bilinenden en az bilinene sıralı** (puan sıradaki yerden gelir, 1-5), eş anlamlılar `\|` ile (`"Kıbrıs\|Kuzey Kıbrıs\|KKTC"`); `source`: `deezer` ya da boş (Vikipedi); `starts`: harfli soruda o harf |
| `content/year-prompts.json` | Kimin 2026'sı? soruları |
| `content/gossip.json` | Dedikodu cümleleri: `{1}` `{2}` `{3}` oyuncu adı, `____` boşluk; ad ekleri `{1:in}` Ali'nin, `{1:i}` Ali'yi, `{1:e}` Ali'ye, `{1:de}` Ali'de, `{1:den}` Ali'den, `{1:le}` Ali'yle |
| `content/memes.txt` | Klip listesi: `durum \| ad \| link \| aralık \| başlık` |

`npm test` içerik dosyalarını da denetler (ör. her emoji cevabı listede mi, başka bir film yanlışlıkla doğru sayılıyor mu).

## Memeler

### Hazır paket

`npm run memes:download` klipleri GitHub Releases'ten indirip kurar. Kendi eklediğin kliplerin üstüne yazmaz. Bağlantın yavaşsa `memes.tar`'ı tarayıcıdan indirip `npm run memes:download -- --file memes.tar` ile kur. Foto sunumunun müziği (ticari şarkı) pakette yoktur, `npm run memes` onu listeden indirir; müziksiz de her şey çalışır.

Klipler internetten derlenmiştir, hakları sahiplerine aittir ve MIT lisansına **dahil değildir**. Bir klibin kaldırılmasını istiyorsan issue aç.

Paketi yenilemek (repo sahibi): `npm run memes` → `npm run memes:pack` → `content/.cache/memes.tar`'ı tarihli yeni bir adla (ör. `memes-2026-12-22.tar`) `memes` sürümüne yükle → `content/memes-pack.json`'da `url`'yi o ada çevirip commit'le. Eski dosyanın üstüne yazma: parmak izini eski `memes-pack.json` ile doğrulayan dallarda indirme bozulur.

### Kendi listen

1. `content/memes.txt` içinde `LINK_YOK` yazan yerlere X/YouTube linki koy (biçim dosyanın başında).
2. `npm run memes` → indirir, keser, sesi eşitler: `content/memes/<durum>/<ad>.mp4`. Değişmeyen satır yeniden indirilmez.
3. X giriş isterse: `npm run memes -- --browser chrome`
4. Elle de ekleyebilirsin: `content/memes/<durum>/` klasörüne `.mp4`, `.webm`, `.jpg`, `.png` at. Görseller 10 sn gösterilir; memes.txt'de görselin satırına aralık yazarsan (ör. `0:00-1:30`) o kadar kalır. Çok fotolu tweet alt alta tek uzun görsel olur ve TV'de kayarak okunur.
5. Deneme videoları: `npm run memes -- --placeholders` → `content/memes-test/`. Bunlar **yalnızca `/?debug=1` modunda** ve o durumun gerçek klibi yoksa oynar.

Klibi olmayan durum hata vermez: sıradaki uygun duruma geçilir, hiçbiri yoksa meme aşaması atlanır.

Her klibin gecede **bir oynama hakkı** var; durumun bütün klipleri birer kez oynayınca rastgele tekrar ederler. Oyun içi köşe klipleri bundan muaf. 10+ turluk gecede sonuna kadar görülmemiş kalanlar jenerikten önce "🎬 Kesilen Sahneler" olarak kısa kısa gösterilir (Boşluk: sıradaki, Escape: hepsini geç).

## Film kareleri

Film Karesi oyunu, filmlerin gerçek sahneleriyle oynanır. Kareler repoda yoktur, herkes kendi bilgisayarında çıkarır:

`npm run frames` → `content/frames/<film>/1.webp…4.webp`. yt-dlp ve ffmpeg gerekir (memelerle aynı araçlar), anahtar ya da hesap gerekmez. Yarıda kesilirse yeniden çalıştır, kaldığı yerden sürer.

Hangi filmin hangi videosundan hangi saniyeler alınacağı `content/film-frames.json`'da yazar. Kaynak filmin YouTube'daki fragmanıdır; eski Türk filmlerinde ve bazı dizilerde yayınlanmış filmin/bölümün kendisi. Saniyeler **zordan kolaya** sıralıdır: ilk kare yalnızca bir manzara ya da ayrıntı, son kare filmi ele veren kare. Bir kareyi beğenmezsen saniyesini değiştirip `npm run frames` çalıştır, yalnız o film yenilenir.

Kendi karelerin için `content/frames/<film>/` klasörüne `.jpg` ya da `.png` at (en az 2; sıra dosya adına göre). İçinde bunlardan olan klasöre `npm run frames` dokunmaz. **Kareler yoksa oyun emoji sorularıyla oynanır.** Karelerin hakları yapımcılarına aittir, MIT lisansına dahil değildir.

## iPhone'da tam ekran

Safari'nin üst çubukları yatayda ekranın bir kısmını kaplar ve web sayfası bunları gizleyemez. Çözüm: telefonda sayfa açıkken **Paylaş ⬆️ → Ana Ekrana Ekle**, sonra ana ekrandaki 🎄 simgesinden aç. Sayfa tam ekran açılır. (Lobide bu ipucu da yazıyor.) Android'de: menü ⋮ → Ana ekrana ekle.

## Windows güvenlik duvarı

İlk `npm start`/`npm run dev` sırasında Windows "Node.js'nin ağa erişmesine izin ver" diye sorar:

- **Özel ağlar** kutusunu işaretle → İzin ver.
- Pencereyi kaçırdıysan: *Windows Güvenliği → Güvenlik duvarı ve ağ koruması → Bir uygulamaya güvenlik duvarı üzerinden izin ver → Ayarları değiştir* → listede `Node.js JavaScript Runtime` için **Özel** kutusunu işaretle.
- Ev Wi-Fi'n Windows'ta "Ortak" görünüyorsa: *Ayarlar → Ağ ve İnternet → Wi-Fi → (ağın) → Ağ profili türü: Özel*.

## Telefon bağlanamıyor

Sırayla dene:

1. **Aynı Wi-Fi mı?** Telefon mobil veriye düşmüş olabilir. Wi-Fi'ı kapatıp aç.
2. **Doğru IP mi?** Lobideki açılır listeden diğer adresi seç (VirtualBox, WSL, VPN adaptörleri yanlış IP verebilir). Yazılı adresi telefonda elle dene.
3. **Güvenlik duvarı:** yukarıdaki adımlar. Hızlı test: bilgisayarın kendi tarayıcısında `http://<IP>:3000/play` açılıyor mu?
4. **Misafir Wi-Fi / "AP isolation":** bazı modemler misafir ağında cihazları birbirinden yalıtır. Ana ağa bağlan ya da modemde "istemci yalıtımı"nı kapat. Son çare: bilgisayarı telefonun hotspot'una bağla.
5. **`https://` yazmış olabilir:** adres `http://` ile başlamalı.
6. **Oda dolu:** en fazla 12 kişi. Lobide 2 dakikadan uzun kopuk kalan otomatik silinir.

Telefon ekranı kilitlenirse sorun değil: açınca kendiliğinden bağlanır ve aynı oyuncu olarak döner.

## Ev sahibi tuşları (oyun sırasında)

| Tuş | İş |
|---|---|
| `P` | Duraklat / devam |
| `Boşluk` | Sonuç/puan ekranını (ileride klibi) geç |
| `M` | Oyun müziğini aç / kapat (lobide ve oyunda sağ alttaki ⚙️ ile de) |
| `Esc` | Turu iptal et, puansız geç (onay ister) |

## Klasörler

```
src/shared/   protokol tipleri, sabitler
src/server/   http, ws, oda (oyuncu kaydı)
src/host/     büyük ekran: sahne, lobi, akış yöneticisi, puanlama, final
  minigames/<kimlik>/   her mini oyun kendi klasöründe
src/phone/    telefon: lobi, genel kontroller
tools/        fake-phones.ts, memes.ts, meme-pack.ts, film-frames.ts
test/         vitest
```

Yeni mini oyun: `src/host/minigames/<kimlik>/` altında `MiniGame` arayüzünü uygula, [registry.ts](src/host/minigames/registry.ts)'ye bir satır ekle. Telefon kontrolleri oyunun `layout` verisinden kurulur; telefona kod yazmak gerekmez.

## Teşekkür ve lisanslar

- Zoomies, [gamebuddies.io](https://gamebuddies.io/games/zoomies) oyunundan esinlenmiştir.
- Trampet, fanfar ve müzikler: BigSoundBank ve OpenGameArt (CC0), liste [public/sounds/KAYNAKLAR.md](public/sounds/KAYNAKLAR.md).
- Renk Hafızası fikri [dialed.gg](https://dialed.gg) oyunlarından esinlenmiştir.

Kod [MIT lisansı](LICENSE) ile açıktır (klipler hariç, bkz. Memeler).

Katkı vermek için: [CONTRIBUTING.md](CONTRIBUTING.md) (fork → branch → pull request).
