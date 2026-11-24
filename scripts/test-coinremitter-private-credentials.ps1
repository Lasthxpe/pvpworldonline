$ErrorActionPreference='Stop'
$originalLocal=$env:LOCALAPPDATA
$testRoot=Join-Path $env:TEMP ('tcn-dpapi-test-'+[guid]::NewGuid().ToString('N'))
$env:LOCALAPPDATA=$testRoot
function Read-Host {param([string]$Prompt,[switch]$AsSecureString) ConvertTo-SecureString 'synthetic-test-only-credential' -AsPlainText -Force}
try{
 . (Join-Path $PSScriptRoot 'save-coinremitter-tcn-credentials.ps1')
 $file=Get-TcnCredentialPath
 $encrypted=Get-Content -LiteralPath $file -Raw
 if($encrypted.Contains('synthetic-test-only-credential')){throw 'Plaintext persisted'}
 $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
 $acl=Get-Acl -LiteralPath (Split-Path -Parent $file)
 if(-not $acl.AreAccessRulesProtected){throw 'Inherited ACL remains enabled'}
 foreach($rule in $acl.Access){if($rule.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value -ne $sid){throw 'Unexpected credential-directory access'}}
 Set-TcnWalletProcessCredentials
 if($env:COINREMITTER_TCN_API_KEY -ne 'synthetic-test-only-credential' -or
  $env:COINREMITTER_TCN_API_PASSWORD -ne 'synthetic-test-only-credential'){throw 'Credential round-trip failed'}
 . (Join-Path $PSScriptRoot 'save-coinremitter-tcn-credentials.ps1')
 Set-Content -LiteralPath $file -Value '{"version":1,"scope":"coinremitter-tcn","key":"corrupt","password":"corrupt"}'
 $refused=$false
 try{Read-TcnWalletCredentials | Out-Null}catch{$refused=$true}
 if(-not $refused){throw 'Corrupt store accepted'}
 & (Join-Path $PSScriptRoot 'save-coinremitter-tcn-credentials.ps1') -Remove
 if(Test-Path -LiteralPath $file){throw 'Removal failed'}
 Write-Host 'PASS: DPAPI encrypted round-trip, private ACL, replacement, corrupt-store refusal and removal.'
}finally{
 $env:COINREMITTER_TCN_API_KEY=$null;$env:COINREMITTER_TCN_API_PASSWORD=$null
 $env:LOCALAPPDATA=$originalLocal
 $resolved=[IO.Path]::GetFullPath($testRoot)
 if($resolved.StartsWith([IO.Path]::GetFullPath($env:TEMP)+[IO.Path]::DirectorySeparatorChar) -and
  (Split-Path -Leaf $resolved) -match '^tcn-dpapi-test-[a-f0-9]{32}$'){
  if(Test-Path -LiteralPath $resolved){Remove-Item -LiteralPath $resolved -Recurse -Force}
 }
}
