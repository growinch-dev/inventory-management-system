@echo off
title GrowInch - Create / reset super admin
setlocal
cd /d "%~dp0..\backend"
call "%~dp0use-node.bat"
if not exist ".env.laptop" ( echo [X] Run 1-SETUP.bat first. & pause & exit /b 1 )

echo Creates the GrowInch super admin (platform owner) on this laptop,
echo or resets its password if it already exists.
echo The super admin can see and manage all companies (Platform ^> Organizations).
echo.
set "SUPERADMIN_EMAIL="
set /p "SUPERADMIN_EMAIL=Super admin email [owner@growinch.com]: "
if not defined SUPERADMIN_EMAIL set "SUPERADMIN_EMAIL=owner@growinch.com"

:askpw
set "SUPERADMIN_PASSWORD="
set /p "SUPERADMIN_PASSWORD=New password (at least 8 characters): "
if not defined SUPERADMIN_PASSWORD goto askpw
powershell -NoProfile -Command "if ($env:SUPERADMIN_PASSWORD.Length -lt 8) { exit 1 }" || ( echo Too short. & goto askpw )

set "ENV_FILE=.env.laptop"
node src\seeds\seedSuperAdmin.js
if errorlevel 1 ( echo [X] Failed. Is the PostgreSQL service running? & pause & exit /b 1 )
echo.
echo [OK] Log in to GrowInch Inventory with this email and password.
pause
