# ==============================================================================
# Our0b0r0s - Assistant d'installation 1-clic Windows
# ==============================================================================
$ErrorActionPreference = "Stop"

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$Port = 3001
$AppUrl = "http://localhost:$Port"

function Test-InteractiveConsole {
    try {
        return ([Environment]::UserInteractive -and (-not [Console]::IsInputRedirected))
    } catch {
        return $false
    }
}

function Refresh-SessionPath {
    $machinePath = [Environment]::GetEnvironmentVariable("Path", "Machine")
    $userPath = [Environment]::GetEnvironmentVariable("Path", "User")
    $combined = (@($machinePath, $userPath) | Where-Object { $_ }) -join ";"
    if ($combined) {
        $env:Path = $combined
    }
}

function Get-NodeMajorVersion {
    $nodeCmd = Get-Command node -ErrorAction SilentlyContinue
    if (-not $nodeCmd) {
        return 0
    }
    try {
        $verText = (& node -v 2>$null).Trim()
        if ($verText -match "^v?(\d+)") {
            return [int]$Matches[1]
        }
    } catch {}
    return 0
}

Write-Host ""
Write-Host "==============================================================" -ForegroundColor Cyan
Write-Host "        Our0b0r0s v1.0.0 - Installation Automatique           " -ForegroundColor Cyan
Write-Host "==============================================================" -ForegroundColor Cyan
Write-Host "Dossier d'installation : $ProjectRoot"
Write-Host ""

# 1. Verification de Node.js (>= 18) et npm
Write-Host "[1/6] Verification de Node.js (>= 18) et npm..." -ForegroundColor Cyan
$nodeMajor = Get-NodeMajorVersion
$npmCmd = Get-Command npm.cmd -ErrorAction SilentlyContinue
if (-not $npmCmd) {
    $npmCmd = Get-Command npm -ErrorAction SilentlyContinue
}

if ($nodeMajor -lt 18 -or (-not $npmCmd)) {
    Write-Host ""
    if ($nodeMajor -eq 0) {
        Write-Host "  [!] Node.js n'est pas installe (ou absent du PATH Windows)." -ForegroundColor Yellow
    } else {
        Write-Host "  [!] Version de Node.js trop ancienne detectee (v$nodeMajor). Node.js 18 ou superieur est requis." -ForegroundColor Yellow
    }
    Write-Host "  Our0b0r0s necessite Node.js LTS (gratuit) pour faire tourner son serveur local." -ForegroundColor White

    $wingetCmd = Get-Command winget -ErrorAction SilentlyContinue
    if ($wingetCmd -and (Test-InteractiveConsole)) {
        $choice = Read-Host "  Souhaitez-vous installer automatiquement Node.js LTS maintenant via winget ? (O/N) [defaut: O]"
        if ([string]::IsNullOrWhiteSpace($choice) -or $choice -match "^[OoYy]") {
            Write-Host "  Installation de OpenJS.NodeJS.LTS via winget..." -ForegroundColor Cyan
            & winget install --id OpenJS.NodeJS.LTS -e --accept-package-agreements --accept-source-agreements
            Refresh-SessionPath
            $nodeMajor = Get-NodeMajorVersion
            $npmCmd = Get-Command npm.cmd -ErrorAction SilentlyContinue
            if (-not $npmCmd) {
                $npmCmd = Get-Command npm -ErrorAction SilentlyContinue
            }
        }
    }

    if ($nodeMajor -lt 18 -or (-not $npmCmd)) {
        Write-Host ""
        Write-Host "  -> Pour installer Node.js LTS manuellement :" -ForegroundColor Yellow
        Write-Host "     1. Telechargez l'installateur officiel sur https://nodejs.org/fr" -ForegroundColor White
        Write-Host "     2. Ou executez dans PowerShell : winget install OpenJS.NodeJS.LTS" -ForegroundColor White
        Write-Host "     3. Une fois Node.js installe, relancez 1-INSTALLER.bat." -ForegroundColor White
        if (Test-InteractiveConsole) {
            $openUrl = Read-Host "  Ouvrir https://nodejs.org/fr dans votre navigateur maintenant ? (O/N) [defaut: O]"
            if ([string]::IsNullOrWhiteSpace($openUrl) -or $openUrl -match "^[OoYy]") {
                Start-Process "https://nodejs.org/fr"
            }
        }
        exit 1
    }
}

$nodeFullVer = (& node -v).Trim()
$npmFullVer = (& npm.cmd -v).Trim()
Write-Host "  [OK] Node.js $nodeFullVer et npm v$npmFullVer detectes." -ForegroundColor Green

