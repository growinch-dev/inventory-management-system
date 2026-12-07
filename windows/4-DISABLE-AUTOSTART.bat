@echo off
title GrowInch - Disable auto start
del "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\GrowInch Server.vbs" >nul 2>nul
schtasks /delete /f /tn "GrowInch Daily Backup" >nul 2>nul
echo [OK] Auto start and the daily backup task were removed.
echo     (Your data and existing backups are not touched.)
pause
