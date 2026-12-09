@echo off
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0build.ps1" %*
set "saga_build_exit=%errorlevel%"
echo.
echo Build exit code: %saga_build_exit%
echo Build log: %~dp0build.log
pause
exit /b %saga_build_exit%
