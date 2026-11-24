param([Parameter(Mandatory=$true)][string]$PostgresModule,[string]$NodeExecutable='node')
$ErrorActionPreference='Stop'
if(-not [IO.Path]::IsPathRooted($PostgresModule)){throw 'Absolute PostgreSQL 17 module path required'}
$names=@('COINREMITTER_TCN_API_KEY','COINREMITTER_TCN_API_PASSWORD','COINREMITTER_TCN_WALLET_ID',
 'COINREMITTER_TCN_MERCHANT_ID','COINREMITTER_TCN_NETWORK','COINREMITTER_TCN_NOTIFY_URL',
 'COINREMITTER_TCN_ENABLED','COINREMITTER_TCN_SETTLEMENT','COINREMITTER_TCN_TEST_FULFILLMENT','NODE_OPTIONS')
$previous=@{}
foreach($name in $names){$previous[$name]=[Environment]::GetEnvironmentVariable($name,'Process')}
function Read-ProcessSecret([string]$Name,[string]$Prompt){
 $secure=Read-Host $Prompt -AsSecureString
 $pointer=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
 try{[Environment]::SetEnvironmentVariable($Name,[Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer),'Process')}
 finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer);$secure.Dispose()}
}
try{
 if($env:NODE_TLS_REJECT_UNAUTHORIZED -eq '0'){throw 'TLS certificate verification must be enabled'}
 $env:NODE_OPTIONS=$null
 . (Join-Path $PSScriptRoot 'coinremitter-private-credentials.ps1')
 Set-TcnWalletProcessCredentials
 $env:COINREMITTER_TCN_WALLET_ID=Read-Host 'TCN wallet ID'
 $env:COINREMITTER_TCN_MERCHANT_ID=Read-Host 'Merchant ID'
 $env:COINREMITTER_TCN_NETWORK=Read-Host 'Exact TCN blockchain_network_name'
 $env:COINREMITTER_TCN_NOTIFY_URL=Read-Host 'Isolated HTTPS /ipn URL, or leave empty for polling'
 $env:COINREMITTER_TCN_ENABLED='1';$env:COINREMITTER_TCN_SETTLEMENT='1'
 # First real TCN observations are always non-crediting.
 $env:COINREMITTER_TCN_TEST_FULFILLMENT='0'
 Push-Location (Split-Path -Parent $PSScriptRoot)
 try{& $NodeExecutable scripts/coinremitter-lab.mjs $PostgresModule;if($LASTEXITCODE -ne 0){throw 'TCN lab stopped with a failure'}}
 finally{Pop-Location}
}finally{foreach($name in $names){[Environment]::SetEnvironmentVariable($name,$previous[$name],'Process')}}
