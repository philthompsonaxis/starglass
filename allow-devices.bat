@echo off
setlocal
rem Lets phones and tablets on your home network reach Star Glass. Run it once.
rem To undo it: allow-devices.bat remove
rem It opens only port 4271, only on private networks, only for devices on the same network.
rem For another port: allow-devices.bat 5001. If KNEEBOARD_PORT is set, the port after it is used.
set "SG_MODE=add"
set "SG_PORT=4271"
if defined KNEEBOARD_PORT set /a "SG_PORT=KNEEBOARD_PORT+1"
if /i "%~1"=="remove" (set "SG_MODE=remove") else if not "%~1"=="" set "SG_PORT=%~1"
net session >nul 2>nul
if errorlevel 1 (
  set "SG_SELF=%~f0"
  powershell -NoProfile -Command "$a = if ($env:SG_MODE -eq 'remove') { 'remove' } else { [int]$env:SG_PORT }; Start-Process -Verb RunAs -FilePath $env:SG_SELF -ArgumentList $a"
  exit /b
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\allow-devices.ps1" -Mode %SG_MODE% -Port %SG_PORT%
pause
