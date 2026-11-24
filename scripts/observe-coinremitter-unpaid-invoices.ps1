param([Parameter(Mandatory=$true)][string]$NodeExecutable)
$ErrorActionPreference='Stop'
if(-not [IO.Path]::IsPathRooted($NodeExecutable) -or -not (Test-Path -LiteralPath $NodeExecutable -PathType Leaf)){throw 'Verified Node 24 executable required'}
. (Join-Path $PSScriptRoot 'coinremitter-private-credentials.ps1')
$directory=Join-Path $env:LOCALAPPDATA 'PvPWorldOnline/CoinremitterLiveQualification'
Assert-TcnPrivatePath $directory
$observationDirectory=Join-Path $directory 'InvoiceObservation'
Protect-TcnCredentialDirectory $observationDirectory
$names=@('COINREMITTER_LIVE_PROBE_KEY','COINREMITTER_LIVE_PROBE_PASSWORD','COINREMITTER_OBSERVE_WALLET',
 'COINREMITTER_OBSERVE_WALLET_HASH','NODE_OPTIONS')
$previous=@{};foreach($name in $names){$previous[$name]=[Environment]::GetEnvironmentVariable($name,'Process')}
$results=@();$failed=$false
try{
 if($env:NODE_TLS_REJECT_UNAUTHORIZED -eq '0'){throw 'TLS verification must remain enabled'}
 $env:NODE_OPTIONS=$null
 $Host.UI.RawUI.WindowTitle='PRIVATE - Unpaid invoice schema checks - DO NOT PAY'
 Write-Host 'One unpaid USD 10.00 invoice per BTC/DOGE/LTC/BNB wallet. No transfers, credits or withdrawals.' -ForegroundColor Cyan
 Write-Host 'Do NOT pay these invoices. Payment links are not displayed. No automatic Create retries.' -ForegroundColor Yellow
 foreach($coin in @('BTC','DOGE','LTC','BNB')){
  $key=$null;$password=$null
  try{
   $file=Join-Path $directory ($coin+'.dpapi.json');Assert-TcnPrivatePath $file
   $saved=Get-Content -LiteralPath $file -Raw | ConvertFrom-Json
   if($saved.version -ne 1 -or $saved.scope -ne 'coinremitter-live-qualification' -or $saved.coin -cne $coin){throw 'Unexpected credential scope'}
   $key=ConvertTo-SecureString $saved.key;$password=ConvertTo-SecureString $saved.password
   foreach($item in @(@('COINREMITTER_LIVE_PROBE_KEY',$key),@('COINREMITTER_LIVE_PROBE_PASSWORD',$password))){
    $pointer=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($item[1])
    try{[Environment]::SetEnvironmentVariable($item[0],[Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer),'Process')}
    finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)}
   }
   $env:COINREMITTER_OBSERVE_WALLET=$saved.walletId;$env:COINREMITTER_OBSERVE_WALLET_HASH=$saved.walletHash
   $output=& $NodeExecutable (Join-Path $PSScriptRoot 'coinremitter-unpaid-console.mjs') $coin
   if($LASTEXITCODE -ne 0){throw ($coin+' stopped. Inspect the saved intent/dashboard before recovery; no automatic retry.')}
   $result=$output | ConvertFrom-Json;$results+=$result;Write-Host ($result | ConvertTo-Json -Compress)
  }catch{
   $failed=$true;$results+=@{coin=$coin;observationFailed=$true;creditsEnabled=$false;payableLinkShown=$false}
   Write-Host $_.Exception.Message -ForegroundColor Yellow
  }finally{
   if($key){$key.Dispose()};if($password){$password.Dispose()}
   $env:COINREMITTER_LIVE_PROBE_KEY=$null;$env:COINREMITTER_LIVE_PROBE_PASSWORD=$null
  }
  @{version=1;scope='unpaid_mainnet_schema';checkedAt=[DateTime]::UtcNow.ToString('o');results=$results;
    creditsEnabled=$false;productionChanged=$false} | ConvertTo-Json -Depth 6 |
   Set-Content -LiteralPath (Join-Path $directory 'last-unpaid-observation.json') -Encoding utf8
 }
 if($failed){Write-Host 'Some checks need investigation; do not relaunch/Create manually.' -ForegroundColor Yellow}
 else{Write-Host 'Observations complete. Do not pay these invoices. Game checkout remains disabled.' -ForegroundColor Green}
}finally{
 foreach($name in $names){[Environment]::SetEnvironmentVariable($name,$previous[$name],'Process')}
 Write-Host 'Process credentials cleared/restored. Encrypted wallet store retained.'
}
