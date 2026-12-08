@echo off
title GrowInch - Copy data from the old MongoDB database
setlocal
cd /d "%~dp0..\backend"
call "%~dp0use-node.bat"
if not exist ".env.laptop" ( echo [X] Run 1-SETUP.bat first. & pause & exit /b 1 )
set "ENV_FILE=.env.laptop"

echo This copies all GrowInch data (companies, users, products, invoices...) from an
echo OLD GrowInch MongoDB database (MongoDB Atlas or MongoDB on this laptop) into the
echo PostgreSQL database of this installation. Nothing is changed in the old database.
echo Records already copied are skipped, so it is safe to run again.
echo.
echo Old database on this laptop:  mongodb://127.0.0.1:27017/growinch-inventory
echo.
set "OLDDB="
set /p "OLDDB=Paste the old database connection string (mongodb://... or mongodb+srv://...): "
if not defined OLDDB ( echo Cancelled. & pause & exit /b 0 )

if not exist "node_modules\mongodb\package.json" (
  echo [..] Getting the MongoDB reader ^(needs internet once^)...
  call npm install mongodb@6 --no-save --no-audit --no-fund
  if errorlevel 1 ( echo [X] Could not install the MongoDB reader & pause & exit /b 1 )
)

echo.
node src\seeds\copyFromMongo.js "%OLDDB%"
if errorlevel 1 ( echo. & echo [X] Copy finished with errors - see the messages above. & pause & exit /b 1 )
echo.
echo [OK] Data copied. Users log in with their existing email and password.
pause