# 2. Se placer a la racine du projet
Set-Location -LiteralPath $ProjectRoot

# 3. Initialiser .env.local depuis .env.example si absent
Write-Host "[2/6] Verification de la configuration locale (.env.local & data/)..." -ForegroundColor Cyan
$envLocalPath = Join-Path $ProjectRoot ".env.local"
$envExamplePath = Join-Path $ProjectRoot ".env.example"
if (-not (Test-Path -LiteralPath $envLocalPath)) {
    if (Test-Path -LiteralPath $envExamplePath) {
        Copy-Item -LiteralPath $envExamplePath -Destination $envLocalPath -Force
        Write-Host "  [OK] Fichier .env.local cree automatiquement a partir de .env.example." -ForegroundColor Green
    } else {
        New-Item -ItemType File -Path $envLocalPath -Force | Out-Null
        Write-Host "  [OK] Fichier .env.local vide initialise." -ForegroundColor Green
    }
} else {
    Write-Host "  [OK] Fichier .env.local existant conserve." -ForegroundColor Green
}

# 4. Creer le dossier data/ s'il n'existe pas
$dataDirPath = Join-Path $ProjectRoot "data"
if (-not (Test-Path -LiteralPath $dataDirPath)) {
    New-Item -ItemType Directory -Path $dataDirPath -Force | Out-Null
    Write-Host "  [OK] Dossier local data/ cree." -ForegroundColor Green
} else {
    Write-Host "  [OK] Dossier local data/ deja present." -ForegroundColor Green
}

# 5. Installer les dependances npm
Write-Host "[3/6] Installation des dependances npm (npm install)..." -ForegroundColor Cyan
& npm.cmd install
if ($LASTEXITCODE -ne 0) {
    throw "Echec lors de 'npm install' (code $LASTEXITCODE)."
}
Write-Host "  [OK] Dependances installees avec succes." -ForegroundColor Green

# 6. Compiler le build de production Next.js
Write-Host "[4/6] Compilation du build de production Next.js (npm run build)..." -ForegroundColor Cyan
& npm.cmd run build
if ($LASTEXITCODE -ne 0) {
    throw "Echec lors de 'npm run build' (code $LASTEXITCODE)."
}
Write-Host "  [OK] Build de production Next.js compile." -ForegroundColor Green

# 7. Generer Our0b0r0s.exe (ou raccourci Our0b0r0s.lnk en fallback) a la racine et sur le Bureau
Write-Host "[5/6] Creation du lanceur Bureau Windows..." -ForegroundColor Cyan
$buildExeScript = Join-Path $PSScriptRoot "build-exe.ps1"
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File $buildExeScript
if ($LASTEXITCODE -ne 0) {
    Write-Host "  [Avertissement] Le script build-exe.ps1 a rencontre un probleme non bloquant. Vous pouvez toujours lancer l'application via 2-LANCER.bat." -ForegroundColor Yellow
}

# 8. Recapitulatif final et lancement optionnel
Write-Host ""
Write-Host "==============================================================" -ForegroundColor Green
Write-Host "  [6/6] INSTALLATION DE OUR0B0R0S TERMINEE AVEC SUCCES !      " -ForegroundColor Green
Write-Host "==============================================================" -ForegroundColor Green
Write-Host "  - URL locale      : $AppUrl" -ForegroundColor White
Write-Host "  - Lancer l'appli  : Icône 'Our0b0r0s' sur votre Bureau ou '2-LANCER.bat'" -ForegroundColor White
Write-Host "  - Arreter l'appli : Double-clic sur '3-ARRETER.bat'" -ForegroundColor White
Write-Host "  - Cle API ORS     : Configurable dans l'application (Parametres) ou dans .env.local" -ForegroundColor White
Write-Host "==============================================================" -ForegroundColor Green
Write-Host ""

if (Test-InteractiveConsole) {
    $launchNow = Read-Host "Souhaitez-vous lancer Our0b0r0s immediatement ? (O/N) [defaut: O]"
    if ([string]::IsNullOrWhiteSpace($launchNow) -or $launchNow -match "^[OoYy]") {
        $launchScript = Join-Path $ProjectRoot "launch.ps1"
        Write-Host "Demarrage de Our0b0r0s sur $AppUrl..." -ForegroundColor Cyan
        Start-Process -FilePath "powershell.exe" `
            -ArgumentList @("-NoProfile", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-File", "`"$launchScript`"") `
            -WorkingDirectory $ProjectRoot
    }
} else {
    Write-Host "Mode non-interactif detecte : lancement automatique differe (utilisez 2-LANCER.bat ou Our0b0r0s sur le Bureau)." -ForegroundColor DarkGray
}
