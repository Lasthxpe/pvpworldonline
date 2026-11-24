param([Parameter(Mandatory=$true)][string]$NodeExecutable,
 [string]$AgeExecutable='C:\Tools\age\age.exe',
 [string]$RecoveryIdentity=(Join-Path $env:USERPROFILE 'PvP-Keys\backup.agekey'))
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'coinremitter-private-credentials.ps1')
$directory=Join-Path $env:LOCALAPPDATA 'PvPWorldOnline/CoinremitterLiveQualification'
$file=Join-Path $directory 'LTC.dpapi.json'
$recovery='C:\PrivateMigration\payment-credentials'
New-Item -ItemType Directory -Path $recovery -Force | Out-Null
Assert-TcnPrivatePath $recovery
$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
# Change only the DACL. SetOwner on a newly constructed descriptor requested
# WRITE_OWNER unnecessarily on the inherited Modify-only folder.
& icacls $recovery /inheritance:r /grant:r "*$($sid):(OI)(CI)F" '*S-1-5-18:(OI)(CI)F' | Out-Null
if($LASTEXITCODE -ne 0){throw 'Cannot protect encrypted recovery directory'}
$acl=Get-Acl -LiteralPath $recovery
if(-not $acl.AreAccessRulesProtected){throw 'Recovery directory inheritance remains enabled'}
foreach($rule in $acl.Access){
 $identity=$rule.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value
 if($rule.AccessControlType -eq 'Allow' -and $identity -notin @($sid,'S-1-5-18')){throw 'Recovery directory has unexpected access'}
}
Assert-TcnPrivatePath $directory;Assert-TcnPrivatePath $file
$names=@('COINREMITTER_LIVE_PROBE_KEY','COINREMITTER_LIVE_PROBE_PASSWORD','COINREMITTER_OBSERVE_WALLET','COINREMITTER_MINIMUM_DEPOSIT','NODE_OPTIONS')
$previous=@{};foreach($name in $names){$previous[$name]=[Environment]::GetEnvironmentVariable($name,'Process')}
$key=$null;$password=$null
try{
 if(-not [IO.Path]::IsPathRooted($NodeExecutable) -or -not (Test-Path -LiteralPath $NodeExecutable -PathType Leaf)){throw 'Absolute verified Node executable required'}
 $Host.UI.RawUI.WindowTitle='PRIVATE - LTC provisioning CLOSED'
 $env:NODE_OPTIONS=$null
 $saved=Get-Content -LiteralPath $file -Raw | ConvertFrom-Json
 if($saved.version -ne 1 -or $saved.scope -ne 'coinremitter-live-qualification' -or $saved.coin -cne 'LTC' -or $saved.network -cne 'Mainnet'){throw 'LTC credential scope mismatch'}
 $key=ConvertTo-SecureString $saved.key;$password=ConvertTo-SecureString $saved.password
 foreach($item in @(@('COINREMITTER_LIVE_PROBE_KEY',$key),@('COINREMITTER_LIVE_PROBE_PASSWORD',$password))){
  $pointer=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($item[1])
  try{[Environment]::SetEnvironmentVariable($item[0],[Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer),'Process')}
  finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)}
 }
 $env:COINREMITTER_OBSERVE_WALLET=$saved.walletId
 $env:COINREMITTER_MINIMUM_DEPOSIT=$saved.minimumDeposit
 Write-Host 'Secure LTC provisioning only. Checkout and settlement remain OFF; control starts STOPPED.' -ForegroundColor Cyan
 Write-Host 'Credentials travel through SSH stdin. No invoice, transfer, provider request or game restart.'
 & $NodeExecutable (Join-Path $PSScriptRoot 'coinremitter-provision.mjs') $AgeExecutable $RecoveryIdentity $recovery
 if($LASTEXITCODE -ne 0){throw 'Private provisioning failed; no automatic retry'}
}finally{
 if($key){$key.Dispose()};if($password){$password.Dispose()}
 foreach($name in $names){[Environment]::SetEnvironmentVariable($name,$previous[$name],'Process')}
 Write-Host 'Private process credentials cleared/restored.'
}
