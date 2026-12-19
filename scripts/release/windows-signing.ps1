[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidateSet('ImportCI', 'SignCli', 'Verify', 'CheckFile')][string]$Action,
    [string]$Path,
    [ValidateSet('x64', 'arm64')][string]$Arch = 'x64'
)
$ErrorActionPreference = 'Stop'
$thumb = ("$env:WINDOWS_SIGNING_THUMBPRINT" -replace '\s', '').ToUpperInvariant()
if ($thumb -notmatch '^[A-F0-9]{40}$') { throw 'Invalid or missing WINDOWS_SIGNING_THUMBPRINT.' }

function Assert-Signed([string]$File) {
    $sig = Get-AuthenticodeSignature -LiteralPath $File
    if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Thumbprint -ne $thumb -or !$sig.TimeStamperCertificate) {
        throw "Missing or invalid timestamped Authenticode signature, or wrong signer: $File ($($sig.Status))"
    }
    Write-Host "Verified signature: $(Split-Path -Leaf $File)"
}

if ($Action -eq 'ImportCI') {
    if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted') {
        throw 'PFX import is only for disposable GitHub-hosted runners. Use the local certificate store otherwise.'
    }
    if (!$env:WINDOWS_PFX_BASE64 -or !$env:WINDOWS_PFX_PASSWORD) { throw 'Missing Windows signing secrets.' }
    $tmp = Join-Path $env:RUNNER_TEMP ([guid]::NewGuid().ToString() + '.pfx')
    try {
        [IO.File]::WriteAllBytes($tmp, [Convert]::FromBase64String($env:WINDOWS_PFX_BASE64))
        $password = ConvertTo-SecureString $env:WINDOWS_PFX_PASSWORD -AsPlainText -Force
        $null = Import-PfxCertificate -FilePath $tmp -CertStoreLocation Cert:\CurrentUser\My -Password $password
    } finally {
        if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Force }
    }
    $cert = Get-ChildItem -Path Cert:\CurrentUser\My -CodeSigningCert | Where-Object Thumbprint -eq $thumb
    if (!$cert.HasPrivateKey -or $cert.NotBefore -gt (Get-Date) -or $cert.NotAfter -le (Get-Date)) {
        throw 'Expected a current code-signing certificate with a private key.'
    }
    return
}
if (!$Path) { throw "$Action requires -Path." }
if ($Action -eq 'CheckFile') { Assert-Signed $Path; return }
if ($Action -eq 'SignCli') {
    $sdk = Join-Path ${env:ProgramFiles(x86)} 'Windows Kits\10\bin'
    $tool = Get-ChildItem -Path "$sdk\*\x64\signtool.exe" -File |
        Sort-Object { [version]$_.Directory.Parent.Name } -Descending | Select-Object -First 1
    if (!$tool) { throw 'SignTool not found. Install the Windows SDK signing tools.' }
    & $tool.FullName sign /sha1 $thumb /fd SHA256 /tr http://timestamp.digicert.com /td SHA256 $Path
    if ($LASTEXITCODE -ne 0) { throw "SignTool failed ($LASTEXITCODE)." }
    Assert-Signed $Path
    return
}

# Verify the final installer files and the actual bytes shipped in the portable ZIP.
$entries = @(Get-ChildItem -LiteralPath $Path -File)
function Require-One([string]$Pattern) {
    $found = @($entries | Where-Object { $_.Name -like $Pattern })
    if ($found.Count -ne 1) { throw "Expected exactly one $Pattern in $Path" }
    return $found[0].FullName
}
Assert-Signed (Require-One "*_${Arch}-setup.exe")
if ($Arch -eq 'x64') {
    Assert-Signed (Require-One '*_x64*.msi')
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $archive = [IO.Compression.ZipFile]::OpenRead((Require-One '*_x64-portable.zip'))
    try {
        foreach ($pattern in @('^(cockpit[-_. ]tools)\.exe$', '^cockpit-cli-bundled\.exe$')) {
            $found = @($archive.Entries | Where-Object { $_.Name -match $pattern })
            if ($found.Count -ne 1) { throw "Expected exactly one $pattern in ZIP" }
            $file = Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString() + '.exe')
            try {
                [IO.Compression.ZipFileExtensions]::ExtractToFile($found[0], $file)
                Assert-Signed $file
            } finally {
                if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file }
            }
        }
    } finally { $archive.Dispose() }
}
