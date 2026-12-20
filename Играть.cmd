@echo off
setlocal
pushd "%~dp0"
where node.exe >nul 2>&1
if errorlevel 1 (
  echo Node.js is required. Install it from https://nodejs.org/
  pause
  exit /b 1
)
node.exe tools\serve_game.cjs 8321 --open
if errorlevel 1 pause
popd
