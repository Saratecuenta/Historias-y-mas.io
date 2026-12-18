@echo off
rem SaraTeCuenta: prende el sitio en esta compu (igual que en GitHub Pages) y lo abre en el navegador.
chcp 65001 >nul
cd /d "%~dp0"
title SaraTeCuenta - sitio local

where node >nul 2>nul
if errorlevel 1 (
  echo Falta instalar Node.js. Bajalo de https://nodejs.org ^(version LTS^), instalalo y volve a abrir este archivo.
  pause
  exit /b 1
)

echo.
echo Prendiendo SaraTeCuenta en http://localhost:8788/Historias-y-mas.io/ ...
echo Para apagarlo, cerra esta ventana.
echo.
start "" "http://localhost:8788/Historias-y-mas.io/"
node scripts\servir.mjs --port 8788
pause
