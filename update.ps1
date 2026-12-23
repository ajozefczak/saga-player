# Run outside the installation directory, after the verified package is staged.
$ErrorActionPreference = 'Stop'
$root = $env:SAGA_ROOT
$stage = $env:SAGA_STAGE
$next = Join-Path $stage 'Saga'
$backup = Join-Path $stage 'previous'
$log = Join-Path $env:APPDATA 'Saga\update.log'
$old = @()
$new = @()
function Start-Saga {
    $env:PYINSTALLER_RESET_ENVIRONMENT = '1'
    Start-Process -FilePath (Join-Path $root 'Saga.exe') -WorkingDirectory $root -PassThru
}
function Move-BundlePart($from, $to, $name) {
    $a = Join-Path $from $name
    $b = Join-Path $to $name
    for ($i=0; $i -lt 25; $i++) {
        try {
            if ($name -eq '_internal') { [IO.Directory]::Move($a,$b) }
            else { [IO.File]::Move($a,$b) }
            return
        } catch {
            if ($i -eq 24) { throw }
            Start-Sleep -Milliseconds 400
        }
    }
}
try {
    $parent = Get-Process -Id ([int]$env:SAGA_PARENT) -ErrorAction SilentlyContinue
    if ($parent -and !$parent.WaitForExit(90000)) { throw 'Close Saga and retry.' }
    [IO.Directory]::CreateDirectory($backup) | Out-Null
    $parts = @('Saga.exe','_internal','Run-Saga.cmd','revision.txt')
    foreach ($name in $parts) {
        if (Test-Path -LiteralPath (Join-Path $root $name)) {
            Move-BundlePart $root $backup $name
            $old += $name
        }
    }
    foreach ($name in $parts) {
        Move-BundlePart $next $root $name
        $new += $name
    }
    $process = Start-Saga
    if ($process.WaitForExit(7000) -and $process.ExitCode -ne 0) { throw 'New Saga failed to start.' }
} catch {
    $message = $_.Exception.Message
    try {
        foreach ($name in $new) { Move-BundlePart $root $next $name }
        foreach ($name in $old) { Move-BundlePart $backup $root $name }
        if ($old.Count) { Start-Saga | Out-Null }
    } finally {
        Add-Content -LiteralPath $log -Value "$(Get-Date) Update failed: $message. Recovery folder: $stage"
        Add-Type -AssemblyName System.Windows.Forms
        [System.Windows.Forms.MessageBox]::Show("Update failed. See $log", 'Saga') | Out-Null
    }
    exit 1
}
Add-Content -LiteralPath $log -Value "$(Get-Date) Installed $(Get-Content -LiteralPath (Join-Path $root 'revision.txt'))"
Remove-Item -LiteralPath $stage -Recurse -Force
