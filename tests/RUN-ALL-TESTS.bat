@echo off
setlocal
title GrowInch Inventory - automatic tests
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install it from https://nodejs.org and run this again.
  pause
  exit /b 2
)

if not exist "node_modules\playwright-core" (
  echo Installing test packages ^(first time only^)...
  call npm install --no-audit --no-fund
  if errorlevel 1 ( echo npm install failed. & pause & exit /b 2 )
)
if not exist "..\backend\node_modules" (
  echo Installing backend packages ^(first time only^)...
  pushd ..\backend
  call npm install --no-audit --no-fund
  popd
)

if not exist "test.env" if "%TEST_PG_PASSWORD%"=="" if "%TEST_DATABASE_URL%"=="" (
  echo.
  echo The tests make their own databases growinch_test_* on your PostgreSQL ^(localhost:5432, user postgres^).
  echo To skip this question next time, copy test.env.example to test.env and fill it in.
  set /p TEST_PG_PASSWORD=PostgreSQL password for user postgres:
)

echo.
node run-tests.js %*
set RESULT=%ERRORLEVEL%

if exist "output\report.html" start "" "output\report.html"
echo.
if "%RESULT%"=="0" (echo ALL TESTS PASSED) else (echo SOME TESTS FAILED - see the report)
pause
exit /b %RESULT%
