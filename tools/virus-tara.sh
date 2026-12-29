#!/usr/bin/env bash
# Klasörleri ClamAV ile tarar, sonucu ekrana ve rapora yazar. Virüs bulunursa ya da tarayıcı çalışmazsa hata verir.
#   npm run virus                     → bu klasör (bağımlılıklar ve klipler dahil)
#   npm run virus -- klasör1 klasör2  → verilen klasörler
#   RAPOR=dosya.txt npm run virus     → rapor bu dosyaya da yazılır
# Kurulum: macOS "brew install clamav", Ubuntu "sudo apt install clamav". İmzaları indirmek için bir kez: freshclam
set -euo pipefail
command -v clamscan >/dev/null || { echo "❌ clamscan yok. Kur: brew install clamav (macOS) ya da sudo apt install clamav (Linux), sonra freshclam"; exit 2; }
[ $# -gt 0 ] || set -- .
tmp=$(mktemp -d)
trap 'rm -rf "${tmp:?}"' EXIT

# Tarayıcı gerçekten çalışıyor mu: zararsız EICAR deneme dosyasını yakalamalı (metin bölünmüş: bu betik virüs sanılmasın)
printf '%s%s' 'X5O!P%@AP[4\PZX54(P^)7CC)7}$EICAR-STANDARD-' 'ANTIVIRUS-TEST-FILE!$H+H*' > "$tmp/eicar.txt"
# (virüs bulununca çıkış kodu 1'dir, burada beklenen bu)
clamscan --no-summary "$tmp/eicar.txt" > "$tmp/deneme.txt" 2>&1 || true
if ! grep -q 'FOUND' "$tmp/deneme.txt"; then
  cat "$tmp/deneme.txt"
  echo "❌ Tarayıcı deneme virüsünü yakalamadı, sonucuna güvenilmez (freshclam çalıştırdın mı?)"; exit 2
fi

code=0
clamscan --recursive --infected --max-filesize=1000M --max-scansize=1000M --alert-exceeds-max=yes --exclude-dir='/\.git$' "$@" > "$tmp/sonuc.txt" 2>&1 || code=$?
{
  echo "Dalavere virüs taraması"
  echo "Tarayıcı: $(clamscan --version)"
  echo "Deneme virüsü (EICAR): yakalandı, tarayıcı çalışıyor"
  case $code in 0) echo "Sonuç: TEMİZ" ;; 1) echo "Sonuç: VİRÜS BULUNDU" ;; *) echo "Sonuç: TARAMA TAMAMLANAMADI" ;; esac
  cat "$tmp/sonuc.txt"
} | tee "${RAPOR:-/dev/null}"
exit "$code"
