<#
.SYNOPSIS
NexStock Windows Desktop Authenticode signing and verification helper.

.DESCRIPTION
Enforces fail-closed Authenticode preparation using SHA-256 and RFC 3161 HTTPS timestamping.
Never generates fake or self-signed production certificates.
Supply -CertificateThumbprint (or $env:NEXSTOCK_SIGN_THUMBPRINT) backed by a certificate
already imported into Windows Certificate Store (CurrentUser\My or LocalMachine\My, or HSM/token).
#>
[CmdletBinding()]
param(
  [string]$CertificateThumbprint = $env:NEXSTOCK_SIGN_THUMBPRINT,
  [ValidateSet('CurrentUser', 'LocalMachine')]
  [string]$StoreLocation = 'CurrentUser',
  [string]$TimestampUrl = 'https://timestamp.digicert.com',
  [switch]$VerifyOnly
)

$ErrorActionPreference = 'Stop'

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path
$exePath = Join-Path $repoRoot 'apps\desktop\src-tauri\target\release\nexstock-desktop.exe'
$installerPath = Join-Path $repoRoot 'apps\desktop\src-tauri\target\release\bundle\nsis\NexStock_0.1.0_x64-setup.exe'

$signToolCandidates = Get-ChildItem -Path "${env:ProgramFiles(x86)}\Windows Kits\10\bin\*\x64\signtool.exe" -ErrorAction SilentlyContinue |
  Sort-Object FullName -Descending
$signTool = $signToolCandidates | Select-Object -First 1 -ExpandProperty FullName
if (-not $signTool) {
  throw 'Windows SDK signtool.exe (x64) was not found.'
}

$targets = @($exePath, $installerPath) | Where-Object { Test-Path $_ }
if ($targets.Count -eq 0) {
  throw 'No release artifacts found. Build @nexstock/desktop first.'
}

if (-not $VerifyOnly) {
  if ([string]::IsNullOrWhiteSpace($CertificateThumbprint)) {
    Write-Error 'BLOCKED: Commercial code signing requires a valid certificate thumbprint ($env:NEXSTOCK_SIGN_THUMBPRINT or -CertificateThumbprint).'
    exit 2
  }

  $cleanThumbprint = ($CertificateThumbprint -replace '[^0-9A-Fa-f]', '').ToUpperInvariant()
  if ($cleanThumbprint.Length -ne 40) {
    throw "Invalid SHA-1 certificate thumbprint length ($($cleanThumbprint.Length)); expected 40 hex chars."
  }

  $storePath = "Cert:\$StoreLocation\My\$cleanThumbprint"
  $cert = Get-Item -Path $storePath -ErrorAction SilentlyContinue
  if (-not $cert) {
    throw "Code-signing certificate '$cleanThumbprint' was not found in '$storePath'."
  }
  if (-not $cert.HasPrivateKey) {
    throw "Certificate '$cleanThumbprint' in '$storePath' does not have an accessible private key / HSM reference."
  }

  foreach ($artifact in $targets) {
    Write-Host "Signing $artifact with SHA-256 + RFC 3161 HTTPS TSA ($TimestampUrl)..."
    $args = @(
      'sign',
      '/fd', 'sha256',
      '/sha1', $cleanThumbprint,
      '/tr', $TimestampUrl,
      '/td', 'sha256'
    )
    if ($StoreLocation -eq 'LocalMachine') {
      $args += '/sm'
    }
    $args += $artifact
    & $signTool @args
    if ($LASTEXITCODE -ne 0) {
      throw "signtool sign failed for $artifact with exit code $LASTEXITCODE"
    }
  }
}

$allSigned = $true
foreach ($artifact in $targets) {
  $hash = (Get-FileHash -Algorithm SHA256 $artifact).Hash
  $auth = Get-AuthenticodeSignature -FilePath $artifact
  Write-Host ("ARTIFACT: {0} | SHA256={1} | Status={2}" -f $artifact, $hash, $auth.Status)
  & $signTool verify /pa /v $artifact | Out-Host
  if ($LASTEXITCODE -ne 0 -or $auth.Status -ne 'Valid') {
    $allSigned = $false
  }
}

if (-not $allSigned) {
  Write-Warning 'Signature verification did not pass (unsigned or untrusted binary).'
  exit 1
}

Write-Host 'Authenticode signing and verification succeeded for all release artifacts.'
exit 0
