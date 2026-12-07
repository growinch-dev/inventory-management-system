@echo off
REM Use the Node.js bundled in the server package (..\node\node.exe) when present,
REM otherwise the Node.js installed on this computer.
if exist "%~dp0..\node\node.exe" set "PATH=%~dp0..\node;%PATH%"
exit /b 0
