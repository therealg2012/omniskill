@echo off
setlocal
title OmniSkill Agent

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed.
  echo Install Node.js 20 or newer from https://nodejs.org and run this file again.
  pause
  exit /b 1
)

if not exist node_modules (
  echo Installing dependencies...
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo npm install failed.
    pause
    exit /b 1
  )
)

rem Start OmniRoute if it is not already running on port 20128.
powershell -NoProfile -Command "try { (Invoke-WebRequest -UseBasicParsing http://localhost:20128/v1/models -TimeoutSec 3) | Out-Null } catch { exit 1 }" >nul 2>nul
if errorlevel 1 (
  echo OmniRoute is not running. Starting it...
  start "OmniRoute" cmd /c "npx -y omniroute || pause"
  timeout /t 8 /nobreak >nul
)

start "" http://localhost:3000
node server/index.js
pause
