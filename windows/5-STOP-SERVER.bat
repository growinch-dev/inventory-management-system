@echo off
title GrowInch - Stop server
cd /d "%~dp0"
for /f "tokens=2 delims==" %%p in ('findstr /b "PORT=" "..\backend\.env.laptop" 2^>nul') do set "PORT=%%p"
if "%PORT%"=="" set "PORT=8080"

REM Tell the restart loop not to restart, then stop the server process.
echo stop> "%~dp0stop.flag"
set FOUND=
for /f "tokens=5" %%p in ('netstat -ano ^| findstr /r /c:":%PORT% .*LISTENING"') do (
  taskkill /PID %%p /F >nul 2>nul
  set FOUND=1
)
if defined FOUND (echo [OK] GrowInch server stopped.) else (echo The server was not running.)
timeout /t 3 >nul
