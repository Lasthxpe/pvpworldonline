param([Parameter(Mandatory=$true)][string]$NodeExecutable,[switch]$DeliveryRehearsal,[string]$PostgresModule)
$ErrorActionPreference='Stop'
if(-not [IO.Path]::IsPathRooted($NodeExecutable) -or -not (Test-Path -LiteralPath $NodeExecutable -PathType Leaf)){throw 'Verified Node 24 required'}
. (Join-Path $PSScriptRoot 'coinremitter-private-credentials.ps1')
$directory=Join-Path $env:LOCALAPPDATA 'PvPWorldOnline/CoinremitterLiveQualification'
Assert-TcnPrivatePath $directory
$file=Join-Path $directory 'LTC.dpapi.json';Assert-TcnPrivatePath $file
Protect-TcnCredentialDirectory (Join-Path $directory 'PaidPilot')
$names=@('COINREMITTER_LIVE_PROBE_KEY','COINREMITTER_LIVE_PROBE_PASSWORD','COINREMITTER_OBSERVE_WALLET','COINREMITTER_OBSERVE_WALLET_HASH','NODE_OPTIONS')
$previous=@{};foreach($name in $names){$previous[$name]=[Environment]::GetEnvironmentVariable($name,'Process')}
$key=$null;$password=$null
try{
 if($env:NODE_TLS_REJECT_UNAUTHORIZED -eq '0'){throw 'TLS verification must remain enabled'}
 $Host.UI.RawUI.WindowTitle=if($DeliveryRehearsal){'PRIVATE - Existing LTC invoice isolated delivery'}else{'PRIVATE - ONE LTC minimum payment test'}
 $env:NODE_OPTIONS=$null
 $saved=Get-Content -LiteralPath $file -Raw | ConvertFrom-Json
 if($saved.version -ne 1 -or $saved.scope -ne 'coinremitter-live-qualification' -or $saved.coin -cne 'LTC' -or $saved.network -cne 'Mainnet'){throw 'LTC credential scope mismatch'}
 $key=ConvertTo-SecureString $saved.key;$password=ConvertTo-SecureString $saved.password
 foreach($item in @(@('COINREMITTER_LIVE_PROBE_KEY',$key),@('COINREMITTER_LIVE_PROBE_PASSWORD',$password))){
  $pointer=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($item[1])
  try{[Environment]::SetEnvironmentVariable($item[0],[Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer),'Process')}
  finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)}
 }
 $env:COINREMITTER_OBSERVE_WALLET=$saved.walletId;$env:COINREMITTER_OBSERVE_WALLET_HASH=$saved.walletHash
 Write-Host 'Loaded encrypted LTC credentials. No need to enter or share them.' -ForegroundColor Cyan
 if($DeliveryRehearsal){
  if(-not [IO.Path]::IsPathRooted($PostgresModule) -or -not (Test-Path -LiteralPath $PostgresModule -PathType Leaf)){throw 'Absolute isolated PG17 tool module required'}
  Write-Host 'Existing paid invoice only. Read-only provider checks; fresh synthetic PostgreSQL account. No new invoice or real credits.' -ForegroundColor Cyan
  & $NodeExecutable (Join-Path $PSScriptRoot 'coinremitter-ltc-delivery.mjs') $PostgresModule
 }else{
  Write-Host 'This is REAL LTC. The exact minimum is shown BEFORE the CREATE prompt. No automatic transfer.' -ForegroundColor Yellow
  & $NodeExecutable (Join-Path $PSScriptRoot 'coinremitter-ltc-pilot-console.mjs')
 }
 if($LASTEXITCODE -ne 0){Write-Host 'Stopped safely. Do not relaunch to create another invoice; inspect the saved pilot first.' -ForegroundColor Yellow}
}finally{
 if($key){$key.Dispose()};if($password){$password.Dispose()}
 foreach($name in $names){[Environment]::SetEnvironmentVariable($name,$previous[$name],'Process')}
 Write-Host 'Process credentials cleared/restored. Encrypted store retained.'
}
