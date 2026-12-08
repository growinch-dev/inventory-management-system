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

REM ---- 2. PostgreSQL ------------------------------------------------------
call "%~dp0find-pg-tools.bat"
if errorlevel 1 ( pause & exit /b 1 )
echo [OK] PostgreSQL found: %PGBIN%
if defined GI_PGSERVICE (
  sc query %GI_PGSERVICE% | find "RUNNING" >nul
  if errorlevel 1 (
    echo [..] Starting PostgreSQL service %GI_PGSERVICE%...
    net start %GI_PGSERVICE% >nul 2>nul
  )
)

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

REM ---- 5. Database connection (asked once) -------------------------------
findstr /r /b /c:"DATABASE_URL=postgres" ".env.laptop" >nul
if not errorlevel 1 (
  echo [OK] Database connection already set
  goto screens
)
echo.
echo Enter the password of the PostgreSQL "postgres" user
echo ^(the one you chose when installing PostgreSQL^).
:askpw
set "PGPW="
set /p "PGPW=PostgreSQL password: "
if not defined PGPW goto askpw
set "PGPASSWORD=%PGPW%"
"%PGBIN%\psql.exe" -h 127.0.0.1 -U postgres -d postgres -w -tAc "select 1" >nul 2>nul
if errorlevel 1 (
  echo [X] Could not sign in to PostgreSQL with that password. Try again.
  goto askpw
)
"%PGBIN%\psql.exe" -h 127.0.0.1 -U postgres -d postgres -w -tAc "select 1 from pg_database where datname='growinch'" | find "1" >nul
if errorlevel 1 (
  "%PGBIN%\createdb.exe" -h 127.0.0.1 -U postgres -w growinch
  if errorlevel 1 ( echo [X] Could not create the "growinch" database & pause & exit /b 1 )
  echo [OK] Created database "growinch"
) else (
  echo [OK] Database "growinch" already exists
)
REM write DATABASE_URL (password read from the environment, URL-encoded)
node -e "const fs=require('fs');const f='.env.laptop';let s=fs.readFileSync(f,'utf8');const url='postgres://postgres:'+encodeURIComponent(process.env.PGPW)+'@127.0.0.1:5432/growinch';if(s.includes('DATABASE_URL_PLACEHOLDER'))s=s.replace('DATABASE_URL_PLACEHOLDER',url);else s=s.replace(/^\s*MONGODB_URI=.*$/m,'')+'\r\nDATABASE_URL='+url+'\r\n';fs.writeFileSync(f,s)"
set "PGPW="
set "PGPASSWORD="
echo [OK] Database connection saved in backend\.env.laptop

:screens
REM ---- 6. App screens ---------------------------------------------------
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
