@echo off
REM Sets MONGODUMP and MONGORESTORE to the MongoDB Database Tools programs.
set "MONGODUMP="
set "MONGORESTORE="
for /f "delims=" %%p in ('where mongodump 2^>nul') do if not defined MONGODUMP set "MONGODUMP=%%p"
for /f "delims=" %%p in ('where mongorestore 2^>nul') do if not defined MONGORESTORE set "MONGORESTORE=%%p"
if not defined MONGODUMP for /d %%d in ("C:\Program Files\MongoDB\Tools\*") do (
  if exist "%%d\bin\mongodump.exe" set "MONGODUMP=%%d\bin\mongodump.exe"
  if exist "%%d\bin\mongorestore.exe" set "MONGORESTORE=%%d\bin\mongorestore.exe"
)
if not defined MONGODUMP (
  echo [X] MongoDB Database Tools are not installed ^(needed for backup/restore/copy^).
  echo     Install them from https://www.mongodb.com/try/download/database-tools  ^(Windows .msi^)
  exit /b 1
)
exit /b 0
