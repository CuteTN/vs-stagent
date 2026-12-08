@echo off
rem Double-click to stop VS-Stagent. Same as ./stop-vs-stagent.sh in Git Bash (it runs it). Claude sessions keep running.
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

"%BASH%" ./stop-vs-stagent.sh
rem a few seconds to read what happened, then the window closes by itself
timeout /t 4 >nul
