param([Parameter(Mandatory=$true)][string]$ExportDirectory)
$ErrorActionPreference='Stop'
$entries=Get-Content -LiteralPath (Join-Path $ExportDirectory 'container-environment.json') -Raw|ConvertFrom-Json
$actual=@{}
foreach($line in $entries){$i=$line.IndexOf('=');if($i -gt 0){$actual[$line.Substring(0,$i)]=$line.Substring($i+1)}}
$template=Get-Content -LiteralPath (Join-Path $PSScriptRoot 'runtime.env.example')
$copy=@('PUBLIC_ORIGIN','WORLD_ID','AI_PLAYERS','MAX_CONNECTIONS','METRICS_TOKEN','ADMIN_PASSWORD_HASH','GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','RESEND_API_KEY','EMAIL_FROM','TELEGRAM_BOT_TOKEN','TELEGRAM_WEBHOOK_SECRET','TELEGRAM_BOT_USERNAME','TELEGRAM_CHANNEL','NOWPAYMENTS_MODE','NOWPAYMENTS_API_KEY','NOWPAYMENTS_IPN_SECRET','COMMERCE_PRESENTATION_EXPERIMENT')
$result=foreach($line in $template){
 $i=$line.IndexOf('=')
 if($i -gt 0 -and $line -notmatch '^#'){
  $key=$line.Substring(0,$i)
  if($copy -contains $key -and $actual.ContainsKey($key)){
   $value=$actual[$key]
   if($value -match "['`r`n]"){throw "Value for $key requires manual safe quoting; no configuration was printed"}
   "$key='$value'"
  }else{$line}
 }else{$line}
}
$target=Join-Path $ExportDirectory 'linux-runtime.env'
[IO.File]::WriteAllText($target,($result -join "`n")+"`n",(New-Object Text.UTF8Encoding($false)))
Write-Output 'Private Linux draft created in export directory. Fill PostgreSQL password, pinned images, explicit backup mode/storage and age recipient. See SSD-ONLY.md when HDD is unavailable. Payments remain disabled until authorized cutover.'
