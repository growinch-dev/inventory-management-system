@echo off
title GrowInch - EMPTY the database
setlocal EnableDelayedExpansion
cd /d "%~dp0..\backend"
call "%~dp0use-node.bat"
if not exist ".env.laptop" ( echo [X] Run 1-SETUP.bat first. & pause & exit /b 1 )
set "ENV_FILE=.env.laptop"

color 4F
echo ============================================================
echo   GrowInch - EMPTY THE DATABASE
echo ============================================================
echo  This DELETES ALL DATA: every company, user, product,
echo  invoice, stock, customer, vendor, report data...
echo.
echo  Kept: the licence, GrowInch super admin login(s), and the
echo  empty tables. A backup is taken first automatically.
echo ============================================================
echo.
echo What is in the database now:
node src\seeds\emptyDatabase.js --count <nul
if errorlevel 1 goto noconnect
echo.

set "ANSWER="
set /p "ANSWER=Type DELETE (capital letters) to empty the database, anything else to cancel: "
if not "!ANSWER!"=="DELETE" goto cancelled

echo.
echo Step 1 of 2: backup first ...
call "%~dp0BACKUP-DATABASE.bat" silent
if errorlevel 1 goto backupfailed

echo.
echo Step 2 of 2: emptying ...
node src\seeds\emptyDatabase.js --yes <nul
if errorlevel 1 goto failed
color 07

echo.
echo [OK] Database is empty. Users still signed in will be sent to the login page.
echo      To undo: run windows\RESTORE-DATABASE.bat and pick the backup just made.
echo.
set "SEED="
set /p "SEED=Create a new company and admin login now? Y or N: "
if /i "!SEED!"=="Y" call "%~dp02-SEED-DATABASE.bat"
pause
exit /b 0

:cancelled
color 07
echo Cancelled. Nothing was deleted.
pause
exit /b 0

:noconnect
color 07
echo [X] Cannot reach the database. Is the PostgreSQL service running?
pause
exit /b 1

:backupfailed
echo.
echo [WARNING] The backup could not be made (see the message above).
echo     Best: check that PostgreSQL is installed and running, then run this again.
echo     Without a backup the data CANNOT be brought back.
set "NOBK="
set /p "NOBK=Type NOBACKUP to empty anyway without a backup, anything else to cancel: "
if not "!NOBK!"=="NOBACKUP" goto cancelled
echo.
echo Emptying without backup ...
node src\seeds\emptyDatabase.js --yes <nul
if errorlevel 1 goto failed
color 07
echo.
echo [OK] Database is empty.
echo.
set "SEED="
set /p "SEED=Create a new company and admin login now? Y or N: "
if /i "!SEED!"=="Y" call "%~dp02-SEED-DATABASE.bat"
pause
exit /b 0

:failed
color 07
echo [X] Emptying failed. Your backup is in the backups folder.
pause
exit /b 1
