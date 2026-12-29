@echo off
chcp 65001 >nul
title Dalavere
set "APP=%~dp0uygulama"
if not exist "%APP%\node.exe" (
  echo.
  echo   Once ZIP dosyasini klasore cikart:
  echo   ZIP dosyasina sag tikla, "Tumunu ayikla" de.
  echo   Sonra cikan klasordeki Dalavere dosyasina cift tikla.
  echo.
  pause
  exit /b 1
)
cd /d "%APP%"
"%APP%\node.exe" sunucu\main.mjs --ev
echo.
pause
