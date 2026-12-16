@echo off
setlocal
cd /d "%~dp0"
title Rimuru's Awakening - Local Game

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed.
  echo Install the Node.js LTS version, then reopen this file.
  pause
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo npm was not found. Reinstall Node.js with npm included.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Installing the game's dependencies. Internet is required for this first step...
  call npm install
  if errorlevel 1 (
    echo Dependency installation failed. Check your internet connection and try again.
    pause
    exit /b 1
  )
)

echo Starting Rimuru's Awakening...
echo Keep this window open while playing.
start "" cmd /c "timeout /t 4 >nul & start http://localhost:3000"
call npm run dev -- --host 127.0.0.1
pause
