param([Parameter(Mandatory=$true)][ValidatePattern('^[A-Za-z0-9_.@-]+$')][string]$Server,
 [Parameter(Mandatory=$true)][string]$ExportDirectory)
$ErrorActionPreference='Stop'
$manifest=Get-Content -LiteralPath (Join-Path $ExportDirectory 'manifest.json') -Raw|ConvertFrom-Json
foreach($name in @('database.dump','world-cache.tar.gz')){
 $file=Join-Path $ExportDirectory $name
 $entry=$manifest.files|Where-Object {$_.file -eq $name}
 if(-not $entry -or (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant() -ne $entry.sha256){throw "Invalid export file: $name"}
 & scp -p $file "${Server}:/srv/pvpworld/staging/"
 if($LASTEXITCODE -ne 0){throw 'Secure snapshot transfer failed'}
}
& scp -p (Join-Path $ExportDirectory 'manifest.json') "${Server}:/srv/pvpworld/staging/"
if($LASTEXITCODE -ne 0){throw 'Manifest transfer failed'}
Write-Output 'Dump and cache copied through SSH. Runtime secrets were not transferred automatically.'
