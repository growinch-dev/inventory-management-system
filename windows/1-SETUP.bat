@echo off
title GrowInch - Setup
setlocal EnableExtensions
cd /d "%~dp0.."
set "ROOT=%CD%"
call "%~dp0use-node.bat"

echo ============================================================
echo   GrowInch Inventory - server setup for this computer
echo ============================================================
echo.

REM ---- 1. Node.js (bundled in the server package, or installed) --------
where node >nul 2>nul
if errorlevel 1 (
  echo [X] Node.js was not found.
  echo     The GrowInch server package includes it in the "node" folder - copy the whole package.
  echo     Or install the LTS version from https://nodejs.org
  pause & exit /b 1
)
for /f %%v in ('node -v') do echo [OK] Node.js %%v

REM ---- 2. MongoDB service ---------------------------------------------
sc query MongoDB >nul 2>nul
if errorlevel 1 (
  echo [X] MongoDB is not installed as a Windows service.
  echo     Install "MongoDB Community Server" with "Install MongoD as a Service" ticked
  echo     ^(see the GrowInch Hosting Guide, step 1^), then run this again.
  pause & exit /b 1
)
sc query MongoDB | find "RUNNING" >nul
if errorlevel 1 (
  echo [..] Starting MongoDB service...
  net start MongoDB >nul 2>nul
)
echo [OK] MongoDB service is installed

REM ---- 3. Server libraries ----------------------------------------------
cd /d "%ROOT%\backend"
if exist "node_modules\express\package.json" (
  echo [OK] Server libraries included in this package
) else (
  echo [..] Installing server libraries ^(needs internet, a few minutes^)...
  call npm install --omit=dev --no-audit --no-fund
  if errorlevel 1 ( echo [X] Installing server libraries failed & pause & exit /b 1 )
)

REM ---- 4. Server settings (.env.laptop) -------------------------------
if not exist ".env.laptop" (
  copy /y "%ROOT%\windows\env.laptop.example" ".env.laptop" >nul
  REM Replace the placeholder with a long random secret for login tokens
  node -e "const fs=require('fs');const f='.env.laptop';fs.writeFileSync(f,fs.readFileSync(f,'utf8').replace('CHANGE_ME_RANDOM_SECRET',require('crypto').randomBytes(48).toString('hex')))"
  echo [OK] Created backend\.env.laptop
) else (
  echo [OK] backend\.env.laptop already exists - keeping your settings
)

REM ---- 5. App screens ---------------------------------------------------
if exist "%ROOT%\frontend\dist-desktop\index.html" (
  echo [OK] App screens included in this package
) else (
  echo [..] Building the app screens ^(needs internet, 1-2 minutes^)...
  cd /d "%ROOT%\frontend"
  call npm install --no-audit --no-fund
  if errorlevel 1 ( echo [X] Frontend install failed & pause & exit /b 1 )
  call npm run build:desktop
  if errorlevel 1 ( echo [X] Build failed & pause & exit /b 1 )
)

if not exist "%ROOT%\windows\logs" mkdir "%ROOT%\windows\logs"
if not exist "%ROOT%\windows\backups" mkdir "%ROOT%\windows\backups"

echo.
echo ============================================================
echo   Setup complete.
echo   Next: double-click 2-SEED-DATABASE.bat  (first time only)
echo ============================================================
pause
