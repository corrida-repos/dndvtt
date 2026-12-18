@echo off
setlocal
cd /d "%~dp0"
"node.exe" transfer.ts "%LOCALAPPDATA%\Waystone\data" "%CD%\Transferred" export
pause
