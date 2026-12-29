# Güvenlik

*In English: please report vulnerabilities privately via [Report a vulnerability](https://github.com/dorukdulger/dalavere-game/security/advisories/new), not in a public issue. Only the latest release is supported.*

## Açık bildirmek

Bir açık bulursan herkese açık issue yazma, [buradan gizlice bildir](https://github.com/dorukdulger/dalavere-game/security/advisories/new). Yalnız son sürüm desteklenir.

## İndirdiğin dosya güvenli mi

- Yalnız [bu reponun sürüm sayfasından](https://github.com/dorukdulger/dalavere-game/releases/latest) indir.
- Paketleri GitHub Actions bu repodaki koddan üretir ([surum.yml](.github/workflows/surum.yml)). Tarama, deneme virüsünü yakaladığı doğrulanan ClamAV ile yapılır; virüs bulunursa sürüm yayınlanmaz. Rapor sürümdeki `virus-taramasi.txt` dosyasıdır.
- Kod, bağımlılıklar, klipler ve film kareleri her değişiklikte ve her hafta yeniden taranır ([kontrol.yml](.github/workflows/kontrol.yml)).
- Hiçbir tarayıcı kesin garanti vermez. Dosyayı kendin de [VirusTotal](https://www.virustotal.com) gibi bir yerde taratabilirsin.
- İnen dosyanın değişmediğini doğrulamak için parmak izini `SHA256SUMS.txt` ile karşılaştır: Windows `certutil -hashfile Dalavere-Windows.zip SHA256`, Mac `shasum -a 256 Dalavere-Mac.zip`. GitHub CLI ile: `gh attestation verify Dalavere-Mac.zip --repo dorukdulger/dalavere-game`

Paketlerde ücretli Windows ve Apple yayıncı imzası yoktur, ilk açılıştaki uyarı bu yüzden çıkar. Mac'te `Dalavere.command`, sen açmaya izin verdikten sonra "internetten indi" işaretini yalnız kendi `uygulama` klasöründen kaldırır; yoksa macOS oyunun parçalarını tek tek engeller.

## Oyun ne yapar, ne yapmaz

- Bilgisayarında, ev ağına açık küçük bir sunucu çalıştırır. **Sunucuyu internete açma** (port yönlendirme, tünel).
- Oynarken internete bağlanmaz; hesap, reklam ve izleme yoktur.
- Fotolar ve gece kaydı yalnız o bilgisayarda, `data/` klasöründe durur.
- Büyük ekranı, fotoların listesini ve soruların cevaplarını yalnız sunucunun çalıştığı bilgisayar ya da `?tv=` anahtarı olan cihaz açabilir. Bu anahtarı paylaşma.
- Bağlantı şifresizdir (`http`): aynı Wi-Fi'daki teknik bilgisi olan biri trafiği görebilir. Güvenmediğin ortak ağlarda oynama.
- Aynı Wi-Fi'daki herkes telefonuyla odaya katılabilir. İstemediğin kişiyi yönetici lobide çıkarır.
