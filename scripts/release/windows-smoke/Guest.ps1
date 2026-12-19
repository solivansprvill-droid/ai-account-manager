# Entry point for the generated Windows Sandbox profile only.
[CmdletBinding()]
param([Parameter(Mandatory)][ValidateSet('Exe','Msi','Portable','Arm64')][string]$Kind)
$ErrorActionPreference = 'Stop'
if ($PSScriptRoot -ne 'C:\AAMInput' -or [Environment]::UserName -ne 'WDAGUtilityAccount') {
    throw 'Sandbox only. Open a generated .wsb file; do not run Guest.ps1 on a host.'
}
$links = @([Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() | Where-Object {
    $_.NetworkInterfaceType -ne 'Loopback' -and $_.OperationalStatus -eq 'Up'
})
if ($links.Count -gt 0) { throw 'BLOCKED: a network interface is up.' }
$arch = if ($Kind -eq 'Arm64') { 'ARM64' } else { 'AMD64' }
if ($env:PROCESSOR_ARCHITECTURE -ne $arch) { throw "BLOCKED: this test requires native $arch Windows." }
$root = 'C:\AAMTest'
if (Test-Path -LiteralPath $root) { throw 'Use a fresh sandbox per test.' }
$null = New-Item -ItemType Directory -Path $root
$manifest = Get-Content -Raw -LiteralPath C:\AAMInput\release.json | ConvertFrom-Json
$asset = $manifest.assets.$Kind
$package = Join-Path $root $asset.name
$install = Join-Path $root 'Installed'
$msi = Join-Path $env:SystemRoot 'System32\msiexec.exe'
function Run-Checked([string]$File, [string]$Params) {
    $job = Start-Process -FilePath $File -ArgumentList $Params -WorkingDirectory $root -WindowStyle Hidden -PassThru
    if (-not $job.WaitForExit(180000)) { throw 'Timed out. Close this sandbox; do not reuse it.' }
    if ($job.ExitCode -ne 0) { throw "$File returned exit code $($job.ExitCode)." }
}
function Has-WebView {
    foreach ($prefix in 'HKLM:\SOFTWARE\WOW6432Node','HKCU:\Software','HKLM:\SOFTWARE') {
        $key = Join-Path $prefix 'Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
        $version = (Get-ItemProperty -LiteralPath $key -Name pv -ErrorAction SilentlyContinue).pv
        if ($version -and ([version]$version -gt [version]'0.0.0.0')) { return $true }
    }
    return $false
}
function Has-Registration {
    foreach ($prefix in 'HKCU:\SOFTWARE','HKLM:\SOFTWARE','HKLM:\SOFTWARE\WOW6432Node','HKCU:\SOFTWARE\WOW6432Node') {
        $key = Join-Path $prefix 'Microsoft\Windows\CurrentVersion\Uninstall\*'
        if (Get-ItemProperty -Path $key -ErrorAction SilentlyContinue | Where-Object {
            $_.DisplayName -eq $manifest.product -and $_.DisplayVersion -match ('^' + [regex]::Escape($manifest.version) + '(?:\.0)?$')
        }) { return $true }
    }
    return $false
}
function Check-File([string]$Path, [string]$Expected) {
    if ((Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash -ne $Expected) { throw "Hash mismatch: $Path" }
}
function Check-Window([string]$Path) {
    $app = Start-Process -FilePath $Path -WorkingDirectory $install -PassThru
    try {
        $clock = [Diagnostics.Stopwatch]::StartNew()
        do {
            Start-Sleep -Seconds 1
            $app.Refresh()
            if ($app.HasExited) { throw "Process exited early: $($app.ExitCode)" }
            if ($app.MainWindowHandle -ne [IntPtr]::Zero -and $app.Responding) { break }
        } while ($clock.Elapsed.TotalSeconds -lt 60)
        if ($app.MainWindowHandle -eq [IntPtr]::Zero -or -not $app.Responding) { throw 'No responsive main window in 60 seconds.' }
        Start-Sleep -Seconds 5
        $app.Refresh()
        if ($app.HasExited -or $app.MainWindowHandle -eq [IntPtr]::Zero -or -not $app.Responding) { throw 'Window did not remain responsive.' }
        Write-Host '[OK] Responsive window for 5 seconds. Test the UI now; do NOT sign in.'
        $answer = Read-Host "Dashboard renders and Settings > About opens with version $($manifest.version)? Enter y to confirm"
        if ($answer -ne 'y' -or $app.HasExited) { throw 'UI not confirmed.' }
    } finally {
        if (-not $app.HasExited) {
            $null = $app.CloseMainWindow()
            if (-not $app.WaitForExit(5000)) {
                Write-Host '[NOTE] Closing the window did not exit. Ending only the test process before uninstall.'
                $app.Kill()
                if (-not $app.WaitForExit(5000)) { throw 'Test process did not stop.' }
            }
        }
    }
}
try {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot $asset.name) -Destination $package
    Check-File $package $asset.sha256
    Write-Host "[OK] $Kind release hash"
    if (-not (Has-WebView)) {
        if (-not (Test-Path -LiteralPath C:\AAMInput\WebView2.exe)) {
            throw 'BLOCKED: WebView2 is missing. Prepare with -WebViewInstaller (offline Evergreen Standalone).'
        }
        Copy-Item -LiteralPath C:\AAMInput\WebView2.exe -Destination $root
        Check-File C:\AAMTest\WebView2.exe (Get-Content -LiteralPath C:\AAMInput\WebView2.sha256)
        Run-Checked C:\AAMTest\WebView2.exe '/silent /install'
        if (-not (Has-WebView)) { throw 'BLOCKED: WebView2 unavailable after installation.' }
    }
    if (Has-Registration) { throw 'Unexpected prior install.' }
    switch ($Kind) {
        'Portable' {
            Expand-Archive -LiteralPath $package -DestinationPath $root
            $install = Join-Path $root ([IO.Path]::GetFileNameWithoutExtension($package))
        }
        'Msi' { Run-Checked $msi "/i $package /qn /norestart INSTALLDIR=$install /L*v C:\AAMTest\install.log" }
        default { Run-Checked $package "/S /D=$install" }
    }
    $appPath = Join-Path $install 'cockpit-tools.exe'
    if (-not (Test-Path -LiteralPath $appPath -PathType Leaf)) { throw "Expected app not found: $appPath" }
    if ($Kind -ne 'Portable' -and -not (Has-Registration)) { throw 'Missing uninstall registration.' }
    Write-Host '[OK] Installed or unpacked; main executable present.'
    $count = 0
    foreach ($item in $manifest.resources.PSObject.Properties) {
        Check-File (Join-Path $install $item.Name) $item.Value
        $count++
    }
    if ($count -lt 1) { throw 'Missing resource manifest.' }
    Write-Host "[OK] $count resource hashes match the build inputs."
    Check-Window $appPath
    if ($Kind -eq 'Msi') {
        Run-Checked $msi "/x $package /qn /norestart /L*v C:\AAMTest\uninstall.log"
    } elseif ($Kind -ne 'Portable') {
        Run-Checked (Join-Path $install 'uninstall.exe') '/S'
    }
    if ($Kind -ne 'Portable') {
        for ($i = 0; $i -lt 30; $i++) {
            if (-not (Test-Path -LiteralPath $appPath) -and -not (Has-Registration)) { break }
            Start-Sleep -Seconds 1
        }
        if ((Test-Path -LiteralPath $appPath) -or (Has-Registration)) { throw 'Executable or uninstall registration remains.' }
        Write-Host '[OK] Uninstalled; main executable and registration removed.'
    } elseif (Has-Registration) { throw 'Portable run created an uninstall registration.' }
    Write-Host "[PASS] $Kind offline smoke test. Login and online functions NOT tested." -ForegroundColor Green
} catch {
    Write-Host "[NOT PASSED] $Kind : $($_.Exception.Message)" -ForegroundColor Red
    Write-Host "Line $($_.InvocationInfo.ScriptLineNumber). Record this screen before closing the Sandbox."
    throw
}
