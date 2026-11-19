param([Parameter(Mandatory=$true)][string]$Destination,[switch]$FinalSnapshot,[switch]$IncludeImage)
$ErrorActionPreference='Stop'
$repo=(Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$out=[IO.Path]::GetFullPath($Destination)
if($out.StartsWith($repo,[StringComparison]::OrdinalIgnoreCase)){throw 'Choose private storage OUTSIDE the Git repository'}
if(Test-Path -LiteralPath $out){throw 'Choose a new empty export directory'}
$docker=Join-Path $env:LOCALAPPDATA 'Programs/DockerDesktop/resources/bin/docker.exe'
if(-not(Test-Path -LiteralPath $docker)){$docker='docker'}
function Docker([string[]]$Argv){$result=& $docker @Argv;if($LASTEXITCODE -ne 0){throw 'Docker operation failed'};return $result}
$compose=@('compose','--project-directory',(Join-Path $repo 'deploy'),'-f',(Join-Path $repo 'deploy/compose.yaml'),'-f',(Join-Path $repo 'deploy/compose.override.yaml'))
$db=Docker ($compose+@('ps','-q','db'))
if(-not $db){throw 'Source database not running'}
$game=Docker ($compose+@('ps','-aq','game'))
$identity=(Docker @('inspect',$game,'--format','{{json .}}'))|ConvertFrom-Json
if($FinalSnapshot -and $identity.State.Running){throw 'Final snapshot requires an explicitly stopped game. This script NEVER stops production.'}
New-Item -ItemType Directory -Path $out | Out-Null
$owner="$env:USERDOMAIN\$env:USERNAME"
& icacls $out /inheritance:r /grant:r "${owner}:(OI)(CI)F" 'SYSTEM:(OI)(CI)F' | Out-Null
if($LASTEXITCODE -ne 0){throw 'Private export ACL failed'}
$temporary='/tmp/pvp-export-'+[guid]::NewGuid().ToString('N')+'.dump'
try{
 Docker @('exec',$db,'pg_dump','-U','mapwars','-d','mapwars','-Fc','-f',$temporary) | Out-Null
 Docker @('exec',$db,'pg_restore','--list',$temporary) | Out-Null
 Docker @('cp',"${db}:$temporary",(Join-Path $out 'database.dump')) | Out-Null
}finally{Docker @('exec',$db,'rm','-f',$temporary) | Out-Null}
Copy-Item -LiteralPath (Join-Path $repo 'deploy/.env') -Destination (Join-Path $out 'windows-runtime.env')
$repair=Join-Path $repo 'data/private/repairs/us-building-v2-plan.json'
if(Test-Path -LiteralPath $repair){Copy-Item -LiteralPath $repair -Destination (Join-Path $out 'us-building-v2-plan.json')}
# Container configuration may contain values newer than the local .env file.
# Restricted backup only; never print or commit this file.
$identity.Config.Env | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $out 'container-environment.json') -Encoding UTF8
$mount=$identity.Mounts | Where-Object {$_.Destination -eq '/app/data/world-tiles-v1'}
if(-not $mount -or $mount.Type -ne 'volume'){throw 'Unexpected world cache layout; inspect before continuing'}
Docker @('run','--rm','--network','none','--cpus','1','--memory','256m','--user','0','-v',"$($mount.Name):/cache:ro",'-v',"${out}:/backup",'--entrypoint','tar',$identity.Image,'-czf','/backup/world-cache.tar.gz','-C','/cache','.') | Out-Null
if($IncludeImage){Docker @('image','save','--output',(Join-Path $out 'game-image.tar'),$identity.Image) | Out-Null}
$manifest=@{format=1;createdUtc=[DateTime]::UtcNow.ToString('o');finalSnapshot=[bool]$FinalSnapshot;image=$identity.Image;files=@()}
Get-ChildItem -LiteralPath $out -File | ForEach-Object {$manifest.files+=@{file=$_.Name;bytes=$_.Length;sha256=(Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant()}}
$manifest|ConvertTo-Json -Depth 5|Set-Content -LiteralPath (Join-Path $out 'manifest.json') -Encoding UTF8
Write-Output "Private export complete: $out. Contains player data and secrets; encrypt before off-machine archiving."
