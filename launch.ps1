# ==============================================================================
# Our0b0r0s - Lanceur Windows Portable (Port dedie 3001)
# ==============================================================================
$ErrorActionPreference = "Stop"

$AppDir = if ($PSScriptRoot -and (Test-Path (Join-Path $PSScriptRoot "package.json"))) {
  $PSScriptRoot
} else {
  (Get-Location).Path
}

$Port = 3001
$AppUrl = "http://localhost:$Port"
$LogFile = Join-Path $AppDir "our0b0r0s.log"

function Test-TcpPortOpen {
    param([string]$HostName = "127.0.0.1", [int]$TargetPort = 3001)
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $async = $client.BeginConnect($HostName, $TargetPort, $null, $null)
        $wait = $async.AsyncWaitHandle.WaitOne(350, $false)
        if ($wait -and $client.Connected) {
            $client.EndConnect($async)
            return $true
        }
        return $false
    } catch {
        return $false
    } finally {
        $client.Close()
    }
}

function Test-HttpReady {
    param([string]$Url = "http://localhost:3001", [int]$TargetPort = 3001)
    if (-not (Test-TcpPortOpen -HostName "127.0.0.1" -TargetPort $TargetPort)) {
        return $false
    }
    try {
        $resp = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 2 -ErrorAction Stop
        return ($resp.StatusCode -ge 200 -and $resp.StatusCode -lt 500)
    } catch {
        if ($_.Exception.Response) {
            return $true
        }
        return $false
    }
}

# 1. Si le port 3001 est deja actif, ouvrir simplement le navigateur et quitter
if (Test-TcpPortOpen -HostName "127.0.0.1" -TargetPort $Port) {
    Start-Process $AppUrl
    exit 0
}

# 2. Verifier que le dossier du projet est valide
$PackageJsonPath = Join-Path $AppDir "package.json"
if (-not (Test-Path -LiteralPath $PackageJsonPath)) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        [System.Windows.Forms.MessageBox]::Show(
            "Fichier package.json introuvable dans : $AppDir",
            "Our0b0r0s - Erreur de lancement"
        ) | Out-Null
    } catch {
        Write-Error "Fichier package.json introuvable dans : $AppDir"
    }
    exit 1
}

# 3. Initialiser .env.local et data/ si absents
$EnvLocalPath = Join-Path $AppDir ".env.local"
$EnvExamplePath = Join-Path $AppDir ".env.example"
if ((-not (Test-Path -LiteralPath $EnvLocalPath)) -and (Test-Path -LiteralPath $EnvExamplePath)) {
    Copy-Item -LiteralPath $EnvExamplePath -Destination $EnvLocalPath -Force
}

$DataDirPath = Join-Path $AppDir "data"
if (-not (Test-Path -LiteralPath $DataDirPath)) {
    New-Item -ItemType Directory -Path $DataDirPath -Force | Out-Null
}

# 4. Installer node_modules et compiler le build de production si absents
$NodeModulesPath = Join-Path $AppDir "node_modules"
$BuildIdPath = Join-Path $AppDir ".next\BUILD_ID"

Push-Location -LiteralPath $AppDir
try {
    if (-not (Test-Path -LiteralPath $NodeModulesPath)) {
        "[$(Get-Date -Format 's')] Installation initiale des dependances (npm install)..." | Out-File -LiteralPath $LogFile -Encoding UTF8
        & npm.cmd install *>> $LogFile
        if ($LASTEXITCODE -ne 0) {
            throw "Echec de 'npm install' (consultez $LogFile)."
        }
    }

    if (-not (Test-Path -LiteralPath $BuildIdPath)) {
        "[$(Get-Date -Format 's')] Compilation initiale Next.js (npm run build)..." | Out-File -LiteralPath $LogFile -Append -Encoding UTF8
        & npm.cmd run build *>> $LogFile
        if ($LASTEXITCODE -ne 0) {
            throw "Echec de 'npm run build' (consultez $LogFile)."
        }
    }
} finally {
    Pop-Location
}

# 5. Demarrer le serveur Next.js en arriere-plan (WindowStyle Hidden) avec journalisation dans our0b0r0s.log
Start-Process -FilePath "npm.cmd" `
    -ArgumentList @("run", "start") `
    -WorkingDirectory $AppDir `
    -WindowStyle Hidden `
    -RedirectStandardOutput $LogFile

# 6. Attendre que http://localhost:3001 reponde (max 30 secondes)
$MaxWaitMs = 30000
$ElapsedMs = 0
$StepMs = 300
while ($ElapsedMs -lt $MaxWaitMs) {
    if (Test-HttpReady -Url $AppUrl -TargetPort $Port) {
        break
    }
    Start-Sleep -Milliseconds $StepMs
    $ElapsedMs += $StepMs
}

# 7. Ouvrir http://localhost:3001 dans le navigateur par defaut
Start-Process $AppUrl
