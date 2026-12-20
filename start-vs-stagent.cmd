@echo off
rem Double-click to start (or restart) VS-Stagent. Runs ./start-vs-stagent.sh --background in Git Bash:
rem the server runs on its own (hidden), so this window closes by itself and VS-Stagent keeps running.
rem Stop it with stop-vs-stagent.cmd. Its output goes to server.log in %LOCALAPPDATA%\VS-Stagent.
rem   start-vs-stagent.cmd --no-open    no new browser tab
rem   start-vs-stagent.cmd --at-login   what "Start with Windows" runs: no window to wait for, so never a pause
rem   start-vs-stagent.cmd --app        what VS-Stagent.exe runs: the same as a double-click, but no window to wait for
setlocal
cd /d "%~dp0"

rem Git for Windows' bash (never C:\Windows\System32\bash.exe: that's WSL)
set "BASH="
for %%P in ("%ProgramFiles%\Git\bin\bash.exe" "%ProgramFiles(x86)%\Git\bin\bash.exe" "%LOCALAPPDATA%\Programs\Git\bin\bash.exe") do (
  if not defined BASH if exist "%%~P" set "BASH=%%~P"
)
if not defined BASH for /f "delims=" %%G in ('where git.exe 2^>nul') do (
  if not defined BASH if exist "%%~dpG..\bin\bash.exe" set "BASH=%%~dpG..\bin\bash.exe"
)
if not defined BASH (
  echo Git for Windows was not found. VS-Stagent needs it: https://git-scm.com/download/win
  pause
  exit /b 1
)

title VS-Stagent
"%BASH%" ./start-vs-stagent.sh --background %*
if /i "%~1"=="--at-login" exit /b %errorlevel%
if /i "%~1"=="--app" exit /b %errorlevel%
if errorlevel 1 (
  pause
  exit /b 1
)
rem a few seconds to read it, then this window closes (VS-Stagent keeps running)
timeout /t 4 >nul
