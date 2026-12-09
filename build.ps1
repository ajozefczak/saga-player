# Build via Build-Saga.cmd to keep the console open on failure.
param([switch]$Diagnostic)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$oldDiagnostic = $env:SAGA_DIAGNOSTIC_BUILD
$transcriptStarted = $false
try {
    Start-Transcript -Path (Join-Path $PSScriptRoot 'build.log') -Force | Out-Null
    $transcriptStarted = $true
    $env:SAGA_DIAGNOSTIC_BUILD = if ($Diagnostic) { '1' } else { '0' }
    python -m pip install -r requirements-dev.txt
    if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed - build aborted.' }
    python -m unittest discover -s tests -p 'test_*.py'
    if ($LASTEXITCODE -ne 0) { throw 'Tests failed - build aborted.' }
    python -m PyInstaller saga.spec --clean --noconfirm --distpath release --workpath build\pyinstaller
    if ($LASTEXITCODE -ne 0) { throw 'PyInstaller failed.' }
    Copy-Item Run-Saga.cmd release\Saga\Run-Saga.cmd -Force
    $version = (Select-String -Path saga\paths.py -Pattern 'VERSION = "(.+)"').Matches[0].Groups[1].Value
    $zip = "release\Saga-$version-windows.zip"
    if (Test-Path $zip) { Remove-Item $zip }
    Compress-Archive -Path release\Saga -DestinationPath $zip
    Write-Host "Done: release\Saga\Saga.exe and $zip"
} catch {
    Write-Host "BUILD FAILED: $_" -ForegroundColor Red
    Write-Host 'Details: build.log in this folder.'
    exit 1
} finally {
    $env:SAGA_DIAGNOSTIC_BUILD = $oldDiagnostic
    if ($transcriptStarted) { Stop-Transcript | Out-Null }
}
