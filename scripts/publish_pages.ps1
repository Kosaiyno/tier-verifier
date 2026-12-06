# Builds the frontend and force-pushes the built site to the gh-pages branch.
# GitHub Pages (branch source) serves that branch, so no Actions are needed.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$repo = 'https://github.com/Kosaiyno/tier-verifier.git'

Push-Location (Join-Path $root 'frontend')
npm run build
Pop-Location

$dest = Join-Path $env:TEMP 'opencode\gh-pages-tv'
if (Test-Path $dest) { Remove-Item -Recurse -Force $dest }
New-Item -ItemType Directory -Path $dest -Force | Out-Null
Copy-Item (Join-Path $root 'frontend\dist\*') $dest -Recurse -Force
New-Item -ItemType File -Path (Join-Path $dest '.nojekyll') -Force | Out-Null

Push-Location $dest
try {
  git init -b gh-pages | Out-Null
  git add -A
  git -c user.name='Kosaiyno' -c user.email='basilkosi10@gmail.com' commit -q -m ("Deploy " + (Get-Date -Format 'yyyy-MM-dd HH:mm'))
  git remote add origin $repo
  git push -f origin gh-pages
  Write-Output 'Published to https://kosaiyno.github.io/tier-verifier/'
} finally {
  Pop-Location
}
