# Host-side preparation only. This script NEVER starts an installer or the app.
[CmdletBinding()]
param(
    [string]$PackageDirectory = $PSScriptRoot,
    [ValidateSet('All','Exe','Msi','Portable','Arm64')][string]$Kind = 'All',
    [string]$OutputDirectory = $PSScriptRoot,
    [string]$WebViewInstaller,
    [switch]$VerifyOnly
)
$ErrorActionPreference = 'Stop'
$manifest = Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'release.json') | ConvertFrom-Json
$packages = (Resolve-Path -LiteralPath $PackageDirectory).Path
$sumsFile = Join-Path $packages 'SHA256SUMS.txt'
$sums = @(Get-Content -LiteralPath $sumsFile)
$kinds = if ($Kind -eq 'All') { @('Exe','Msi','Portable','Arm64') } else { @($Kind) }
function Check-Hash([string]$Path, [string]$Hash) {
    if ((Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash -ne $Hash) { throw "SHA256 mismatch: $Path" }
}
foreach ($k in $kinds) {
    $asset = $manifest.assets.$k
    $name = $asset.name
    $lines = @($sums | Where-Object { $_ -match ('^[0-9a-f]{64}\s+\*?' + [regex]::Escape($name) + '$') })
    if ($lines.Count -ne 1 -or $lines[0].Substring(0,64) -ne $asset.sha256) { throw "Missing, duplicate or changed checksum for $name" }
    Check-Hash (Join-Path $packages $name) $asset.sha256
    Write-Host "[SHA256 OK] $name"
}
if ($WebViewInstaller) {
    $WebViewInstaller = (Resolve-Path -LiteralPath $WebViewInstaller).Path
    $sig = Get-AuthenticodeSignature -LiteralPath $WebViewInstaller
    if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch '(^|,\s*)O=Microsoft Corporation(,|$)') {
        throw 'WebView2 installer requires a valid Microsoft Corporation signature.'
    }
    $runtimeHash = (Get-FileHash -LiteralPath $WebViewInstaller -Algorithm SHA256).Hash
}
if ($VerifyOnly) { return }
$out = (Resolve-Path -LiteralPath $OutputDirectory).Path
$run = Join-Path $out ('AAM-' + $manifest.version + '-' + [guid]::NewGuid().ToString('N').Substring(0,8))
$null = New-Item -ItemType Directory -Path $run
foreach ($k in $kinds) {
    $asset = $manifest.assets.$k
    $inputFolder = Join-Path $run ('Input-' + $k)
    $null = New-Item -ItemType Directory -Path $inputFolder
    foreach ($file in 'Guest.ps1','release.json') { Copy-Item -LiteralPath (Join-Path $PSScriptRoot $file) -Destination $inputFolder }
    Copy-Item -LiteralPath (Join-Path $packages $asset.name) -Destination $inputFolder
    Check-Hash (Join-Path $inputFolder $asset.name) $asset.sha256
    if ($WebViewInstaller) {
        Copy-Item -LiteralPath $WebViewInstaller -Destination (Join-Path $inputFolder 'WebView2.exe')
        Set-Content -LiteralPath (Join-Path $inputFolder 'WebView2.sha256') -Value $runtimeHash -Encoding Ascii
    }
    $shared = [System.Security.SecurityElement]::Escape($inputFolder)
    $xml = @"
<Configuration>
  <Networking>Disable</Networking>
  <vGPU>Disable</vGPU>
  <AudioInput>Disable</AudioInput>
  <VideoInput>Disable</VideoInput>
  <PrinterRedirection>Disable</PrinterRedirection>
  <ClipboardRedirection>Disable</ClipboardRedirection>
  <MappedFolders>
    <MappedFolder>
      <HostFolder>$shared</HostFolder>
      <SandboxFolder>C:\AAMInput</SandboxFolder>
      <ReadOnly>true</ReadOnly>
    </MappedFolder>
  </MappedFolders>
  <LogonCommand>
    <Command>powershell.exe -NoLogo -NoProfile -NoExit -ExecutionPolicy RemoteSigned -File C:\AAMInput\Guest.ps1 -Kind $k</Command>
  </LogonCommand>
</Configuration>
"@
    $wsb = Join-Path $run ($k + '.wsb')
    [IO.File]::WriteAllText($wsb, $xml, [Text.UTF8Encoding]::new($false))
    Write-Host "[PREPARED, NOT RUN] $wsb"
}
if (-not (Get-Command WindowsSandbox.exe -ErrorAction SilentlyContinue)) {
    Write-Warning 'Windows Sandbox launcher not found. Prepare on the actual Sandbox host; do not launch Guest.ps1 directly.'
}
