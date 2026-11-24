# Windows DPAPI: both API fields are encrypted for the current Windows user.
# Load the installed Windows module explicitly, before any credential prompt.
# Interactive sessions can have a different module search path than test shells.
$tcnSecurityModule=Join-Path $PSHOME 'Modules/Microsoft.PowerShell.Security/Microsoft.PowerShell.Security.psd1'
try{Import-Module -Name $tcnSecurityModule -ErrorAction Stop}
catch{throw ('Windows security module could not load before credential entry: '+$_.Exception.Message)}
foreach($tcnCommand in @('ConvertFrom-SecureString','ConvertTo-SecureString')){
 if(-not (Get-Command -Name ('Microsoft.PowerShell.Security\'+$tcnCommand) -ErrorAction SilentlyContinue)){
  throw 'Windows secure-string commands are unavailable; no credentials requested'
 }
}
function Get-TcnCredentialPath {
 if($env:OS -ne 'Windows_NT'){throw 'Windows DPAPI credential storage required'}
 return (Join-Path $env:LOCALAPPDATA 'PvPWorldOnline/CoinremitterTCN/wallet.dpapi.json')
}
function Assert-TcnPrivatePath([string]$Path){
 if((Get-Item -LiteralPath $Path -Force).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Credential links are refused'}
}
function Protect-TcnCredentialDirectory([string]$Directory){
 New-Item -ItemType Directory -Path $Directory -Force | Out-Null
 Assert-TcnPrivatePath $Directory
 $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User
 $acl=New-Object Security.AccessControl.DirectorySecurity
 $acl.SetOwner($sid);$acl.SetAccessRuleProtection($true,$false)
 $rule=New-Object Security.AccessControl.FileSystemAccessRule($sid,'FullControl','ContainerInherit,ObjectInherit','None','Allow')
 $acl.AddAccessRule($rule);[IO.Directory]::SetAccessControl($Directory,$acl)
}
function Read-TcnWalletCredentials {
 $file=Get-TcnCredentialPath
 if(Test-Path -LiteralPath $file){
  Assert-TcnPrivatePath (Split-Path -Parent $file);Assert-TcnPrivatePath $file
  try{
   $saved=Get-Content -LiteralPath $file -Raw | ConvertFrom-Json
   if($saved.version -ne 1 -or $saved.scope -ne 'coinremitter-tcn'){throw 'format'}
   $key=ConvertTo-SecureString $saved.key -ErrorAction Stop
   $password=ConvertTo-SecureString $saved.password -ErrorAction Stop
   Write-Host 'Loaded encrypted TCN credentials for this Windows account.' -ForegroundColor Green
   return @{Key=$key;Password=$password}
  }catch{throw 'Saved TCN credentials could not be decrypted. Run the private save tool again.'}
 }
 return @{Key=(Read-Host 'TCN wallet API key (hidden)' -AsSecureString);
  Password=(Read-Host 'TCN wallet API password (hidden)' -AsSecureString)}
}
function Set-TcnWalletProcessCredentials {
 $credentials=Read-TcnWalletCredentials
 try{
  foreach($item in @(@('COINREMITTER_TCN_API_KEY','Key'),@('COINREMITTER_TCN_API_PASSWORD','Password'))){
   $pointer=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($credentials[$item[1]])
   try{[Environment]::SetEnvironmentVariable($item[0],[Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer),'Process')}
   finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)}
  }
 }finally{$credentials.Key.Dispose();$credentials.Password.Dispose()}
}
