param([Parameter(Mandatory=$true)][string]$NodeExecutable,
 [Parameter(Mandatory=$true)][string]$CloudflaredExecutable)
$ErrorActionPreference='Stop'
$Host.UI.RawUI.WindowTitle='PRIVATE - TEST TUNNEL DIAGNOSTIC - no invoices'
$names=@('COINREMITTER_TCN_TUNNEL_TOKEN','NODE_OPTIONS')
$previous=@{};foreach($name in $names){$previous[$name]=[Environment]::GetEnvironmentVariable($name,'Process')}
try{
 if($env:NODE_TLS_REJECT_UNAUTHORIZED -eq '0'){throw 'TLS verification must remain enabled'}
 $env:NODE_OPTIONS=$null
 Write-Host 'TEST connector diagnostic ONLY. No wallet API credentials, invoices, payment or service installation.' -ForegroundColor Cyan
 Write-Host 'Use only the pvpworld-payments-test connector token. Never paste it into chat.'
 $secure=Read-Host 'Dedicated TEST connector token (hidden)' -AsSecureString
 $pointer=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
 try{$env:COINREMITTER_TCN_TUNNEL_TOKEN=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)}
 finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer);$secure.Dispose()}
 Push-Location (Split-Path -Parent $PSScriptRoot)
 try{& $NodeExecutable scripts/coinremitter-tunnel-diagnostic.mjs $CloudflaredExecutable;if($LASTEXITCODE -ne 0){Write-Host 'Diagnostic stopped. No automatic restart.' -ForegroundColor Yellow}}
 finally{Pop-Location}
}finally{foreach($name in $names){[Environment]::SetEnvironmentVariable($name,$previous[$name],'Process')};Write-Host 'Diagnostic token removed from this process environment.'}
