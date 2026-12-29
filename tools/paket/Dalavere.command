#!/bin/bash
# Dalavere: cift tikla, oyun tarayicida acilir. Kaynak kod: https://github.com/dorukdulger/dalavere-game
cd "$(dirname "$0")/uygulama" || exit 1

# macOS internetten inen her dosyayi isaretler ve oyunun kendi parcalarini tek tek engeller.
# Sen bu dosyayi acmaya izin verdikten sonra isaret YALNIZ bu klasorden kaldirilir; bilgisayarin ayari degismez.
xattr -dr com.apple.quarantine . 2>/dev/null

if [ "$(uname -m)" = "arm64" ]; then NODE=./node-arm64; else NODE=./node-x64; fi
"$NODE" sunucu/main.mjs --ev
echo
read -r -p "  Pencereyi kapatmak icin Enter'a bas. "
