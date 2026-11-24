param([Parameter(Mandatory=$true)][string]$NodeExecutable,
 [Parameter(Mandatory=$true)][string]$EvidenceDirectory,
 [Parameter(Mandatory=$true)][string]$ProgressFile,[string]$ExistingInvoiceId='',[switch]$ShadowProfile)
$ErrorActionPreference='Stop'
$Host.UI.RawUI.WindowTitle='PRIVATE - Existing TCN invoice - READ ONLY'
$names=@('COINREMITTER_TCN_API_KEY','COINREMITTER_TCN_API_PASSWORD','COINREMITTER_TCN_EXISTING_INVOICE',
 'COINREMITTER_TCN_OPERATOR_STATUS','COINREMITTER_TCN_DISCOVERY_INVOICE','COINREMITTER_TCN_READONLY_SHADOW','NODE_OPTIONS')
$previous=@{};foreach($name in $names){$previous[$name]=[Environment]::GetEnvironmentVariable($name,'Process')}
function Progress([string]$Phase){@{phase=$Phase;observationOnly=$true;creditsEnabled=$false;creationEnabled=$false} | ConvertTo-Json -Compress | Set-Content -LiteralPath $ProgressFile -Encoding utf8}
function Secret([string]$Name,[string]$Prompt){
 $secure=Read-Host $Prompt -AsSecureString;$pointer=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
 try{[Environment]::SetEnvironmentVariable($Name,[Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer),'Process')}
 finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer);$secure.Dispose()}
}
try{
 if($env:NODE_TLS_REJECT_UNAUTHORIZED -eq '0'){throw 'TLS certificate verification must remain enabled'}
 $env:NODE_OPTIONS=$null;$env:COINREMITTER_TCN_DISCOVERY_INVOICE=''
 $env:COINREMITTER_TCN_READONLY_SHADOW=if($ShadowProfile){'1'}else{'0'}
 if($ShadowProfile){Write-Host 'READ-ONLY wallet-profile shadow: original 24-hour contract preserved. No order conversion or credits.' -ForegroundColor Cyan}
 Progress 'awaiting_private_credentials_for_existing_invoice'
 Write-Host 'Recover the EXISTING invoice only. No Create Invoice, Withdraw or credit operation is available.' -ForegroundColor Cyan
 . (Join-Path $PSScriptRoot 'coinremitter-private-credentials.ps1')
 Set-TcnWalletProcessCredentials
 Write-Host 'Dashboard -> Invoice/Invoices -> open the existing USD 1.00 TCN invoice -> copy Invoice ID.'
 Write-Host 'Do NOT click New/Create. Use the existing invoice ID, not its URL.' -ForegroundColor Yellow
 if([string]::IsNullOrWhiteSpace($ExistingInvoiceId)){
  $env:COINREMITTER_TCN_EXISTING_INVOICE=Read-Host 'Existing TCN Invoice ID (non-secret; leading # is accepted)'
 }else{
  $env:COINREMITTER_TCN_EXISTING_INVOICE=$ExistingInvoiceId
  Write-Host 'Using the existing Invoice ID you already supplied; no need to enter it again.'
 }
 $env:COINREMITTER_TCN_OPERATOR_STATUS=$ProgressFile
 Progress 'verifying_existing_invoice_read_only'
 Push-Location (Split-Path -Parent $PSScriptRoot)
 try{& $NodeExecutable scripts/coinremitter-existing-console.mjs $EvidenceDirectory;if($LASTEXITCODE -ne 0){throw 'Read-only observation stopped; no automatic retry'}}
 finally{Pop-Location}
}catch{Progress 'existing_invoice_observation_stopped';Write-Host $_.Exception.Message -ForegroundColor Yellow}
finally{foreach($name in $names){[Environment]::SetEnvironmentVariable($name,$previous[$name],'Process')};Write-Host 'API credentials removed from this process environment.'}
