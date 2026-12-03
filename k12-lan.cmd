@echo off
rem Double-click to start Shuangling K12 and show its Wi-Fi addresses.
setlocal
call "%~dp0k12.cmd" lan %*
set "K12_LAN_EXIT=%ERRORLEVEL%"
if "%~1"=="" pause
exit /b %K12_LAN_EXIT%
