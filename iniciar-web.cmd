@echo off
rem Arranca la web de Distrito Studio en local y la abre en el navegador.
rem Para pararla, cierra esta ventana (o pulsa Ctrl+C).
title Distrito Studio - servidor local
cd /d "%~dp0"
rem Puerto propio (no el 3000 de npm start) para no chocar con otro servidor que ya este en marcha
set PORT=3100
where node >nul 2>nul
if errorlevel 1 (
  echo No encuentro Node.js. Instala la version 22 o superior desde https://nodejs.org y vuelve a abrir este acceso.
  pause
  exit /b 1
)
rem Si la web ya esta en marcha, solo se abre el navegador
powershell -NoProfile -Command "try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 http://127.0.0.1:%PORT%/api/salud | Out-Null; exit 0 } catch { exit 1 }"
if not errorlevel 1 (
  start "" http://127.0.0.1:%PORT%/
  exit /b 0
)
start "" /b cmd /c "timeout /t 2 /nobreak >nul & start "" http://127.0.0.1:%PORT%/"
node server/servidor.js
if errorlevel 1 pause
