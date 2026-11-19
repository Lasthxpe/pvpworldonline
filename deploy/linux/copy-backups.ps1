param([Parameter(Mandatory=$true)][ValidatePattern('^[A-Za-z0-9_.@-]+$')][string]$Server,
 [Parameter(Mandatory=$true)][string]$Destination)
$ErrorActionPreference='Stop'
New-Item -ItemType Directory -Force -Path $Destination | Out-Null
# Contains only encrypted artifacts. Does not copy private runtime.env in plaintext.
& scp -p "${Server}:/mnt/pvp-backups/pvpworld/pvp-*.tar.age*" $Destination
if($LASTEXITCODE -ne 0){throw 'Off-machine backup copy failed'}
Get-ChildItem -LiteralPath $Destination -Filter '*.sha256' | ForEach-Object {
 $line=Get-Content -LiteralPath $_.FullName
 if($line -notmatch '^([0-9a-f]{64})  (pvp-[A-Za-z0-9.-]+\.tar\.age)$'){throw 'Invalid checksum file'}
 $wanted=$Matches[1];$file=Join-Path $Destination $Matches[2]
 if((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant() -ne $wanted){throw 'Encrypted backup checksum mismatch'}
}
Write-Output 'Encrypted backups copied and hashes verified. Keep an independent/offline copy too.'
