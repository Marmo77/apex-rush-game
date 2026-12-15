@echo off
rem APEX RUSH launcher: opens the single-file build in the default browser (works offline, file://).
set "GAME=%~dp0dist\index.html"
if not exist "%GAME%" (
  echo [APEX RUSH] Brak dist\index.html. Uruchom najpierw:  npm run setup  oraz  npm run build
  pause
  exit /b 1
)
start "" "%GAME%"
