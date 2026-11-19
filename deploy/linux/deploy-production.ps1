param(
  [Parameter(Mandatory=$true)][ValidatePattern('^[A-Za-z0-9_.@-]+$')][string]$Server,
  [string]$Revision='HEAD'
)
$ErrorActionPreference='Stop'
$repo=Resolve-Path (Join-Path $PSScriptRoot '../..')
Push-Location $repo
try {
  $dirty=& git status --porcelain
  if ($LASTEXITCODE -ne 0 -or $dirty) {throw 'Commit all reviewed changes before deployment.'}
  $sha=& git rev-parse --verify "$Revision^{commit}"
  if ($LASTEXITCODE -ne 0 -or $sha -notmatch '^[0-9a-f]{40}$') {throw 'Unknown Git revision.'}
  # Never push implicitly: publish to the approved PRIVATE origin first.
  & git fetch origin
  if ($LASTEXITCODE -ne 0) {throw 'Private origin is unavailable.'}
  & git merge-base --is-ancestor $sha origin/main
  if ($LASTEXITCODE -ne 0) {throw 'Commit must be published on reviewed origin/main.'}
  & ssh -o BatchMode=yes $Server /srv/pvpworld/control/deploy.sh $sha
  if ($LASTEXITCODE -ne 0) {throw 'Deployment failed; read server output.'}
} finally {Pop-Location}
