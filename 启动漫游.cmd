@echo off
setlocal
pushd "%~dp0"
where.exe node.exe >nul 2>nul
if errorlevel 1 (
  echo This viewer requires Node.js 20 or later. Please install Node.js first.
  pause
  popd
  exit /b 1
)
node.exe tools\local-preview.mjs --open
if errorlevel 1 pause
popd
endlocal
