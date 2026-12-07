@echo off
title GrowInch - Copy data from another GrowInch database
setlocal
cd /d "%~dp0"
call "%~dp0find-mongo-tools.bat" || (pause & exit /b 1)

echo This copies all GrowInch data (companies, users, products, invoices...) from
echo another GrowInch MongoDB database into the MongoDB on this laptop.
echo.
set "OLDDB="
set /p "OLDDB=Paste the old database connection string (mongodb://... or mongodb+srv://...): "
if not defined OLDDB ( echo Cancelled. & pause & exit /b 0 )

echo.
echo WARNING: any GrowInch data already on this laptop will be REPLACED.
set /p "OK=Type YES to continue: "
if /i not "%OK%"=="YES" ( echo Cancelled. & pause & exit /b 0 )

if not exist backups mkdir backups
echo.
echo [1/2] Downloading from the old database...
"%MONGODUMP%" --uri="%OLDDB%" --archive="backups\from-old-database.archive.gz" --gzip
if errorlevel 1 ( echo [X] Download failed. Check internet and the connection string. & pause & exit /b 1 )

echo [2/2] Loading into this laptop's MongoDB...
call "%~dp05-STOP-SERVER.bat" >nul
"%MONGORESTORE%" --uri="mongodb://127.0.0.1:27017" --archive="backups\from-old-database.archive.gz" --gzip --drop --nsInclude="growinch-inventory.*"
if errorlevel 1 ( echo [X] Loading failed. Is the MongoDB service running? & pause & exit /b 1 )

echo.
echo [OK] Data copied. Users log in with their existing email and password.
echo      Start the server again with 3-START-SERVER.bat
pause
