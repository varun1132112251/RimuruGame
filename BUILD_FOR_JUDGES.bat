@echo off
setlocal
cd /d "%~dp0"
title Rimuru's Awakening - Judges Build

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install Node.js LTS first.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Installing dependencies. Internet is required for this first step...
  call npm install
  if errorlevel 1 (
    echo Dependency installation failed.
    pause
    exit /b 1
  )
)

echo.
echo [1/3] Checking TypeScript...
call npm run lint
if errorlevel 1 (
  echo TypeScript validation failed. Do not present this build yet.
  pause
  exit /b 1
)

echo.
echo [2/3] Creating production build...
call npm run build
if errorlevel 1 (
  echo Production build failed. Do not present this build yet.
  pause
  exit /b 1
)

echo.
echo [3/3] Starting the production build locally...
echo Keep this window open during the judging demo.
start "" cmd /c "timeout /t 4 >nul & start http://localhost:4173"
call npm run preview -- --host 127.0.0.1
pause
