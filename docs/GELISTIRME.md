# Geliştirme

Kurulum ve oynanış için [README](../README.md), kurallar ve tasarım için [GAME_DESIGN.md](../GAME_DESIGN.md).

## Komutlar

| Komut | Ne yapar |
|---|---|
| `npm run dev` | Geliştirme modu. Kodu kaydedince sayfa yenilenir. |
| `npm run build` | Tip kontrolü ve üretim paketi (`dist/`) |
| `npm start` | Üretim modu (oyun gecesi bunu kullan, önce `npm run build`) |
| `npm test` | Birim ve bağlantı testleri |
| `npm run phones -- 8` | 8 sahte telefon bağlar (yalnızca test) |
| `npm run memes:download` | Hazır klip paketini indirir |
| `npm run memes` | `content/memes.txt` listesindeki klipleri indirir ve keser |
| `npm run frames:download` | Film Karesi oyununun hazır karelerini indirir |
| `npm run frames` | Kareleri videolardan kendin çıkarır |

`memes` ve `frames` komutları `ffmpeg` ve `yt-dlp` ister. Windows: `winget install Gyan.FFmpeg yt-dlp.yt-dlp`, macOS: `brew install ffmpeg yt-dlp`.

## Tek başına denemek

1. `npm run dev`, bilgisayarda `http://localhost:3000/?debug=1` aç, Başlat'a tıkla.
2. Telefonla QR'ı okut, Hazırım'a bas, karakterini çubukla yürüt. Yalnız sahteler varken yönetici sahtedir: yön tuşlarıyla yürür.
3. Test panelindeki oyun simgeli düğmeler eksik oyuncuları sahte telefonla tamamlar ve o oyunu 1 tur başlatır. Sahte oyuncuları otopilot oynar, sen telefonla katılırsın.
4. Paneldeki listeden her klip durumunu "tam" (tam ekran) ya da "anlık" (köşede) düğmesiyle tetikleyebilirsin.

## Klasörler

```
src/shared/   protokol tipleri, sabitler
src/server/   http, ws, oda (oyuncu kaydı), erişim izinleri
src/host/     büyük ekran: sahne, lobi, akış yöneticisi, puanlama, final
  minigames/<kimlik>/   her mini oyun kendi klasöründe
src/phone/    telefon: lobi, genel kontroller
tools/        fake-phones.ts, memes.ts, meme-pack.ts, film-frames.ts, frame-pack.ts
test/         vitest
```

Yeni mini oyun: `src/host/minigames/<kimlik>/` altında `MiniGame` arayüzünü uygula, [registry.ts](../src/host/minigames/registry.ts) dosyasına bir satır ekle. Telefon kontrolleri oyunun `layout` verisinden kurulur; telefona kod yazmak gerekmez.

## Erişim izinleri

[access.ts](../src/server/access.ts):

- Telefon katılınca kendi gizli anahtarını alır. Aynı oyuncu olarak dönmek, foto yüklemek ve silmek bu anahtarı ister; oyuncu kimlikleri herkese gittiği için kimlik tek başına yetmez.
- Büyük ekran yalnız sunucunun çalıştığı bilgisayardan ya da `?tv=<anahtar>` ile açılır.
- Başka sitelerin sayfaları WebSocket'e bağlanamaz.
- Anahtarlar `data/secret` dosyasından türetilir. Dosyayı silersen telefonlar yeni oyuncu sayılır ve TV anahtarı değişir.

## His ayarları

| Oyun | Dosya |
|---|---|
| Pahalı Araba (hız, dönüş, kayma, çarpışma, kamera, hız şeritleri) | [expensive-car/tuning.ts](../src/shared/expensive-car/tuning.ts) |
| Ters Merdiven (akış hızı, adım, valiz, olaylar, poşet) | `ESCALATOR_TUNING`: [reverse-escalator/index.ts](../src/host/minigames/reverse-escalator/index.ts) |
| Zoomies (hız, dash, daralma, çarpışma) | `Z`: [zoomies/sim.ts](../src/host/minigames/zoomies/sim.ts); tur sayısı ve güçler `T`, `PERKS`: [zoomies/index.ts](../src/host/minigames/zoomies/index.ts) |
| Zoomies görünümü (renkler, zemin temaları, iz yüksekliği) | `THEMES` ve sabitler: [zoomies-world.ts](../src/shared/zoomies-world.ts); telefon kamerası `CAM`: [arena3d.ts](../src/phone/arena3d.ts); TV kamera açısı `T.camElev`, `T.camAzim`: [zoomies/index.ts](../src/host/minigames/zoomies/index.ts) |
| Böcek İstilası (alan, böcek sıklığı, itme, güçler, sürü) | `BUG_TUNING`: [bug-invasion/index.ts](../src/host/minigames/bug-invasion/index.ts) |
| Hediye Bomba (hız, atılma, fitil, hediye sayısı, eşyalar, haritalar, kayganlık) | `B`, `MAPS`: [gift-bomb/sim.ts](../src/host/minigames/gift-bomb/sim.ts); karanlık `DARK`: [gift-bomb/index.ts](../src/host/minigames/gift-bomb/index.ts) |
| Aksiyon oyunlarının iç tur sayısı | `rounds`: [registry.ts](../src/host/minigames/registry.ts); ara tablo süresi: [series.ts](../src/host/minigames/series.ts) |
| Klip durumlarının eşikleri | [situations.ts](../src/host/situations.ts) |
| Klip süreleri (köşe 15 sn, görsel 10 sn) | [shared/memes.ts](../src/shared/memes.ts) |
| Köşe klipleri (ara, boyut `CORNER_SIZE`, uzun yazı kayması) | [host/memes.ts](../src/host/memes.ts); yer değiştirme: [corner-spot.ts](../src/host/corner-spot.ts) |
| Oyun başına köşe klibi `CORNER_CLIPS`, oyun sonundaki olay klibi `RESULT_EVENTS`, kesilen sahneler `OUTTAKES` | [flow.ts](../src/host/flow.ts) |

