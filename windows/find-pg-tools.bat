@echo off
REM Sets PGBIN (folder with psql / pg_dump / pg_restore / createdb) and
REM GI_PGSERVICE (the PostgreSQL Windows service name) for the other scripts.
set "PGBIN="
set "GI_PGSERVICE="
for /f "delims=" %%p in ('where pg_dump 2^>nul') do if not defined PGBIN set "PGBIN=%%~dpp"
if not defined PGBIN for /d %%d in ("C:\Program Files\PostgreSQL\*") do (
  if exist "%%d\bin\pg_dump.exe" set "PGBIN=%%d\bin\"
)
for /f "tokens=2" %%s in ('sc query state^= all ^| findstr /i /r "SERVICE_NAME:.*postgresql"') do if not defined GI_PGSERVICE set "GI_PGSERVICE=%%s"
if not defined PGBIN (
  echo [X] PostgreSQL is not installed on this computer.
  echo     Install "PostgreSQL" for Windows from https://www.postgresql.org/download/windows/
  echo     ^(keep the default port 5432 and note the password you choose^), then run this again.
  exit /b 1
)
if "%PGBIN:~-1%"=="\" set "PGBIN=%PGBIN:~0,-1%"
exit /b 0
