@echo off
setlocal
title Star Glass
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 if exist "%ProgramFiles%\nodejs\node.exe" set "PATH=%ProgramFiles%\nodejs;%PATH%"
where node >nul 2>nul
if errorlevel 1 goto getnode
goto ready

:getnode
echo Star Glass needs Node.js, a free program from nodejs.org.
where winget >nul 2>nul
if errorlevel 1 goto manual
choice /c YN /m "Install it now"
if errorlevel 2 goto manual
winget install --id OpenJS.NodeJS.LTS --exact --source winget
if exist "%ProgramFiles%\nodejs\node.exe" set "PATH=%ProgramFiles%\nodejs;%PATH%"
where node >nul 2>nul
if errorlevel 1 goto manual
goto ready

:manual
echo Install the LTS version from https://nodejs.org, then start Star Glass again.
pause
exit /b 1

:ready
rem The copy is made after a good install, so an update with other libraries installs them again.
set "SG_LOCK=node_modules\.star-glass-lock.json"
if not exist "%SG_LOCK%" goto libraries
fc /b package-lock.json "%SG_LOCK%" >nul 2>nul
if not errorlevel 1 goto run

:libraries
echo Downloading two libraries...
call npm ci --omit=dev --no-fund --no-audit --ignore-scripts
if errorlevel 1 (
  echo The download did not finish. Check your internet connection, then start Star Glass again.
  if exist node_modules rmdir /s /q node_modules
  pause
  exit /b 1
)
copy /y package-lock.json "%SG_LOCK%" >nul

:run
node src\server.js --open %*
if errorlevel 1 pause
