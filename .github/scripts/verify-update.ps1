param(
  [Parameter(Mandatory)][string]$TargetDir,
  [Parameter(Mandatory)][string]$PublicKey,
  [Parameter(Mandatory)][string]$Version,
  [Parameter(Mandatory)][string]$BaseUrl,
  [Parameter(Mandatory)][string]$Artifact,
  [Parameter(Mandatory)][string]$ArtifactUrl,
  [Parameter(Mandatory)][string]$Signature
)
$ErrorActionPreference = 'Stop'
$name = [IO.Path]::GetFileName($Artifact)
$expected = "$BaseUrl/$([Uri]::EscapeDataString($name))"
if ($ArtifactUrl -cne $expected -or ([Uri]$ArtifactUrl).Scheme -ne 'https') { throw 'Bad updater asset URL' }
$lib = Get-ChildItem -Path $TargetDir -Filter 'libminisign_verify-*.rlib' -File -Recurse |
  Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (!$lib) { throw 'Build the Tauri desktop target before verifying signatures' }
$dir = Join-Path ([IO.Path]::GetTempPath()) ("docusage-verify-" + [Guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $dir | Out-Null
[IO.File]::WriteAllBytes("$dir/key.pub", [Convert]::FromBase64String($PublicKey))
[IO.File]::WriteAllBytes("$dir/installer.sig", [Convert]::FromBase64String($Signature))
rustc --edition 2021 "$PSScriptRoot/verify-signature.rs" --extern "minisign_verify=$($lib.FullName)" -o "$dir/verify.exe"
if ($LASTEXITCODE) { throw 'Signature verifier failed to build' }
& "$dir/verify.exe" "$dir/key.pub" "$dir/installer.sig" $Artifact $Version
if ($LASTEXITCODE) { throw 'Invalid installer signature or signed version' }
Write-Output "Verified $name for $Version"
