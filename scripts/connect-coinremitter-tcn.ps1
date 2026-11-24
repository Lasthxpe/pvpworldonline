param([Parameter(Mandatory=$true)][string]$PostgresModule,
 [Parameter(Mandatory=$true)][string]$NodeExecutable,
 [Parameter(Mandatory=$true)][string]$ProgressFile,[string]$ExpectedWalletHash='',
 [ValidateSet('exact','underpayment','overpayment')][string]$Scenario='exact',
 [ValidateSet(100,200)][int]$InvoiceCents=100,[switch]$WebhookTest,
 [string]$CloudflaredExecutable='', [switch]$StableWebhook,
 [string]$ExpectedTunnelId='')
$ErrorActionPreference='Stop'
$Host.UI.RawUI.WindowTitle=if($WebhookTest){'PRIVATE - TCN WEBHOOK TEST - no credits'}else{'PRIVATE - Coinremitter TCN - observation only'}
$root=Split-Path -Parent $PSScriptRoot
$names=@('COINREMITTER_TCN_API_KEY','COINREMITTER_TCN_API_PASSWORD','COINREMITTER_TCN_WALLET_ID',
 'COINREMITTER_TCN_MERCHANT_ID','COINREMITTER_TCN_NETWORK','COINREMITTER_TCN_NOTIFY_URL',
 'COINREMITTER_TCN_DISCOVERY_INVOICE','COINREMITTER_TCN_DISCOVER_MERCHANT','COINREMITTER_TCN_ENABLED','COINREMITTER_TCN_SETTLEMENT',
 'COINREMITTER_TCN_TEST_FULFILLMENT','COINREMITTER_TCN_OPERATOR_STATUS','COINREMITTER_TCN_SCENARIO','COINREMITTER_TCN_INVOICE_CENTS',
 'COINREMITTER_TCN_WEBHOOK_TEST','COINREMITTER_TCN_CLOUDFLARED','COINREMITTER_TCN_STABLE_WEBHOOK',
 'COINREMITTER_TCN_TUNNEL_TOKEN','COINREMITTER_TCN_EXPECTED_TUNNEL_ID','NODE_OPTIONS')
