@echo off
title GrowInch - Prepare the database
setlocal
cd /d "%~dp0..\backend"
call "%~dp0use-node.bat"
if not exist ".env.laptop" ( echo [X] Run 1-SETUP.bat first. & pause & exit /b 1 )

echo ============================================================
echo   GrowInch - prepare the database (first time)
echo ============================================================
echo  Creates all tables, the company, its admin login, default
echo  categories and a Main Warehouse. Safe to run again: existing
echo  data is kept.
echo.
set "ENV_FILE=.env.laptop"
node src\seeds\seedInitialSetup.js --interactive
if errorlevel 1 ( echo. & echo [X] Failed. Is the PostgreSQL service running? & pause & exit /b 1 )

echo.
echo [OK] Database ready.
echo     Next: double-click 3-START-SERVER.bat
pause
