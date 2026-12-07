@echo off
REM Runs the GrowInch server and restarts it automatically if it ever stops.
REM Started by 3-START-SERVER.bat / auto-start. Stop it with 5-STOP-SERVER.bat.
setlocal
cd /d "%~dp0..\backend"
set "WIN=%~dp0"
call "%~dp0use-node.bat"
if not exist "%WIN%logs" mkdir "%WIN%logs"
if exist "%WIN%stop.flag" del "%WIN%stop.flag"
set "ENV_FILE=.env.laptop"

:run
echo [%date% %time%] Starting GrowInch server >> "%WIN%logs\server.log"
node src\index.js >> "%WIN%logs\server.log" 2>&1
if exist "%WIN%stop.flag" goto :eof
echo [%date% %time%] Server stopped - restarting in 5 seconds >> "%WIN%logs\server.log"
REM (timeout.exe does not wait without a console window; ping does)
ping -n 6 127.0.0.1 >nul
goto run
