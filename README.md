# Dalavere

Evde, tek büyük ekranın etrafında oynanan parti oyunu. Herkesin telefonu kumanda olur: uygulama yok, hesap yok, QR'ı okutan oyuna girer. 3-12 kişi, 13 mini oyun.

![Pahalı Araba oyunundan bir yarış](docs/gorseller/yaris.webp)

*A Turkish local party game: one big screen, everyone's phone is a controller. It runs on your own computer with Node.js, and phones join by scanning a QR code. The interface is in Turkish.*

## İndir ve oyna

Kod bilmen ya da başka bir program kurman gerekmez. Oyun, klipler ve film kareleri tek dosyada gelir.

| Bilgisayarın | İndir |
|---|---|
| **Windows** 10 / 11 | [Dalavere-Windows.zip](https://github.com/dorukdulger/dalavere-game/releases/latest/download/Dalavere-Windows.zip) |
| **Mac** (macOS 13.5 ve üstü) | [Dalavere-Mac.zip](https://github.com/dorukdulger/dalavere-game/releases/latest/download/Dalavere-Mac.zip) |
| **Linux** (x64) | [Dalavere-Linux.zip](https://github.com/dorukdulger/dalavere-game/releases/latest/download/Dalavere-Linux.zip) |

1. İnen ZIP'i klasöre çıkart (Windows: sağ tık > **Tümünü ayıkla**).
2. Klasördeki **Dalavere** dosyasına çift tıkla (Linux: `./dalavere.sh`). Oyun tarayıcıda açılır.
3. İlk açılışta bilgisayarın uyarır, çünkü oyunun ücretli yayıncı imzası yok:
   - **Windows:** "Windows kişisel bilgisayarınızı korudu" ekranında **Ek bilgi > Yine de çalıştır**. Güvenlik duvarı sorarsa **Özel ağlar**'ı işaretleyip izin ver.
   - **Mac:** Uyarıda **Bitti**'ye bas. **Sistem Ayarları > Gizlilik ve Güvenlik** sayfasının altında **Yine de Aç**'a bas, sonra dosyaya yeniden çift tıkla. Ağ izni sorarsa **İzin Ver**.
4. Sayfada **Başlat**'a tıkla, tam ekran yap ve telefonlarla ekrandaki QR'ı okut. Telefonlar aynı Wi-Fi'da olmalı.

Açılan siyah pencere oyunun kendisidir, bitene kadar kapatma. Kaldırmak için klasörü silmen yeterli. Kliplerin bazılarında küfür ve kaba mizah var; klipsiz oynamak için `uygulama/content/memes` klasörünü sil.

**Güvenli mi?** Paketleri GitHub bu repodaki koddan üretir, ClamAV ile virüs taramasından geçirir ve yayınlamadan önce Windows, Mac ve Linux'ta açıp dener. Tarama raporu (`virus-taramasi.txt`) ve dosyaların parmak izleri [sürüm sayfasındadır](https://github.com/dorukdulger/dalavere-game/releases/latest). Ayrıntılar: [SECURITY.md](SECURITY.md).

## Kaynak koddan çalıştır

Kodla uğraşmak isteyenler için. [Node.js](https://nodejs.org) 22.12 ya da üstü gerekir (kurulumu aşağıda).

```sh
git clone https://github.com/dorukdulger/dalavere-game.git
cd dalavere-game
npm install
npm run memes:download
npm run frames:download
npm run build
npm start
```

`npm run memes:download` oyunların arasında çıkan 104 farklı klibi indirir (yaklaşık 165 MB). Gecenin asıl eğlencesi bunlar, atlamamanı öneririz. Bazılarında küfür ve kaba mizah var; istemezsen o satırı geç, oyun klipsiz de çalışır. [Klipler hakkında](#klip-paketi)

`npm run frames:download` Film Karesi oyununun karelerini indirir (yaklaşık 32 MB). Onlar olmadan bu oyun emoji sorularıyla oynanır. [Kareler hakkında](#film-kareleri)

1. Bilgisayarda `http://localhost:3000` adresini aç, **Başlat**'a tıkla ve tam ekran yap (Windows'ta F11, macOS'te Control + Command + F). Varsa bilgisayarı TV'ye bağla.
2. Telefonlar aynı Wi-Fi'dan ekrandaki QR'ı okutur.
3. İlk giren kişi yöneticidir: karakterini bir tezgâhın önüne yürütüp oyunu seçer. Bundan sonra bilgisayara dokunmak gerekmez.

Oyun gecesinde internet gerekmez, ev ağı yeter.

![Lobi: solda QR, ortada oyun tezgâhları, sağda oyuncular](docs/gorseller/lobi.jpg)

## Node.js kurulumu

Yalnız kaynak koddan çalıştıranlar için.

### Windows

```powershell
winget install OpenJS.NodeJS.LTS Git.Git
```

Terminali kapatıp yeniden aç, sonra yukarıdaki komutları çalıştır. İlk açılışta Windows "Node.js'nin ağa erişmesine izin ver" diye sorar: **Özel ağlar** kutusunu işaretleyip izin ver, yoksa telefonlar bağlanamaz.

### macOS

[Homebrew](https://brew.sh) ile:

```sh
brew install node git
```

Homebrew kullanmıyorsan Node.js'i [nodejs.org](https://nodejs.org) üzerindeki `.pkg` dosyasıyla kur; `git` ilk kullanımda kendiliğinden kurulmayı önerir. Sonra yukarıdaki komutları çalıştır. macOS "node gelen ağ bağlantılarını kabul etsin mi?" diye sorarsa **İzin Ver**'e bas.

### Linux

Node.js 22.12+ ve `git` yeterli. Dağıtımının deposundaki sürüm eskiyse [nodejs.org](https://nodejs.org/en/download) sayfasındaki yöntemi kullan.

## Oyunlar

| | | |
|---|---|---|
| ![Hediye Bomba](docs/gorseller/hediye-bomba.jpg) | ![Böcek İstilası](docs/gorseller/bocek-istilasi.jpg) | ![Ters Merdiven](docs/gorseller/ters-merdiven.jpg) |
| **Hediye Bomba** | **Böcek İstilası** | **Ters Merdiven** |
| ![Zoomies](docs/gorseller/zoomies.jpg) | ![Dedikodu](docs/gorseller/dedikodu.jpg) | ![Bilgi Yarışması](docs/gorseller/bilgi-yarismasi.jpg) |
| **Zoomies** | **Dedikodu** | **Bilgi Yarışması** |

**Aksiyon**

- **Pahalı Araba:** dolmuşlarla yarış; eşya kutuları, drift, rampalar.
- **Ters Merdiven:** aşağı akan merdivende en uzun kalan kazanır.
- **Böcek İstilası:** böceklere değmeden dayan, rakibini üstlerine it.
- **Hediye Bomba:** hediye elinde patlamadan birine değ, ona geçir.
- **Zoomies:** ışık motorunla dön, kimsenin izine çarpma.

**Hızlı oyunlar**

- **Renk Hafızası:** ekrandaki rengi aklında tut, telefonunda aynısını yap.
- **Hızlı Hesap:** en hızlı doğru sonucu yazan kazanır.
- **Film Karesi:** kare hangi filmden? Erken bilen çok kazanır.
- **Bilgi Yarışması:** şıklı, yazmalı ve ters köşe sorular.
- **Gece Yarısı:** saat geri sayar, sonra görünmez olur; tam sıfırda bas.

**Sohbet**

- **Dedikodu:** aranızdan birileri hakkındaki cümlenin boşluğunu doldur, en komiği oylayın.
- **Kimin 2026'sı?:** ekrandaki cevabı kim yazmış, bil.
- **Nadir Cevap:** doğru ama en az bilinen cevabı bul.

Tek oyun, kendi seçtiğin bir sıra ya da **Game Show** oynayabilirsin. Game Show 13, 20 ya da 26 oyunluk bir yarışma programıdır: her oyunu sıralamanın sonuncusu seçer, son 3 oyunda puanlar ikiye katlanır. Gece özet slaytları, foto sunumu, jenerik ve kürsüyle biter. Yarıda kalan gece lobideki "Kaldığın yerden devam et" ile sürer.

Aksiyon oyunlarında asıl olay TV'dedir; yarışta ve Zoomies'te kendi aracını telefonunda da görürsün:

![TV'de yarışın tamamı, telefonda kendi araban](docs/gorseller/tv-ve-telefon.jpg)

## İsteğe bağlı ekler

Hepsi isteğe bağlıdır, oyun bunlar olmadan da tam çalışır.

### Klip paketi

Oyunların arasında duruma uygun kısa klipler oynar (ezici galibiyet, son anda kazanma, sonuncu olma...). İndirilen oyunda klipler hazır gelir. Kaynak koddan çalıştırıyorsan hazır paketi istediğin zaman indirebilirsin:

```sh
npm run memes:download
```

Klipler sosyal medyada paylaşılmış videolardan derlenmiştir. Hakları sahiplerine aittir, MIT lisansına **dahil değildir** ve ticari amaçla kullanılmaz. Bazılarında küfür ve kaba mizah vardır. Bir klibin kaldırılmasını istiyorsan issue aç.

**Kendi klibini ekle:** `content/memes.txt` dosyasına linki, alınacak saniyeleri ve klibin ne zaman çalacağını yaz:

```
son-anda | benim-klibim | https://x.com/hesap/status/123 | 00:03-00:11 | Ekranda görünen ad
```

Bu satır videonun 3-11. saniyelerini alır ve biri oyunu son anda kazanınca çalar. Bütün durumlar ve ne zaman çaldıkları dosyanın başında yazar. Sonra `npm run memes` çalıştır (`ffmpeg` ve `yt-dlp` gerekir, [kurulumu aşağıda](#film-kareleri)); yalnız yeni satırlar iner.

Elinde hazır video varsa `content/memes/<durum>/` klasörüne atman yeterli. Ayrıntılar: [docs/GELISTIRME.md](docs/GELISTIRME.md#klipler).

### Film kareleri

Film Karesi oyunu filmlerin gerçek sahneleriyle oynanır; kareler yoksa emoji soruları gelir. İndirilen oyunda kareler hazır gelir. Kaynak koddan çalıştırıyorsan:

```sh
npm run frames:download
```

Karelerin hakları yapımcılarına aittir, MIT lisansına **dahil değildir** ve ticari amaçla kullanılmaz. Bir karenin kaldırılmasını istiyorsan issue aç.

Hazır paket yerine kareleri kendin de çıkarabilirsin (`ffmpeg` ve `yt-dlp` gerekir):

```sh
# Windows (sonra terminali yeniden aç)
winget install Gyan.FFmpeg yt-dlp.yt-dlp
# macOS
brew install ffmpeg yt-dlp

npm run frames
```

### Kendi jeneriğin

Gecenin sonunda film jeneriği akar. Kendi ekibini yazmak için `content/jenerik-ozel.json` dosyasını oluştur (git'e girmez):

```json
{
  "subtitle": "bir Ayşe Yılmaz oyunu",
  "crew": [
    ["Yapımcı", "Ayşe Yılmaz"],
    ["Müzik seçimi", "Mehmet"],
    ["Çay ve çekirdek", "Zeynep"]
  ]
}
```

O gecenin oyuncuları kendiliğinden eklenir. "Proje sahibi: dorukdulger" satırı her jenerikte kalır. Dosya yoksa oyunun kendi jeneriği oynar.

## Sorun giderme

### Telefon bağlanamıyor

1. **Aynı Wi-Fi mı?** Telefon mobil veriye düşmüş olabilir. Wi-Fi'ı kapatıp aç.
2. **Doğru adres mi?** Lobideki listeden başka bir adres seç (VPN, VirtualBox ve WSL yanlış adres gösterebilir) ya da adresi telefona elle yaz. `http://` ile başlamalı, `https://` değil.
3. **Güvenlik duvarı:**
   - Windows: *Windows Güvenliği > Güvenlik duvarı ve ağ koruması > Bir uygulamaya güvenlik duvarı üzerinden izin ver* altında `Node.js JavaScript Runtime` (ya da `node.exe`) için **Özel** kutusunu işaretle. Ev ağın "Ortak" görünüyorsa *Ayarlar > Ağ ve İnternet > Wi-Fi > (ağın)* altında **Özel ağ** yap.
   - macOS: *Sistem Ayarları > Ağ > Güvenlik Duvarı > Seçenekler* altında `node` (indirilen oyunda `node-arm64` ya da `node-x64`) için gelen bağlantılara izin ver.
4. **Misafir ağı:** bazı modemler misafir ağında cihazları birbirinden yalıtır. Ana ağa geç ya da modemde "istemci yalıtımı" (AP isolation) ayarını kapat. Son çare: bilgisayarı bir telefonun hotspot'una bağla.
5. **Oda dolu:** en fazla 12 kişi. Lobide 2 dakikadan uzun kopuk kalan silinir.

Telefonun ekranı kilitlenirse sorun değil: açınca aynı oyuncu olarak döner.

### Büyük ekran başka bir cihazda

Büyük ekran, sunucunun çalıştığı bilgisayarda açılır; ağdaki başka biri onu ele geçiremez. Başka bir cihazda (ör. TV'nin tarayıcısında) açmak istersen terminalde "Başka cihaz" satırındaki adresi kullan ve kimseyle paylaşma.

### Telefonda tam ekran

iPhone'da sayfa açıkken **Paylaş > Ana Ekrana Ekle**, sonra ana ekrandaki simgeden aç. Android'de tarayıcı menüsünden **Ana ekrana ekle**.

### Başka port

```sh
PORT=4000 npm start                  # macOS, Linux
$env:PORT=4000; npm start            # Windows PowerShell
```

## Klavye kısayolları

| Tuş | İş |
|---|---|
| `P` | Duraklat, devam et |
| `Boşluk` | Sonuç ekranını ya da klibi geç |
| `M` | Oyun müziğini aç, kapat |
| `Esc` | Turu puansız iptal et (onay ister) |

## Gizlilik

iPhone ve Android fotoları (HEIC dahil) olduğu gibi yüklenebilir; konum ve cihaz bilgisi silinerek saklanır. Yüklenen fotolar ve gece kaydı yalnızca sunucuyu çalıştıran bilgisayarda, `data/` klasöründe durur. Yeni gecenin foto adımı eski fotoları siler. Oyun ev ağı için tasarlandı; sunucuyu internete açma.

## Geliştirme

```sh
npm run dev
```

`http://localhost:3000/?debug=1` adresinde sahte oyuncu ekleyen ve oyunları doğrudan başlatan bir test paneli açılır. Ayrıntılar: [docs/GELISTIRME.md](docs/GELISTIRME.md). Oyun kuralları ve tasarım: [GAME_DESIGN.md](GAME_DESIGN.md). Katkı vermek için: [CONTRIBUTING.md](CONTRIBUTING.md).

## Lisans ve teşekkür

Kod [MIT lisansı](LICENSE) ile açıktır; klipler ve film kareleri hariç.

- Zoomies, [gamebuddies.io](https://gamebuddies.io/games/zoomies) oyunundan esinlendi.
- Renk Hafızası fikri [dialed.gg](https://dialed.gg) oyunlarından geldi.
- Sesler ve müzikler BigSoundBank ve OpenGameArt'tan (CC0): [liste](public/sounds/KAYNAKLAR.md).
