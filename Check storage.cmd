@echo off
setlocal
cd /d "%~dp0"
set "ROOMS=%LOCALAPPDATA%\Waystone\data"
"node.exe" transfer.ts "%ROOMS%" "%LOCALAPPDATA%\Waystone" inspect
if errorlevel 1 goto done
choice /M "Move unreferenced files into a separate archive"
if errorlevel 2 goto done
if not errorlevel 1 goto done
"node.exe" transfer.ts "%ROOMS%" "%LOCALAPPDATA%\Waystone" archive
:done
pause
