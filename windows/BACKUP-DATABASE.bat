@echo off
title GrowInch - Backup database
setlocal
cd /d "%~dp0"
call "%~dp0find-mongo-tools.bat"
if errorlevel 1 (
  if not "%1"=="silent" pause
  exit /b 1
)

if not exist backups mkdir backups
for /f %%d in ('powershell -NoProfile -Command "Get-Date -Format yyyy-MM-dd_HHmm"') do set "STAMP=%%d"
set "FILE=backups\growinch-%STAMP%.archive.gz"

echo Backing up database to %FILE% ...
"%MONGODUMP%" --uri="mongodb://127.0.0.1:27017" --db=growinch-inventory --archive="%FILE%" --gzip --quiet
if errorlevel 1 (
  echo [X] Backup failed.>> logs\backup.log
  echo [X] Backup failed. Is the MongoDB service running?
  if not "%1"=="silent" pause
  exit /b 1
)
echo [%date% %time%] Backup OK: %FILE%>> logs\backup.log

REM keep the last 30 days of backups
forfiles /p backups /m *.archive.gz /d -30 /c "cmd /c del @path" >nul 2>nul

echo [OK] Backup saved: %~dp0%FILE%
echo     Tip: copy the backups folder to Google Drive / a pen drive once a week.
if not "%1"=="silent" pause
