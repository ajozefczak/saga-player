@echo off
cd /d "%~dp0"
if not exist "Saga.exe" (
  echo Keep this launcher next to Saga.exe and its _internal folder.
  pause
  exit /b 1
)
if not exist "%APPDATA%\Saga" mkdir "%APPDATA%\Saga"
powershell.exe -NoProfile -Command "$ErrorActionPreference='Stop'; try { $p=Start-Process -FilePath '.\Saga.exe' -Wait -PassThru -RedirectStandardOutput (Join-Path $env:APPDATA 'Saga\launcher-out.log') -RedirectStandardError (Join-Path $env:APPDATA 'Saga\launcher-error.log'); Write-Host ('Saga exit code: ' + $p.ExitCode); exit $p.ExitCode } catch { Write-Host $_; exit 1 }"
echo.
echo Logs: %APPDATA%\Saga
pause
