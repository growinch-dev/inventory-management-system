@echo off
title GrowInch - Allow other computers to connect
REM Needs administrator rights: re-launch elevated if necessary.
net session >nul 2>&1
if errorlevel 1 (
  echo Asking for administrator permission...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
for /f "tokens=2 delims==" %%p in ('findstr /b "PORT=" "%~dp0..\backend\.env.laptop" 2^>nul') do set "PORT=%%p"
if "%PORT%"=="" set "PORT=8080"

netsh advfirewall firewall delete rule name="GrowInch Server" >nul 2>&1
netsh advfirewall firewall add rule name="GrowInch Server" dir=in action=allow protocol=TCP localport=%PORT% profile=private,domain >nul
if errorlevel 1 ( echo [X] Could not add the firewall rule. & pause & exit /b 1 )

echo [OK] Other computers on this office network can now connect on port %PORT%.
echo.
echo On each user's computer, install GrowInch-Inventory-Setup.msi and enter this server address:
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4 Address"') do (
  for /f "tokens=* delims= " %%b in ("%%a") do echo     http://%%b:%PORT%
)
echo.
echo Note: the Wi-Fi/LAN must be set as a "Private" network on this laptop
echo (Settings ^> Network ^& internet ^> Wi-Fi ^> your network ^> Private network).
pause
