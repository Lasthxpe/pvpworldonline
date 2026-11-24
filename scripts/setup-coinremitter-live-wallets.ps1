param([Parameter(Mandatory=$true)][string]$NodeExecutable,
 [ValidateSet('BTC','DOGE','LTC','BNB')][string[]]$Coins=@('BTC','DOGE','LTC','BNB'))
$ErrorActionPreference='Stop'
if(-not [IO.Path]::IsPathRooted($NodeExecutable) -or -not (Test-Path -LiteralPath $NodeExecutable -PathType Leaf)){throw 'Verified Node 24 executable required'}
. (Join-Path $PSScriptRoot 'coinremitter-private-credentials.ps1')
$directory=Join-Path $env:LOCALAPPDATA 'PvPWorldOnline/CoinremitterLiveQualification'
Protect-TcnCredentialDirectory $directory
$names=@('COINREMITTER_LIVE_PROBE_KEY','COINREMITTER_LIVE_PROBE_PASSWORD','NODE_OPTIONS')
$previous=@{};foreach($name in $names){$previous[$name]=[Environment]::GetEnvironmentVariable($name,'Process')}
$summary=@()
try{
 if($env:NODE_TLS_REJECT_UNAUTHORIZED -eq '0'){throw 'TLS certificate verification must remain enabled'}
 $env:NODE_OPTIONS=$null
 $Host.UI.RawUI.WindowTitle='PRIVATE - Live wallet READ-ONLY qualification'
 Write-Host 'BTC / DOGE / LTC / BNB: read-only wallet checks. No invoices, withdrawals or credits.' -ForegroundColor Cyan
 Write-Host 'Credentials are encrypted for this Windows account, separate from TCN. Keep API withdrawals OFF.'
 Write-Host 'Use a fresh password for the BTC wallet if its earlier password was exposed.' -ForegroundColor Yellow
 foreach($coin in $Coins){
  $file=Join-Path $directory ($coin+'.dpapi.json');$temporary=$null;$key=$null;$password=$null
  try{
   $saved=$null
   if(Test-Path -LiteralPath $file){
    Assert-TcnPrivatePath $file;$saved=Get-Content -LiteralPath $file -Raw | ConvertFrom-Json
    if($saved.version -ne 1 -or $saved.scope -ne 'coinremitter-live-qualification' -or $saved.coin -cne $coin){throw 'Unexpected saved wallet credential scope'}
    $key=ConvertTo-SecureString $saved.key;$password=ConvertTo-SecureString $saved.password
    Write-Host ('Using encrypted '+$coin+' credentials.')
   }else{
    Write-Host ('Open Coinremitter -> Wallets -> your '+$coin+' wallet -> API credentials. Do not paste credentials into chat.') -ForegroundColor Cyan
    $key=Read-Host ($coin+' wallet API key (hidden)') -AsSecureString
    $password=Read-Host ($coin+' wallet API password (hidden)') -AsSecureString
   }
   foreach($item in @(@('COINREMITTER_LIVE_PROBE_KEY',$key),@('COINREMITTER_LIVE_PROBE_PASSWORD',$password))){
    $pointer=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($item[1])
    try{[Environment]::SetEnvironmentVariable($item[0],[Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer),'Process')}
    finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)}
   }
   $result=& $NodeExecutable (Join-Path $PSScriptRoot 'coinremitter-live-wallet-probe.mjs') $coin
   if($LASTEXITCODE -ne 0){throw ('Read-only '+$coin+' verification failed. No automatic retry; earlier verified wallets retained.')}
   $wallet=$result | ConvertFrom-Json
   if($saved -and $saved.walletHash -cne $wallet.walletHash){throw 'Saved wallet identity changed; credentials not overwritten'}
   $temporary=Join-Path $directory ('save-'+[guid]::NewGuid().ToString('N')+'.tmp')
   @{version=1;scope='coinremitter-live-qualification';coin=$coin;walletId=$wallet.walletId;walletHash=$wallet.walletHash;
     network=$wallet.network;chainId=$wallet.chainId;minimumDeposit=$wallet.minimumDeposit;
     key=(ConvertFrom-SecureString $key);password=(ConvertFrom-SecureString $password)} |
    ConvertTo-Json -Compress | Set-Content -LiteralPath $temporary -Encoding utf8
   Move-Item -LiteralPath $temporary -Destination $file -Force
   $safe=$wallet | Select-Object * -ExcludeProperty walletId
   $summary+=$safe;Write-Host ($safe | ConvertTo-Json -Compress)
  }catch{
   $summary+=@{coin=$coin;readOnly=$true;qualified=$false;checkoutEnabled=$false;settlementEnabled=$false}
   Write-Host ($coin+' refused; no credentials saved/overwritten for this attempt. No automatic retry.') -ForegroundColor Yellow
   Write-Host $_.Exception.Message -ForegroundColor Yellow
  }finally{
   if($key){$key.Dispose()};if($password){$password.Dispose()}
   $env:COINREMITTER_LIVE_PROBE_KEY=$null;$env:COINREMITTER_LIVE_PROBE_PASSWORD=$null
   if($temporary -and (Test-Path -LiteralPath $temporary)){Remove-Item -LiteralPath $temporary}
  }
  @{version=1;readOnly=$true;checkedAt=[DateTime]::UtcNow.ToString('o');wallets=$summary} |
   ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $directory 'last-qualification.json') -Encoding utf8
 }
 Write-Host 'Read-only checks finished; inspect any refused wallet. Production remains disabled. Payout settings/fees require separate verification.' -ForegroundColor Cyan
}catch{Write-Host $_.Exception.Message -ForegroundColor Yellow}
finally{foreach($name in $names){[Environment]::SetEnvironmentVariable($name,$previous[$name],'Process')};Write-Host 'Process credentials cleared/restored; encrypted wallet store retained.'}
