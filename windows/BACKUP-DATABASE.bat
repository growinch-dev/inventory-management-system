@echo off
title GrowInch - Backup database
setlocal
cd /d "%~dp0"
call "%~dp0use-node.bat"
call "%~dp0find-pg-tools.bat"
if errorlevel 1 (
  if not "%1"=="silent" pause
  exit /b 1
)
set "DBURL="
for /f "usebackq delims=" %%u in (`node "%~dp0print-db-url.js"`) do set "DBURL=%%u"
if not defined DBURL (
  echo [X] No database settings found. Run 1-SETUP.bat first.
  if not "%1"=="silent" pause
  exit /b 1
)

if not exist backups mkdir backups
if not exist logs mkdir logs
for /f %%d in ('powershell -NoProfile -Command "Get-Date -Format yyyy-MM-dd_HHmm"') do set "STAMP=%%d"
set "FILE=backups\growinch-%STAMP%.dump"

echo Backing up database to %FILE% ...
"%PGBIN%\pg_dump.exe" --format=custom --no-owner --file="%FILE%" --dbname="%DBURL%"
if errorlevel 1 (
  echo [X] Backup failed.>> logs\backup.log
  echo [X] Backup failed. Is the PostgreSQL service running?
  if not "%1"=="silent" pause
  exit /b 1
)
echo [%date% %time%] Backup OK: %FILE%>> logs\backup.log

REM keep the last 30 days of backups
forfiles /p backups /m *.dump /d -30 /c "cmd /c del @path" >nul 2>nul

echo [OK] Backup saved: %~dp0%FILE%
echo     Tip: copy the backups folder to Google Drive / a pen drive once a week.
if not "%1"=="silent" pause
