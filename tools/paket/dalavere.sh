#!/bin/sh
# Dalavere: ./dalavere.sh ile calistir. Kaynak kod: https://github.com/dorukdulger/dalavere-game
cd "$(dirname "$0")/uygulama" || exit 1
exec ./node sunucu/main.mjs --ev
