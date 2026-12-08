@echo off
title GrowInch - Start server
setlocal
cd /d "%~dp0"

for /f "tokens=2 delims==" %%p in ('findstr /b "PORT=" "..\backend\.env.laptop" 2^>nul') do set "PORT=%%p"
if "%PORT%"=="" set "PORT=8080"

netstat -ano | findstr /r /c:":%PORT% .*LISTENING" >nul
if not errorlevel 1 (
  echo The server is already running on port %PORT%.
  goto open
)

call "%~dp0find-pg-tools.bat" >nul 2>nul
if defined GI_PGSERVICE ( sc query %GI_PGSERVICE% | find "RUNNING" >nul || net start %GI_PGSERVICE% >nul 2>nul )

echo Starting GrowInch server in the background...
wscript "%~dp0run-hidden.vbs"

REM wait up to 30 seconds for it to answer
for /l %%i in (1,1,30) do (
  powershell -NoProfile -Command "try { (Invoke-WebRequest -UseBasicParsing http://localhost:%PORT%/api/health -TimeoutSec 2) | Out-Null; exit 0 } catch { exit 1 }" && goto ready
  timeout /t 1 /nobreak >nul
)
echo [X] The server did not start. Open windows\logs\server.log to see why.
pause & exit /b 1

:ready
echo [OK] Server is running: http://localhost:%PORT%

:open
start "" "%~dp0OPEN-APP.bat"
timeout /t 3 >nul
