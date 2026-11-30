# Publie une nouvelle version de l'app Windows PressGo.
# Change le numéro de version, envoie le code sur GitHub avec une étiquette vX.Y.Z :
# GitHub compile, signe et publie tout seul (voir .github/workflows/release.yml).
# Les PressGo déjà installés se mettent à jour d'eux-mêmes au lancement suivant.
#
#   .\publier.ps1 -Notes "Ce qui change"          -> version 1.0.x suivante
#   .\publier.ps1 -Notes "..." -Bump minor        -> version 1.x.0 suivante
#   .\publier.ps1 -Notes "..." -Bump major        -> version x.0.0 suivante
param(
    [string]$Notes = "Améliorations et corrections",
    [ValidateSet("patch", "minor", "major")][string]$Bump = "patch"
)
$root = $PSScriptRoot
$utf8 = New-Object System.Text.UTF8Encoding $false
$gh = "C:\Program Files\GitHub CLI\gh.exe"

# 1. Nouveau numéro de version (app, installateur, package.json)
$confPath = Join-Path $root "windows\src-tauri\tauri.conf.json"
$v = [version](Get-Content $confPath -Raw -Encoding UTF8 | ConvertFrom-Json).version
$new = if ($Bump -eq "major") { "$($v.Major + 1).0.0" } elseif ($Bump -eq "minor") { "$($v.Major).$($v.Minor + 1).0" } else { "$($v.Major).$($v.Minor).$($v.Build + 1)" }
foreach ($f in @("windows\src-tauri\tauri.conf.json", "windows\installer\src-tauri\tauri.conf.json", "windows\package.json")) {
    $p = Join-Path $root $f
    $txt = [IO.File]::ReadAllText($p)
    $txt = ([regex]'"version": "[^"]+"').Replace($txt, "`"version`": `"$new`"", 1)
    [IO.File]::WriteAllText($p, $txt, $utf8)
}
Write-Host "Version $new" -ForegroundColor Cyan

# 2. Envoi sur GitHub : le code + l'étiquette qui déclenche la compilation
Push-Location $root
try {
    git add -A
    git commit -q -m "Version $new" -m $Notes
    git tag -a "v$new" -m $Notes
    git push -q origin HEAD --follow-tags
    if ($LASTEXITCODE -ne 0) { throw "Envoi sur GitHub échoué" }
} finally { Pop-Location }

Write-Host "Envoyé. GitHub fabrique et publie la version $new (environ 15 min)." -ForegroundColor Green
Write-Host "Suivre : gh run watch --repo dev-webxdev/pressgo" -ForegroundColor DarkGray
