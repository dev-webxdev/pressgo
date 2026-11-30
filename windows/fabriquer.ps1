# Fabrique l'app Windows de PressGo et son installateur moderne (même principe que MediaManager).
#   .\fabriquer.ps1
# Résultat : out\PressGo_Setup.exe, à joindre à une version GitHub (Releases) : c'est ce que donne le bouton
# « Télécharger pour Windows » du site (lien …/releases/latest/download/PressGo_Setup.exe).
# Pas de « Stop » global : Windows PowerShell 5 prendrait les messages d'information de Tauri et cargo
# pour des erreurs. On vérifie plutôt le code de sortie de chaque étape.
$ErrorActionPreference = "Continue"
$root = $PSScriptRoot
# Dossier de compilation au chemin court (Windows refuse les chemins de plus de 260 caractères).
$env:CARGO_TARGET_DIR = Join-Path $env:LOCALAPPDATA "Temp\pgo-target"
$v = (Get-Content (Join-Path $root "src-tauri\tauri.conf.json") -Raw | ConvertFrom-Json).version

# 1. L'appli + son installateur NSIS (caché : lancé en silence par l'installateur moderne)
Push-Location $root
try {
    # outils de compilation (une seule fois sur un PC neuf ; sans les scripts d'installation des paquets)
    if (-not (Test-Path (Join-Path $root "node_modules\.bin\tauri.cmd"))) { npm ci --ignore-scripts; if ($LASTEXITCODE -ne 0) { throw "npm ci échoué" } }
    npx tauri build; if ($LASTEXITCODE -ne 0) { throw "Compilation de l'appli échouée" }
} finally { Pop-Location }

# 2. L'installateur moderne, qui embarque le précédent
$env:PG_SETUP = Join-Path $env:CARGO_TARGET_DIR "release\bundle\nsis\PressGo_${v}_x64-setup.exe"
$env:PG_VERSION = $v
cargo build --release --manifest-path (Join-Path $root "installer\src-tauri\Cargo.toml")
if ($LASTEXITCODE -ne 0) { throw "Compilation de l'installateur échouée" }

New-Item -ItemType Directory -Force (Join-Path $root "out") | Out-Null
$out = Join-Path $root "out\PressGo_Setup.exe"
Copy-Item (Join-Path $env:CARGO_TARGET_DIR "release\pressgo-installer.exe") $out -Force -ErrorAction Stop
Write-Host "PressGo $v prêt : $out" -ForegroundColor Green
