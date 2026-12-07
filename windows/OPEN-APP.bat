@echo off
REM Opens GrowInch: the installed desktop app if present, otherwise an Edge app window.
set "APPEXE=%ProgramFiles%\GrowInch Inventory\GrowInch Inventory.exe"
if exist "%APPEXE%" (
  start "" "%APPEXE%"
  exit /b 0
)
set "APPEXE=%LOCALAPPDATA%\Programs\GrowInch Inventory\GrowInch Inventory.exe"
if exist "%APPEXE%" (
  start "" "%APPEXE%"
  exit /b 0
)
for /f "tokens=2 delims==" %%p in ('findstr /b "PORT=" "%~dp0..\backend\.env.laptop" 2^>nul') do set "PORT=%%p"
if "%PORT%"=="" set "PORT=8080"
start "" msedge --app=http://localhost:%PORT% --window-size=1366,860
