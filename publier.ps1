# Publie une nouvelle version de l'app Windows PressGo.
# Change le numéro de version, envoie le code sur GitHub avec une étiquette vX.Y.Z :
# GitHub compile, signe et publie tout seul (voir .github/workflows/release.yml).
# Les PressGo déjà installés se mettent à jour d'eux-mêmes au lancement suivant.
#
#   .\publier.ps1 -Notes "Ce qui change"          -> version 1.0.x suivante
#   .\publier.ps1 -Notes "..." -Bump minor        -> version 1.x.0 suivante
#   .\publier.ps1 -Notes "..." -Bump major        -> version x.0.0 suivante
#
# (Fichier enregistré en UTF-8 avec BOM : les accents restent justes dans Windows PowerShell 5.)
param(
    [string]$Notes = "Améliorations et corrections",
    [ValidateSet("patch", "minor", "major")][string]$Bump = "patch"
)
$root = $PSScriptRoot
$utf8 = New-Object System.Text.UTF8Encoding $false
function Test-Git([string]$what) { if ($LASTEXITCODE -ne 0) { throw "$what : échec (git)" } }

Push-Location $root
try {
    # 0. Avant de toucher à quoi que ce soit : bonne branche, rien d'autre en cours
    $branch = (git rev-parse --abbrev-ref HEAD).Trim(); Test-Git "Lecture de la branche"
    if ($branch -ne "main") { throw "Il faut être sur la branche main (actuellement : $branch)." }
    $dirty = git status --porcelain; Test-Git "Lecture de l'état"
    if ($dirty) { throw "Des fichiers sont modifiés ou nouveaux : enregistre-les (commit) d'abord.`n$($dirty -join "`n")" }

    # 1. Nouveau numéro de version (app, installateur, package.json)
    $files = @("windows\src-tauri\tauri.conf.json", "windows\installer\src-tauri\tauri.conf.json", "windows\package.json")
    $v = [version](Get-Content (Join-Path $root $files[0]) -Raw -Encoding UTF8 | ConvertFrom-Json).version
    $new = if ($Bump -eq "major") { "$($v.Major + 1).0.0" } elseif ($Bump -eq "minor") { "$($v.Major).$($v.Minor + 1).0" } else { "$($v.Major).$($v.Minor).$($v.Build + 1)" }
    foreach ($f in $files) {
        $p = Join-Path $root $f
        $txt = [IO.File]::ReadAllText($p)
        $txt = ([regex]'"version": "[^"]+"').Replace($txt, "`"version`": `"$new`"", 1)
        [IO.File]::WriteAllText($p, $txt, $utf8)
    }
    Write-Host "Version $new" -ForegroundColor Cyan

    # 2. Envoi sur GitHub : le code + l'étiquette qui déclenche la compilation
    git add -- $files; Test-Git "Ajout des fichiers"
    git commit -q -m "Version $new" -m $Notes; Test-Git "Commit"
    git tag -a "v$new" -m $Notes; Test-Git "Étiquette"
    git push -q origin HEAD --follow-tags; Test-Git "Envoi sur GitHub"
} finally { Pop-Location }

Write-Host "Envoyé. GitHub fabrique et publie la version $new (environ 15 min)." -ForegroundColor Green
Write-Host "Suivre : gh run watch --repo dev-webxdev/pressgo" -ForegroundColor DarkGray