`npm run dev` açıkken dosyayı kaydet, büyük ekran yenilenir; test panelinden hemen dene.

## İçerik dosyaları

Yeniden derlemeden düzenlenir. `npm test` bunları da denetler (ör. her emoji cevabı listede mi, başka bir film yanlışlıkla doğru sayılıyor mu).

| Dosya | Ne |
|---|---|
| `content/films.json` | Film ve diziler: `{ "tr", "year", "en"?, "aka"?, "series"?, "tv"? }`. Türkçe ve İngilizce ad ile `aka` içindekiler doğru sayılır; aynı `series` kısmi puan alır |
| `content/emoji-films.json` | Kareler inmemişse Film Karesi'nin yedek soruları: `{ "emoji", "answer", "hint"? }`. `answer`, films.json'daki Türkçe ad olmalı |
| `content/film-frames.json` | Hangi filmin hangi videosundan hangi saniyeler alınacağı |
| `content/trivia-choice.json` | Bilgi Yarışması, şıklı: `{ "q", "a", "wrong": [3 şık], "level": 1-3 }` |
| `content/trivia-ters.json` | Bilgi Yarışması, ters köşe: `{ "q", "a", "wrong": [3 şık], "note"?: "sonuçta çıkan espri", "all"?: true }` (`all`: her şık doğru) |
| `content/trivia-ozel.json` | İsteğe bağlı, aynı biçim. Git'e girmez: yalnız bu bilgisayarda kalacak sorular için |
| `content/trivia-words.json` | Bilgi Yarışması, kelime: `{ "q": "ipucu", "a": "cevap", "accept"? }` (3-12 harf) |
| `content/trivia.json` | Bilgi Yarışması, yazmalı: `{ "q", "a", "kind", "accept"?, "tol"? }`. kind: person/country/city/place/element/planet/film/other/number/year |
| `content/answer-bank.json` | Bilgi Yarışması öneri listeleri (türe göre); doğru cevabı ele vermesin diye bol çeldirici |
| `content/rare-prompts.json` | Nadir Cevap (dar tut: 10-70 cevap). `answers`: geçerli cevaplar, **en bilinenden en az bilinene sıralı** (puan sıradaki yerden gelir, 1-5), eş anlamlılar `\|` ile (`"Kıbrıs\|Kuzey Kıbrıs\|KKTC"`); `source`: `deezer`, `appstore`, `youtube`, `youtube-wiki`, `imdb-wiki`, `elle` (ölçülemedi, sırayı biz verdik) ya da boş (Vikipedi); `starts`: harfli soruda o harf; `off: true`: soru sorulmaz, adları yine tanınır |
| `content/year-prompts.json` | Kimin 2026'sı? soruları |
| `content/gossip.json` | Dedikodu cümleleri: `{1}` `{2}` `{3}` oyuncu adı, `____` boşluk; ad ekleri `{1:in}` Ali'nin, `{1:i}` Ali'yi, `{1:e}` Ali'ye, `{1:de}` Ali'de, `{1:den}` Ali'den, `{1:le}` Ali'yle |
| `content/jenerik-ozel.json` | İsteğe bağlı jenerik: `{ "subtitle", "crew": [["görev", "kişi"]] }`, en fazla 40 satır. Git'e girmez |
| `content/memes.txt` | Klip listesi: `durum \| ad \| link \| aralık \| başlık \| ses` |

## Klipler

### Kendi listen

1. `content/memes.txt` içine X, TikTok ya da YouTube linkini, alınacak aralığı (`00:03-00:11`) ve durumu yaz. Örnek satır ve bütün durumların listesi dosyanın başında. Tanınmayan durumda `npm run memes` uyarır.
2. `npm run memes` indirir, keser, sesi eşitler: `content/memes/<durum>/<ad>.mp4`. Değişmeyen satır yeniden indirilmez. Videonun içinde siyah şerit varsa satırın sonuna `| kes` yaz: şeritler atılır, görüntü büyür.
3. X giriş isterse: `npm run memes -- --browser chrome`
4. Elle de ekleyebilirsin: `content/memes/<durum>/` klasörüne `.mp4`, `.webm`, `.jpg`, `.png` at. Görseller 10 sn gösterilir; memes.txt'de görselin satırına aralık yazarsan (ör. `0:00-1:30`) o kadar kalır. Çok fotolu tweet alt alta tek uzun görsel olur ve TV'de kayarak okunur.
5. Deneme videoları: `npm run memes -- --placeholders` komutu `content/memes-test/` klasörünü doldurur. Bunlar **yalnızca `/?debug=1` modunda** ve o durumun gerçek klibi yoksa oynar.

