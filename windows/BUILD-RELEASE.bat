@echo off
title GrowInch - Build release
REM GrowInch office only. Builds the app screens, both MSIs and the server package.
setlocal
cd /d "%~dp0.."
set "OUT=%~1"
if "%OUT%"=="" set "OUT=F:\GrowInch\inventory final bulid"

echo [1/4] App screens...
pushd frontend
call npm run build:desktop || ( popd & echo [X] Frontend build failed & pause & exit /b 1 )
call npm run build || ( popd & echo [X] Web build failed & pause & exit /b 1 )
popd

echo [2/4] GrowInch Inventory MSI...
pushd desktop
call npx electron-builder --win msi --x64 || ( popd & echo [X] App MSI build failed & pause & exit /b 1 )
popd

echo [3/4] License Generator MSI...
pushd license-generator
call npx electron-builder --win msi --x64 || ( popd & echo [X] Generator MSI build failed & pause & exit /b 1 )
popd

echo [4/4] Server package...
node tools\build-release.js "%OUT%" || ( echo [X] Release build failed & pause & exit /b 1 )
echo.
echo [OK] Release ready in %OUT%
pause
