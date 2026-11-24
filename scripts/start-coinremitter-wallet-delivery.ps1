param([Parameter(Mandatory=$true)][string]$NodeExecutable,
 [Parameter(Mandatory=$true)][string]$PostgresModule,
 [Parameter(Mandatory=$true)][string]$ExpectedWalletHash,
 [switch]$AuthorizeOneTcnInvoice)
$ErrorActionPreference='Stop'
if(-not $AuthorizeOneTcnInvoice){throw 'Explicit authorization for ONE new USD 1.00 TCN test invoice required'}
if($ExpectedWalletHash -notmatch '^[a-f0-9]{64}$'){throw 'Expected TCN wallet fingerprint required'}
foreach($file in @($NodeExecutable,$PostgresModule)){
 if(-not [IO.Path]::IsPathRooted($file) -or -not (Test-Path -LiteralPath $file -PathType Leaf)){throw 'Verified absolute Node/PostgreSQL tools required'}
}
$names=@('COINREMITTER_TCN_API_KEY','COINREMITTER_TCN_API_PASSWORD','COINREMITTER_TCN_WALLET_ID',
 'COINREMITTER_TCN_NETWORK','COINREMITTER_TCN_ENABLED','COINREMITTER_TCN_SETTLEMENT','COINREMITTER_TCN_TEST_FULFILLMENT',
 'COINREMITTER_TCN_DISCOVERY_INVOICE','COINREMITTER_TCN_NOTIFY_URL','COINREMITTER_TCN_WEBHOOK_TEST',
 'COINREMITTER_TCN_SCENARIO','COINREMITTER_TCN_INVOICE_CENTS','NODE_OPTIONS')
$previous=@{};foreach($name in $names){$previous[$name]=[Environment]::GetEnvironmentVariable($name,'Process')}
try{
 if($env:NODE_TLS_REJECT_UNAUTHORIZED -eq '0'){throw 'TLS verification must remain enabled'}
 $Host.UI.RawUI.WindowTitle='PRIVATE - TCN synthetic delivery - NO LIVE CREDITS'
 Write-Host 'Ready for ONE NEW USD 1.00 TCN test invoice (30-minute expiry).' -ForegroundColor Cyan
 Write-Host 'Use TCN test funds only. Synthetic account only; no production or live credits. Do not pay an old invoice.' -ForegroundColor Yellow
 $confirmation=Read-Host 'When ready to pay the new test invoice, type CREATE (anything else cancels)'
 if($confirmation -cne 'CREATE'){throw 'Cancelled before credential loading or provider calls'}
 $env:NODE_OPTIONS=$null;$env:COINREMITTER_TCN_DISCOVERY_INVOICE=''
 . (Join-Path $PSScriptRoot 'coinremitter-private-credentials.ps1')
 Set-TcnWalletProcessCredentials
 $result=& $NodeExecutable (Join-Path $PSScriptRoot 'coinremitter-wallet-probe.mjs')
 if($LASTEXITCODE -ne 0){throw 'Read-only wallet lookup failed; no invoice created'}
 $wallet=$result | ConvertFrom-Json
 if($wallet.coin -ne 'TCN' -or $wallet.network -cne 'TestNet'){throw 'Only TCN TestNet is allowed'}
 $hash=[Security.Cryptography.SHA256]::Create()
 try{$actual=[BitConverter]::ToString($hash.ComputeHash([Text.Encoding]::UTF8.GetBytes('"'+$wallet.walletId+'"'))).Replace('-','').ToLowerInvariant()}
 finally{$hash.Dispose()}
 if($actual -cne $ExpectedWalletHash){throw 'Wallet fingerprint mismatch; no invoice created'}
 $env:COINREMITTER_TCN_WALLET_ID=$wallet.walletId;$env:COINREMITTER_TCN_NETWORK=$wallet.network
 $env:COINREMITTER_TCN_ENABLED='1';$env:COINREMITTER_TCN_SETTLEMENT='1'
 # The explicitly invoked isolated entry point owns synthetic grant selection.
 $env:COINREMITTER_TCN_TEST_FULFILLMENT='0';$env:COINREMITTER_TCN_NOTIFY_URL=''
 $env:COINREMITTER_TCN_WEBHOOK_TEST='0';$env:COINREMITTER_TCN_SCENARIO='exact';$env:COINREMITTER_TCN_INVOICE_CENTS='100'
 Write-Host 'ONE new USD 1.00 TCN invoice; 30-minute expiry. Synthetic account only. No live credits or withdrawals.' -ForegroundColor Yellow
 Push-Location (Split-Path -Parent $PSScriptRoot)
 try{
  & $NodeExecutable scripts/coinremitter-lab.mjs $PostgresModule --wallet-profile-fulfillment --authorize-one-tcn-invoice
  if($LASTEXITCODE -ne 0){throw 'Delivery lab stopped; no automatic retry. Check invoice creation before any relaunch.'}
 }finally{Pop-Location}
}finally{
 foreach($name in $names){[Environment]::SetEnvironmentVariable($name,$previous[$name],'Process')}
 Write-Host 'Private process credential environment cleared/restored. Encrypted Windows store retained.'
}
