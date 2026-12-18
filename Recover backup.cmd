@echo off
setlocal
cd /d "%~dp0"
echo Recover a copy of the newest complete backup into a new Transferred folder.
echo The original data will be preserved. Close Waystone before continuing.
choice /C RTC /M "Regular library, Transferred backups, or Cancel"
if errorlevel 3 exit /b
if not errorlevel 1 exit /b
set "SOURCE=%LOCALAPPDATA%\Waystone\backups"
if errorlevel 2 set "SOURCE=%CD%\Transferred-backups"
"node.exe" transfer.ts "%SOURCE%" "%CD%\Transferred" recover
pause
