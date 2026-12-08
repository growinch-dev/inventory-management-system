@echo off
title GrowInch - Restore database from a backup
setlocal
cd /d "%~dp0"
call "%~dp0use-node.bat"
call "%~dp0find-pg-tools.bat" || (pause & exit /b 1)
set "DBURL="
for /f "usebackq delims=" %%u in (`node "%~dp0print-db-url.js"`) do set "DBURL=%%u"
if not defined DBURL ( echo [X] No database settings found. Run 1-SETUP.bat first. & pause & exit /b 1 )

echo Available backups:
dir /b /o-d backups\*.dump 2>nul || (echo   none found in windows\backups & pause & exit /b 1)
echo.
set /p "NAME=Type the backup file name to restore (copy it from the list): "
if not exist "backups\%NAME%" ( echo [X] File not found: backups\%NAME% & pause & exit /b 1 )

echo.
echo WARNING: this REPLACES all current GrowInch data with the backup "%NAME%".
set /p "OK=Type YES to continue: "
if /i not "%OK%"=="YES" ( echo Cancelled. & pause & exit /b 0 )

call "%~dp05-STOP-SERVER.bat"
"%PGBIN%\pg_restore.exe" --clean --if-exists --no-owner --single-transaction --dbname="%DBURL%" "backups\%NAME%"
if errorlevel 1 ( echo [X] Restore failed. & pause & exit /b 1 )
echo [OK] Restored. Starting the server again...
call "%~dp03-START-SERVER.bat"
