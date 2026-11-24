param([switch]$Remove)
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'coinremitter-private-credentials.ps1')
$file=Get-TcnCredentialPath
if($Remove){
 if(Test-Path -LiteralPath $file){Assert-TcnPrivatePath $file;Remove-Item -LiteralPath $file}
 Write-Host 'Saved TCN credentials removed.';return
}
Write-Host 'Save ONLY the dedicated TCN test wallet credentials. No provider calls, invoices or credits.' -ForegroundColor Cyan
Write-Host 'Both fields are encrypted with Windows DPAPI outside the repository. Never paste them into chat.'
$key=Read-Host 'TCN wallet API key (hidden)' -AsSecureString
$password=Read-Host 'TCN wallet API password (hidden)' -AsSecureString
$temporary=$null
try{
 if($key.Length -lt 8 -or $password.Length -lt 8){throw 'Both credentials must have at least eight characters'}
 $directory=Split-Path -Parent $file
 Protect-TcnCredentialDirectory $directory
 if(Test-Path -LiteralPath $file){Assert-TcnPrivatePath $file}
 $temporary=Join-Path $directory ('save-'+[guid]::NewGuid().ToString('N')+'.tmp')
 @{version=1;scope='coinremitter-tcn';key=(ConvertFrom-SecureString $key);password=(ConvertFrom-SecureString $password)} |
  ConvertTo-Json -Compress | Set-Content -LiteralPath $temporary -Encoding utf8
 Move-Item -LiteralPath $temporary -Destination $file -Force
 Write-Host 'TCN credentials saved encrypted. Future TCN tools will load them automatically.' -ForegroundColor Green
}finally{
 $key.Dispose();$password.Dispose()
 if($temporary -and (Test-Path -LiteralPath $temporary)){Remove-Item -LiteralPath $temporary}
}
