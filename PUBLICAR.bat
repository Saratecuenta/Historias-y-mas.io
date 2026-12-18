@echo off
rem SaraTeCuenta: publica el sitio en internet (Cloudflare Pages).
chcp 65001 >nul
cd /d "%~dp0"
title SaraTeCuenta - publicar

where node >nul 2>nul
if errorlevel 1 (
  echo Falta instalar Node.js. Bajalo de https://nodejs.org ^(version LTS^) y volve a abrir este archivo.
  pause
  exit /b 1
)

if not exist node_modules\wrangler (
  echo Instalando lo necesario ^(solo la primera vez^)...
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

node scripts\publicar.mjs
echo.
pause
