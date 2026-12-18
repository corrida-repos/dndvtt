@echo off
setlocal
cd /d "%~dp0"
title Waystone - Dungeon Master
set "WAYSTONE_HOME=1"
set "PORT=3377"
set "DATA_DIR=%LOCALAPPDATA%\Waystone\data"
set "BACKUP_DIR=%LOCALAPPDATA%\Waystone\backups"
if /I "%~1"=="transferred" (
  if not exist "%CD%\Transferred\table.db" (
    echo Put the Transferred folder beside this launcher first.
    pause
    exit /b 1
  )
  "node.exe" transfer.ts "%CD%\Transferred" "." check
  if errorlevel 1 (
    echo Copy the complete transfer again into a fresh folder before playing.
    pause
    exit /b 1
  )
  set "DATA_DIR=%CD%\Transferred"
  set "BACKUP_DIR=%CD%\Transferred-backups"
)
set "CLOUDFLARED=%CD%\cloudflared.exe"
set "PUBLIC_URL="
set "DM_PASSWORD="
echo Your campaigns are saved in "%DATA_DIR%".
if not exist "node.exe" goto missing
if not exist "dist\index.html" goto missing
"node.exe" server.ts
if errorlevel 1 (
  echo If Waystone is already running, press Enter in its original window.
  pause
)
exit /b
:missing
echo Extract the complete Windows ZIP before running Start Waystone.
pause
