@echo off
rem SaraTeCuenta: prende el sitio en esta compu y lo abre en el navegador.
chcp 65001 >nul
cd /d "%~dp0"
title SaraTeCuenta - sitio local

where node >nul 2>nul
if errorlevel 1 (
  echo Falta instalar Node.js. Bajalo de https://nodejs.org ^(version LTS^), instalalo y volve a abrir este archivo.
  pause
  exit /b 1
)

if not exist node_modules\wrangler (
  echo Instalando lo necesario ^(solo la primera vez, tarda un par de minutos^)...
  call npm install
  if errorlevel 1 (
    echo No se pudo instalar. Revisa tu conexion a internet y proba de nuevo.
    pause
    exit /b 1
  )
)

if not exist .dev.vars (
  node scripts\crear-clave.mjs --inicial
)

echo.
echo Prendiendo SaraTeCuenta en http://localhost:8788 ...
echo Para apagarlo, cerra esta ventana.
echo.
node scripts\dev.mjs --port 8788 --abrir
pause