Klibi olmayan durum hata vermez: sıradaki uygun duruma geçilir, hiçbiri yoksa klip aşaması atlanır.

Her klibin gecede **bir oynama hakkı** var; durumun bütün klipleri birer kez oynayınca rastgele tekrar ederler. Oyun içi köşe klipleri bundan muaf. 10 ve üstü oyunluk gecede sonuna kadar görülmemiş kalanlar jenerikten önce "Kesilen Sahneler" olarak kısaca gösterilir (Boşluk: sıradaki, Escape: hepsini geç).

### Hazır paket

`npm run memes:download` klipleri GitHub Releases'ten indirip kurar, kendi eklediğin kliplerin üstüne yazmaz; yalnız `memes.txt` satırı sonradan değişmiş hazır klipleri yeniler. Bağlantın yavaşsa dosyayı [memes sürümünden](https://github.com/dorukdulger/dalavere-game/releases/tag/memes) tarayıcıyla indirip kur: `npm run memes:download -- --file memes-2026-12-30.tar`. Foto sunumunun müziği (ticari şarkı) pakette yoktur, `npm run memes` onu listeden indirir; müziksiz de her şey çalışır.

Paketi yenilemek (repo sahibi): `npm run memes`, sonra `npm run memes:pack`. Çıkan `content/.cache/memes.tar` dosyasını tarihli yeni bir adla (ör. `memes-2026-12-30.tar`) `memes` sürümüne yükle, `content/memes-pack.json` içindeki `url` değerini o ada çevirip commit'le. Eski dosyanın üstüne yazma: parmak izini eski `memes-pack.json` ile doğrulayan dallarda indirme bozulur.

## Sürüm yayınlamak

Kod bilmeyenlerin indirdiği paketleri GitHub Actions üretir. Repo sahibi:

```sh
git tag v1.0.0
git push origin v1.0.0
```

[surum.yml](../.github/workflows/surum.yml) testleri çalıştırır, paketleri üretir, ClamAV ile tarar, Windows, Mac (iki işlemci) ve Linux'ta açıp dener; hepsi geçerse sürümü yayınlar. Yayınlamadan denemek için: `surum-deneme/` ile başlayan bir dal gönder ya da GitHub'da **Actions > Sürüm > Run workflow**.

- Paketi kendi bilgisayarında üretmek (macOS, Linux): `npm run paket -- mac`. Çıkan dosya `paket/` klasöründedir. Yalnız git'teki içerik, hazır klip paketi ve hazır kareler girer; kendi jeneriğin, soruların, kliplerin, karelerin ve `data/` girmez.
- Virüs taraması: `npm run virus` (ClamAV gerekir, kurulumu [virus-tara.sh](../tools/virus-tara.sh) başında).
- Paketteki Node.js sürümü ve parmak izleri [paket.ts](../tools/paket.ts) başındadır. Node güvenlik güncellemesi çıkınca oradan yükselt.
- Klip ya da film karesi kaldırmak: o paketi yenile, yeni sürüm yayınla ve onu içeren eski sürümlerin zip'lerini sil.

## Film kareleri

`npm run frames:download` hazır kareleri `memes` sürümünden indirip kurar, karesi olan filme dokunmaz. Elle indirdiysen: `npm run frames:download -- --file frames-<tarih>.tar`.

Hazır kareleri yenilemek (repo sahibi): `npm run frames`, sonra `npm run frames:pack`. Çıkan `content/.cache/frames-<tarih>.tar` dosyasını `memes` sürümüne yükle, **sonra** `content/frames-pack.json` dosyasını commit'le. Eski dosyanın üstüne yazma. Bazı filmler çıkarılamıyorsa `npm run frames:pack -- --eksikle`.

`npm run frames` kareleri `content/frames/<film>/1.webp` ... `4.webp` olarak yazar. Anahtar ya da hesap gerekmez. Yarıda kesilirse yeniden çalıştır, kaldığı yerden sürer.

Kaynak filmin YouTube'daki fragmanıdır; eski Türk filmlerinde ve bazı dizilerde yayınlanmış filmin ya da bölümün kendisi. Saniyeler **zordan kolaya** sıralıdır: ilk kare yalnızca bir manzara ya da ayrıntı, son kare filmi ele veren kare. Bir kareyi beğenmezsen `content/film-frames.json` içindeki saniyesini değiştirip `npm run frames` çalıştır, yalnız o film yenilenir.

Kendi karelerin için `content/frames/<film>/` klasörüne `.jpg` ya da `.png` at (en az 2; sıra dosya adına göre). İçinde bunlardan olan klasöre `npm run frames` dokunmaz. Karelerin hakları yapımcılarına aittir, MIT lisansına dahil değildir.
