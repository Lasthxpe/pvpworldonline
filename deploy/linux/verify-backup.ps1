param(
 [Parameter(Mandatory=$true)][string]$Archive,
 [Parameter(Mandatory=$true)][string]$Checksum,
 [Parameter(Mandatory=$true)][string]$IdentityFile,
 [string]$RecoveryDirectory)
$ErrorActionPreference='Stop'
$Archive=(Resolve-Path -LiteralPath $Archive).Path
$IdentityFile=(Resolve-Path -LiteralPath $IdentityFile).Path
$name=[IO.Path]::GetFileName($Archive)
$lines=@(Get-Content -LiteralPath $Checksum)
if($lines.Count -ne 1 -or $lines[0] -cnotmatch '^([0-9a-f]{64})  (pvp-[0-9]{8}T[0-9]{6}Z-[a-z-]+\.tar\.age)$'){throw 'Invalid checksum file'}
$wanted=$Matches[1]
if($Matches[2] -cne $name -or (Get-FileHash -LiteralPath $Archive -Algorithm SHA256).Hash.ToLowerInvariant() -cne $wanted){throw 'Encrypted backup checksum mismatch'}
$parent=Split-Path -Parent $Archive
$stage=Join-Path $parent ('.verify-'+[Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $stage | Out-Null
try {
 # Decrypted config stays private on PC 1, then is removed on every normal exit.
 if($env:OS -eq 'Windows_NT'){
  $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
  & icacls $stage /inheritance:r /grant:r "*$($sid):(OI)(CI)F" '*S-1-5-18:(OI)(CI)F' | Out-Null
  if($LASTEXITCODE -ne 0){throw 'Cannot protect decryption directory'}
 } else {
  & chmod 700 $stage
  if($LASTEXITCODE -ne 0){throw 'Cannot protect decryption directory'}
 }
 $tarFile=Join-Path $stage 'archive.tar'
 & age --decrypt --identity $IdentityFile --output $tarFile $Archive
 if($LASTEXITCODE -ne 0){throw 'Backup decryption failed'}
 $entries=@(& tar -tf $tarFile)
 if($LASTEXITCODE -ne 0){throw 'Backup archive listing failed'}
 $allowed=@('database.dump','runtime.env','manifest.txt','tunnel-token','us-building-v2-plan.json','audit.json','migrations.txt')
 if($entries.Count -lt 3 -or @($entries | Select-Object -Unique).Count -ne $entries.Count){throw 'Invalid archive members'}
 foreach($entry in $entries){if($allowed -cnotcontains $entry){throw 'Unexpected archive member'}}
 foreach($required in @('database.dump','runtime.env','manifest.txt')){if($entries -cnotcontains $required){throw 'Missing required archive member'}}
 # Reject symlinks/hardlinks/directories before extraction (plain files only).
 $details=@(& tar -tvf $tarFile)
 if($LASTEXITCODE -ne 0 -or @($details | Where-Object {$_ -notmatch '^-'}).Count -gt 0){throw 'Unsafe archive member type'}
 & tar -xf $tarFile -C $stage
 if($LASTEXITCODE -ne 0){throw 'Backup extraction failed'}
 $seen=@{}
 foreach($line in (Get-Content -LiteralPath (Join-Path $stage 'manifest.txt'))){
  if($line -cmatch '^(UTC|RELEASE)='){continue}
  if($line -cnotmatch '^([0-9a-f]{64})  (database\.dump|runtime\.env|tunnel-token|us-building-v2-plan\.json|audit\.json|migrations\.txt)$'){throw 'Invalid internal manifest'}
  $hash=$Matches[1];$member=$Matches[2]
  if($seen.ContainsKey($member) -or $entries -cnotcontains $member){throw 'Duplicate or absent manifest member'}
  if((Get-FileHash -LiteralPath (Join-Path $stage $member) -Algorithm SHA256).Hash.ToLowerInvariant() -cne $hash){throw 'Internal backup checksum mismatch'}
  $seen[$member]=$true
 }
 foreach($entry in $entries){if($entry -ne 'manifest.txt' -and !$seen.ContainsKey($entry)){throw 'Unverified backup member'}}
 if((Get-Item -LiteralPath (Join-Path $stage 'database.dump')).Length -eq 0){throw 'Empty database dump'}
 if($RecoveryDirectory){
  # Explicit recovery export after ALL verification. Never export provider config.
  if($name -cnotmatch '-rehearsal\.tar\.age$' -or $entries -cnotcontains 'audit.json' -or $entries -cnotcontains 'migrations.txt'){throw 'Recovery export requires an audited rehearsal archive'}
  $recovery=[IO.Path]::GetFullPath($RecoveryDirectory)
  if(Test-Path -LiteralPath $recovery){throw 'RecoveryDirectory must be a new directory'}
  New-Item -ItemType Directory -Path $recovery | Out-Null
  if($env:OS -eq 'Windows_NT'){
   & icacls $recovery /inheritance:r /grant:r "*$($sid):(OI)(CI)F" '*S-1-5-18:(OI)(CI)F' | Out-Null
  } else {& chmod 700 $recovery}
  if($LASTEXITCODE -ne 0){throw 'Cannot protect recovery export directory'}
  foreach($member in @('database.dump','audit.json','migrations.txt')){Copy-Item -LiteralPath (Join-Path $stage $member) -Destination (Join-Path $recovery $member)}
 }
 Write-Output $wanted
} finally {
 $resolved=[IO.Path]::GetFullPath($stage)
 if((Split-Path -Parent $resolved) -ne $parent -or (Split-Path -Leaf $resolved) -notmatch '^\.verify-[a-f0-9]{32}$'){throw 'Unsafe verification cleanup path'}
 Remove-Item -LiteralPath $resolved -Recurse -Force
}
