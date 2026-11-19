# Synthetic fixture only. Real age/tar/hash checks, mocked SSH/SCP endpoints.
$ErrorActionPreference='Stop'
$temp=Join-Path ([IO.Path]::GetTempPath()) ('pvp-backup-test-'+[Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $temp | Out-Null
$script:cases=0
function Assert($condition,$message){if(!$condition){throw $message}}
function Reject([scriptblock]$action,$label){$failed=$false;try{& $action | Out-Null}catch{$failed=$true};Assert $failed "Expected rejection: $label";$script:cases++;Write-Output "PASS $label"}
function New-TestKey($target){$ErrorActionPreference='Continue'; & age-keygen -o $target 2>$null; if($LASTEXITCODE -ne 0){throw 'Key generation failed'}}
try {
 $source=Join-Path $temp 'fixture';New-Item -ItemType Directory -Path $source | Out-Null
 $key=Join-Path $temp 'key'; New-TestKey $key
 $recipient=& age-keygen -y $key
 [IO.File]::WriteAllText((Join-Path $source 'database.dump'),'synthetic test data')
 [IO.File]::WriteAllText((Join-Path $source 'runtime.env'),'SYNTHETIC=1')
 $manifest=@('UTC=2026-11-20T00:00:00Z','RELEASE=synthetic')
 foreach($member in @('database.dump','runtime.env')){$manifest+=((Get-FileHash (Join-Path $source $member) -Algorithm SHA256).Hash.ToLowerInvariant()+'  '+$member)}
 [IO.File]::WriteAllText((Join-Path $source 'manifest.txt'),($manifest -join "`n")+"`n")
 $tarFile=Join-Path $temp 'archive.tar'
 & tar -cf $tarFile -C $source database.dump runtime.env manifest.txt
 if($LASTEXITCODE -ne 0){throw 'Fixture tar failed'}
 $archiveName='pvp-'+[DateTime]::UtcNow.ToString('yyyyMMddTHHmmssZ')+'-test.tar.age'
 $archive=Join-Path $temp $archiveName
 & age -r $recipient -o $archive $tarFile
 if($LASTEXITCODE -ne 0){throw 'Fixture encryption failed'}
 $hash=(Get-FileHash $archive -Algorithm SHA256).Hash.ToLowerInvariant()
 $sidecar=$archive+'.sha256'
 [IO.File]::WriteAllText($sidecar,$hash+'  '+$archiveName+"`n")
 $actual=& "$PSScriptRoot/verify-backup.ps1" -Archive $archive -Checksum $sidecar -IdentityFile $key
 Assert ($actual -ceq $hash) 'Real decrypt/manifest verification failed'
 $script:cases++;Write-Output 'PASS real age / all manifest hashes'
 [IO.File]::WriteAllText($sidecar,('0'*64)+'  '+$archiveName+"`n")
 Reject {& "$PSScriptRoot/verify-backup.ps1" -Archive $archive -Checksum $sidecar -IdentityFile $key} 'wrong ciphertext hash'
 [IO.File]::WriteAllText($sidecar,$hash+'  '+$archiveName+"`n")
 $wrongKey=Join-Path $temp 'wrong-key'; New-TestKey $wrongKey
 Reject {& "$PSScriptRoot/verify-backup.ps1" -Archive $archive -Checksum $sidecar -IdentityFile $wrongKey} 'wrong decryption key'
 # Even correctly encrypted/hash-matched ciphertext must have valid contents.
 [IO.File]::WriteAllText((Join-Path $source 'runtime.env'),'changed after manifest')
 & tar -cf $tarFile -C $source database.dump runtime.env manifest.txt
 $bad=Join-Path $temp 'bad';New-Item -ItemType Directory -Path $bad | Out-Null
 $badArchive=Join-Path $bad $archiveName
 & age -r $recipient -o $badArchive $tarFile
 $badHash=(Get-FileHash $badArchive -Algorithm SHA256).Hash.ToLowerInvariant()
 [IO.File]::WriteAllText(($badArchive+'.sha256'),$badHash+'  '+$archiveName+"`n")
 Reject {& "$PSScriptRoot/verify-backup.ps1" -Archive $badArchive -Checksum ($badArchive+'.sha256') -IdentityFile $key} 'invalid internal manifest'
 # Trusted transport mocked. No network calls or server changes in this test.
 $global:PvpBackupTestAck=0;$global:PvpBackupTestTransport='ok'
 function ssh {
  $global:LASTEXITCODE=0
  $command=$args[-1]
  if($command -like 'find *'){
   if($global:PvpBackupTestTransport -eq 'empty'){return}
   return $archiveName+'.sha256'
  }
  Assert ($command -like '*ack-backup.sh*') 'Unexpected SSH operation'
  $global:PvpBackupTestAck++
 }
 function scp {
  $global:LASTEXITCODE=0
  if($global:PvpBackupTestTransport -eq 'fail'){$global:LASTEXITCODE=1;return}
  $remote=[string]$args[-2];$name=$remote.Substring($remote.LastIndexOf('/')+1)
  Copy-Item -LiteralPath (Join-Path $temp $name) -Destination $args[-1]
 }
 $destination=Join-Path $temp 'PC 1 copies'
 $copyArgs=@{Server='fixture';Destination=$destination;RemoteDirectory='/srv/pvpworld/backups-ssd';IdentityFile=$key}
 & "$PSScriptRoot/copy-backups.ps1" @copyArgs | Out-Null
 Assert ($global:PvpBackupTestAck -eq 1 -and (Test-Path -LiteralPath (Join-Path $destination $archiveName))) 'Successful copy was not acknowledged'
 $script:cases++;Write-Output 'PASS PC 1 copy, spaces in path, acknowledgement'
 $global:PvpBackupTestTransport='empty'
 Reject {& "$PSScriptRoot/copy-backups.ps1" @copyArgs} 'zero remote backups'
 $global:PvpBackupTestTransport='fail'
 Reject {& "$PSScriptRoot/copy-backups.ps1" @copyArgs} 'SCP failure'
 $global:PvpBackupTestTransport='ok'
 [IO.File]::WriteAllText($sidecar,('0'*64)+'  '+$archiveName+"`n")
 Reject {& "$PSScriptRoot/copy-backups.ps1" @copyArgs} 'bad copied checksum'
 Assert ($global:PvpBackupTestAck -eq 1) 'Failed copy was acknowledged'
 # A rehearsal copy/export is verified but must use a different remote receipt.
 $archiveName=$archiveName.Replace('-test.tar.age','-rehearsal.tar.age')
 [IO.File]::WriteAllText((Join-Path $source 'runtime.env'),'SYNTHETIC=1')
 [IO.File]::WriteAllText((Join-Path $source 'audit.json'),'{"synthetic":true}')
 [IO.File]::WriteAllText((Join-Path $source 'migrations.txt'),'synthetic checksum')
 $members=@('database.dump','runtime.env','audit.json','migrations.txt')
 $manifest=@('UTC=2026-11-20T00:00:00Z','RELEASE=synthetic')
 foreach($member in $members){$manifest+=((Get-FileHash (Join-Path $source $member) -Algorithm SHA256).Hash.ToLowerInvariant()+'  '+$member)}
 [IO.File]::WriteAllText((Join-Path $source 'manifest.txt'),($manifest -join "`n")+"`n")
 & tar -cf $tarFile -C $source database.dump runtime.env audit.json migrations.txt manifest.txt
 $rehearsalArchive=Join-Path $temp $archiveName
 & age -r $recipient -o $rehearsalArchive $tarFile
 if($LASTEXITCODE -ne 0){throw 'Rehearsal fixture encryption failed'}
 $rehearsalHash=(Get-FileHash $rehearsalArchive -Algorithm SHA256).Hash.ToLowerInvariant()
 [IO.File]::WriteAllText(($rehearsalArchive+'.sha256'),$rehearsalHash+'  '+$archiveName+"`n")
 Reject {& "$PSScriptRoot/copy-backups.ps1" @copyArgs} 'rehearsal cannot use production receipt'
 Assert ($global:PvpBackupTestAck -eq 1) 'Rehearsal updated production acknowledgement'
 $global:PvpBackupTestLastCommand=''
 function ssh {
  $global:LASTEXITCODE=0
  $command=$args[-1]
  if($command -like 'find *'){return $archiveName+'.sha256'}
  $global:PvpBackupTestLastCommand=$command
 }
 & "$PSScriptRoot/copy-backups.ps1" @copyArgs -Rehearsal | Out-Null
 Assert ($global:PvpBackupTestLastCommand -like '* --rehearsal') 'Wrong acknowledgement mode'
 $recovery=Join-Path $temp 'private recovery'
 & "$PSScriptRoot/verify-backup.ps1" -Archive $rehearsalArchive -Checksum ($rehearsalArchive+'.sha256') -IdentityFile $key -RecoveryDirectory $recovery | Out-Null
 Assert ((Test-Path -LiteralPath (Join-Path $recovery 'database.dump')) -and (Test-Path -LiteralPath (Join-Path $recovery 'audit.json'))) 'Recovery export missing'
 Assert (!(Test-Path -LiteralPath (Join-Path $recovery 'runtime.env'))) 'Private config exported unexpectedly'
 $script:cases++;Write-Output 'PASS rehearsal copy and private recovery export'
 Reject {& "$PSScriptRoot/verify-backup.ps1" -Archive $rehearsalArchive -Checksum ($rehearsalArchive+'.sha256') -IdentityFile $key -RecoveryDirectory $recovery} 'existing recovery directory preserved'
 Assert (@(Get-ChildItem -LiteralPath $temp -Recurse -Force | Where-Object {$_.Name -match '^\.(verify|incoming)-'}).Count -eq 0) 'Plaintext/partial test folders remain'
 Write-Output "PC 1 cases passed: $script:cases"
} finally {
 $resolved=[IO.Path]::GetFullPath($temp)
 if((Split-Path -Parent $resolved) -ne ([IO.Path]::GetTempPath()).TrimEnd('\','/') -or (Split-Path -Leaf $resolved) -notmatch '^pvp-backup-test-[a-f0-9]{32}$'){throw 'Unsafe test cleanup path'}
 Remove-Item -LiteralPath $resolved -Recurse -Force
}