$previous=@{}
foreach($name in $names){$previous[$name]=[Environment]::GetEnvironmentVariable($name,'Process')}
function Set-Progress([string]$Phase){
 @{phase=$Phase;observationOnly=$true;creditsEnabled=$false;utc=[DateTime]::UtcNow.ToString('o')} |
  ConvertTo-Json -Compress | Set-Content -LiteralPath $ProgressFile -Encoding utf8
}
function Read-PrivateSecret([string]$Name,[string]$Prompt){
 $secure=Read-Host $Prompt -AsSecureString
 $pointer=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
 try{[Environment]::SetEnvironmentVariable($Name,[Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer),'Process')}
 finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer);$secure.Dispose()}
}
function Get-PrivateWalletMetadata {
 $result=& $NodeExecutable (Join-Path $PSScriptRoot 'coinremitter-wallet-probe.mjs')
 if($LASTEXITCODE -ne 0){throw 'Read-only wallet verification failed; no invoice created.'}
 return ($result | ConvertFrom-Json)
}
try{
 if(-not [IO.Path]::IsPathRooted($ProgressFile)){throw 'Absolute private session path required'}
 if($env:NODE_TLS_REJECT_UNAUTHORIZED -eq '0'){throw 'TLS certificate verification must remain enabled'}
 $env:NODE_OPTIONS=$null
 if($StableWebhook -and (-not $WebhookTest -or $ExpectedTunnelId -notmatch '^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$')){throw 'Stable webhook requires explicit test mode and expected dedicated tunnel ID'}
 if($WebhookTest -and (-not [IO.Path]::IsPathRooted($CloudflaredExecutable) -or -not (Test-Path -LiteralPath $CloudflaredExecutable -PathType Leaf))){throw 'Verified absolute cloudflared executable required'}
 Set-Progress 'awaiting_private_credentials'
 Write-Host 'TCN credentials load from the Windows encrypted store, or hidden prompts if absent.' -ForegroundColor Cyan
 Write-Host 'Use the dedicated TCN wallet, with API withdrawals disabled.'
 $requestedUSD=($InvoiceCents/100).ToString('F2',[Globalization.CultureInfo]::InvariantCulture)
 Write-Host ('Test scenario: '+$Scenario+'. Exactly one new USD '+$requestedUSD+' invoice; no credits.') -ForegroundColor Yellow
 Write-Host 'Use this new invoice only. Do not pay the previous Paid invoice again.'
 if($StableWebhook){
  Write-Host 'Enter only the NEW pvpworld-payments-test connector token, never the production token.' -ForegroundColor Yellow
  Write-Host 'Copy the COMPLETE long encoded string after service install (usually starting eyJ). Do NOT enter the Tunnel ID or the command itself.' -ForegroundColor Yellow
  Read-PrivateSecret 'COINREMITTER_TCN_TUNNEL_TOKEN' 'Dedicated TEST tunnel connector token (hidden)'
  $env:COINREMITTER_TCN_EXPECTED_TUNNEL_ID=$ExpectedTunnelId
  & $NodeExecutable (Join-Path $PSScriptRoot 'coinremitter-validate-test-token.mjs')
  if($LASTEXITCODE -ne 0){throw 'Connector token validation failed before wallet credentials, provider calls or invoice creation. No automatic retry.'}
 }
 . (Join-Path $PSScriptRoot 'coinremitter-private-credentials.ps1')
 Set-TcnWalletProcessCredentials
 Set-Progress 'verifying_wallet_read_only'
 $metadata=Get-PrivateWalletMetadata
 if($ExpectedWalletHash){
  if($ExpectedWalletHash -notmatch '^[0-9a-f]{64}$'){throw 'Invalid expected wallet fingerprint'}
  $hasher=[Security.Cryptography.SHA256]::Create()
  try{$actualHash=[BitConverter]::ToString($hasher.ComputeHash([Text.Encoding]::UTF8.GetBytes('"'+$metadata.walletId+'"'))).Replace('-','').ToLowerInvariant()}
  finally{$hasher.Dispose()}
  if($actualHash -cne $ExpectedWalletHash){throw 'These credentials belong to a different wallet; no replacement invoice created.'}
 }
 Write-Host 'Read-only lookup verified a TCN wallet.' -ForegroundColor Green
 Write-Host ('Wallet ID: '+$metadata.walletId)
 Write-Host ('Network: '+$metadata.network)
 if(-not $metadata.merchant){
  Write-Host 'Get Balance did not return a merchant ID.' -ForegroundColor Yellow
  Write-Host ('The lab will create ONLY your authorized USD '+$requestedUSD+' TCN invoice with a 24-hour expiry, then read it back using authenticated Get Invoice.')
  Write-Host 'If merchant identity is omitted, it stays unverified in observation mode. No additional discovery invoice and no in-game credits.'
  $env:COINREMITTER_TCN_DISCOVER_MERCHANT='1'
 }else{
  $env:COINREMITTER_TCN_DISCOVER_MERCHANT='0'
 }
 $env:COINREMITTER_TCN_WALLET_ID=$metadata.walletId
 $env:COINREMITTER_TCN_MERCHANT_ID=$metadata.merchant
 $env:COINREMITTER_TCN_NETWORK=$metadata.network
 $env:COINREMITTER_TCN_NOTIFY_URL=''
 $env:COINREMITTER_TCN_ENABLED='1';$env:COINREMITTER_TCN_SETTLEMENT='1'
 $env:COINREMITTER_TCN_TEST_FULFILLMENT='0'
 $env:COINREMITTER_TCN_SCENARIO=$Scenario
 $env:COINREMITTER_TCN_INVOICE_CENTS=[string]$InvoiceCents
 $env:COINREMITTER_TCN_WEBHOOK_TEST=if($WebhookTest){'1'}else{'0'}
 $env:COINREMITTER_TCN_CLOUDFLARED=$CloudflaredExecutable
 $env:COINREMITTER_TCN_STABLE_WEBHOOK=if($StableWebhook){'1'}else{'0'}
 $env:COINREMITTER_TCN_EXPECTED_TUNNEL_ID=$ExpectedTunnelId
 $env:COINREMITTER_TCN_OPERATOR_STATUS=$ProgressFile
 Set-Progress 'wallet_verified_starting_observation_lab'
 Write-Host 'Wallet verified. Starting isolated observation-only lab.' -ForegroundColor Green
 Push-Location $root
 try{
  & $NodeExecutable scripts/coinremitter-lab.mjs $PostgresModule --one-dollar-observation
  if($LASTEXITCODE -ne 0){throw 'Observation lab stopped with a failure; no automatic retry.'}
 }finally{Pop-Location}
}catch{
 Set-Progress 'setup_stopped'
 Write-Host 'Setup stopped safely. No automatic retry and no credits enabled.' -ForegroundColor Yellow
 Write-Host $_.Exception.Message
}finally{
 foreach($name in $names){[Environment]::SetEnvironmentVariable($name,$previous[$name],'Process')}
 Write-Host 'Private API credentials removed from this setup process environment.'
}
