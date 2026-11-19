param([Parameter(Mandatory=$true)][ValidatePattern('^[A-Za-z0-9_][A-Za-z0-9_.@-]*$')][string]$Server,
 [Parameter(Mandatory=$true)][string]$Destination,
 [Parameter(Mandatory=$true)][ValidatePattern('^/[A-Za-z0-9_/-]+$')][string]$RemoteDirectory,
 [Parameter(Mandatory=$true)][string]$IdentityFile,
 [ValidatePattern('^/[A-Za-z0-9_/-]+$')][string]$RemoteRoot='/srv/pvpworld',
 [switch]$Rehearsal)
$ErrorActionPreference='Stop'
New-Item -ItemType Directory -Force -Path $Destination | Out-Null
$Destination=(Resolve-Path -LiteralPath $Destination).Path
$IdentityFile=(Resolve-Path -LiteralPath $IdentityFile).Path
if($RemoteDirectory.Contains('//') -or $RemoteRoot.Contains('//')){throw 'Invalid remote path'}
# Completion markers only; no partial files or plaintext are transferred.
$names=@(& ssh -o BatchMode=yes $Server "find '$RemoteDirectory' -maxdepth 1 -type f -name 'pvp-*.tar.age.sha256' -printf '%f\n'")
if($LASTEXITCODE -ne 0){throw 'Cannot list remote completed backups'}
foreach($name in $names){if($name -cnotmatch '^pvp-[0-9]{8}T[0-9]{6}Z-[a-z-]+\.tar\.age\.sha256$'){throw 'Invalid remote backup name'}}
if($names.Count -eq 0){throw 'No completed backup found; nothing verified'}
# Every run keeps the newest recovery point. Existing PC 1 copies are never pruned.
$sidecar=@($names | Sort-Object -Descending)[0]
$archive=$sidecar.Substring(0,$sidecar.Length-7)
if($Rehearsal -and $archive -cnotmatch '-rehearsal\.tar\.age$'){throw 'Rehearsal copy requires a rehearsal archive'}
if(!$Rehearsal -and $archive -cmatch '-rehearsal\.tar\.age$'){throw 'Use -Rehearsal; rehearsal cannot count as production backup'}
$incoming=Join-Path $Destination ('.incoming-'+[Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $incoming | Out-Null
try {
 foreach($name in @($archive,$sidecar)){
  & scp -p -o BatchMode=yes "${Server}:$RemoteDirectory/$name" $incoming
  if($LASTEXITCODE -ne 0){throw 'Off-machine backup copy failed'}
 }
 $hash=& "$PSScriptRoot/verify-backup.ps1" -Archive (Join-Path $incoming $archive) -Checksum (Join-Path $incoming $sidecar) -IdentityFile $IdentityFile
 foreach($name in @($archive,$sidecar)){Move-Item -LiteralPath (Join-Path $incoming $name) -Destination (Join-Path $Destination $name) -Force}
 # Only the public ciphertext digest and filename leave PC 1. The key never does.
 $mode='';if($Rehearsal){$mode=' --rehearsal'}
 & ssh -o BatchMode=yes $Server "PVP_ROOT='$RemoteRoot' bash '$RemoteRoot/control/ack-backup.sh' '$archive' '$hash'$mode"
 if($LASTEXITCODE -ne 0){throw 'Local copy verified, but server acknowledgement failed; retry'}
} finally {
 $resolved=[IO.Path]::GetFullPath($incoming)
 if((Split-Path -Parent $resolved) -ne $Destination -or (Split-Path -Leaf $resolved) -notmatch '^\.incoming-[a-f0-9]{32}$'){throw 'Unsafe copy cleanup path'}
 Remove-Item -LiteralPath $resolved -Recurse -Force
}
Write-Output 'Latest encrypted backup saved on PC 1; decryption and every manifest hash verified. Previous copies retained.'
