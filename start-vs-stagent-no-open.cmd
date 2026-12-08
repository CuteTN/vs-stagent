@echo off
rem Double-click: same as start-vs-stagent.cmd (background, survives closing windows), but no new browser tab.
rem Handy for a restart while the page is already open.
call "%~dp0start-vs-stagent.cmd" --no-open
