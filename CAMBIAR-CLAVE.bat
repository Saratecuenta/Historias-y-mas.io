@echo off
rem SaraTeCuenta: cambia el usuario y la contrasena del panel.
chcp 65001 >nul
cd /d "%~dp0"
title SaraTeCuenta - cambiar clave

where node >nul 2>nul
if errorlevel 1 (
  echo Falta instalar Node.js. Bajalo de https://nodejs.org ^(version LTS^) y volve a abrir este archivo.
  pause
  exit /b 1
)

node scripts\crear-clave.mjs
echo.
pause
