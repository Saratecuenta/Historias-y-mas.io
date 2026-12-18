@echo off
rem SaraTeCuenta: comparte el sitio de esta compu por un tunel de Cloudflare, sin publicarlo.
chcp 65001 >nul
cd /d "%~dp0"
title SaraTeCuenta - compartiendo por Cloudflare

where node >nul 2>nul
if errorlevel 1 (
  echo Falta instalar Node.js. Bajalo de https://nodejs.org ^(version LTS^), instalalo y volve a abrir este archivo.
  pause
  exit /b 1
)

if not exist node_modules\wrangler (
  echo Instalando lo necesario ^(solo la primera vez, tarda un par de minutos^)...
  call npm install
)

if not exist .dev.vars (
  node scripts\crear-clave.mjs --inicial
)

echo.
echo Compartiendo SaraTeCuenta. La direccion aparece abajo en unos segundos.
echo Para dejar de compartir, cerra esta ventana.
echo.
node scripts\compartir.mjs
pause
