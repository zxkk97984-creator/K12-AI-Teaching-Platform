@echo off
rem Shuangling K12 Windows entry wrapper: lets cmd and PowerShell both run k12.
rem Prefer PowerShell 7 (pwsh), fall back to Windows PowerShell 5.1.
rem Keep this file ASCII-only: cmd.exe reads batch files with the OEM code page,
rem so non-ASCII comments here can be misparsed as commands.
setlocal
set "K12_SCRIPT=%~dp0k12.ps1"
where pwsh.exe >nul 2>nul
if %ERRORLEVEL% EQU 0 (
  pwsh.exe -NoProfile -ExecutionPolicy Bypass -File "%K12_SCRIPT%" %*
) else (
  powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%K12_SCRIPT%" %*
)
exit /b %ERRORLEVEL%
