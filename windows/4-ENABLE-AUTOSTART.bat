@echo off
title GrowInch - Auto start and daily backup
cd /d "%~dp0"

REM 1) Start the server automatically when you log in to Windows (no admin needed)
set "STARTUP=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
> "%STARTUP%\GrowInch Server.vbs" (
  echo ' Starts the GrowInch server at Windows logon
  echo CreateObject^("WScript.Shell"^).Run """%~dp0run-hidden.vbs""", 0, False
)
echo [OK] The server will start automatically when Windows starts.

REM 2) Back up the database every day at 1:00 PM
schtasks /create /f /tn "GrowInch Daily Backup" /sc daily /st 13:00 /tr "\"%~dp0BACKUP-DATABASE.bat\" silent" >nul
if errorlevel 1 (
  echo [!] Could not create the daily backup task. You can still run BACKUP-DATABASE.bat by hand.
) else (
  echo [OK] Daily database backup scheduled at 1:00 PM  ^(saved in windows\backups^)
)

REM 3) Desktop shortcut - only if the GrowInch Inventory app (MSI) is not installed
if exist "%ProgramFiles%\GrowInch Inventory\GrowInch Inventory.exe" goto shortcut_done
powershell -NoProfile -Command ^
  "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Desktop')+'\GrowInch.lnk');" ^
  "$s.TargetPath='%~dp0OPEN-APP.bat'; $s.WorkingDirectory='%~dp0'; $s.WindowStyle=7;" ^
  "$s.IconLocation='%~dp0growinch.ico,0'; $s.Description='GrowInch Inventory'; $s.Save()"
echo [OK] "GrowInch" shortcut added to the desktop.
:shortcut_done
echo.
echo To remove auto start later, run 4-DISABLE-AUTOSTART.bat
pause
