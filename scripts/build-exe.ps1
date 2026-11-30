# ==============================================================================
# Our0b0r0s - Generation du lanceur Bureau Windows (.exe via ps2exe ou .lnk natif)
# ==============================================================================
param(
    [switch]$ForceBuild
)

$ErrorActionPreference = "Stop"

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$LaunchScript = Join-Path $ProjectRoot "launch.ps1"
$TempBuildScript = Join-Path $ProjectRoot ".build-launch.ps1"
$Port = 3001

$DesktopDir = [Environment]::GetFolderPath("Desktop")
$LocalExe = Join-Path $ProjectRoot "Our0b0r0s.exe"
$DesktopExe = Join-Path $DesktopDir "Our0b0r0s.exe"
$DesktopShortcut = Join-Path $DesktopDir "Our0b0r0s.lnk"
$LocalShortcut = Join-Path $ProjectRoot "Our0b0r0s.lnk"

$AppDataIconDir = if ($env:LOCALAPPDATA) {
    Join-Path $env:LOCALAPPDATA "Our0b0r0s"
} else {
    Join-Path ([System.IO.Path]::GetTempPath()) "Our0b0r0s"
}
$IconFile = Join-Path $AppDataIconDir "our0b0r0s.ico"

Write-Host "==============================================================" -ForegroundColor Cyan
Write-Host "  Our0b0r0s - Creation du lanceur Windows (Port $Port)        " -ForegroundColor Cyan
Write-Host "==============================================================" -ForegroundColor Cyan
Write-Host "Dossier du projet : $ProjectRoot"

if (-not (Test-Path -LiteralPath $LaunchScript)) {
    throw "Script introuvable : $LaunchScript"
}

# 1. Generer dynamiquement l'icone Our0b0r0s (.ico) pour l'exe ou le raccourci .lnk
try {
    if (-not (Test-Path -LiteralPath $AppDataIconDir)) {
        New-Item -ItemType Directory -Path $AppDataIconDir -Force | Out-Null
    }
    Add-Type -AssemblyName System.Drawing
    $size = 64
    $bmp = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.Clear([System.Drawing.Color]::Transparent)

    $bgBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 9, 9, 11))
    $g.FillEllipse($bgBrush, 2, 2, 60, 60)

    $ringPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(255, 16, 185, 129), 4.5)
    $g.DrawEllipse($ringPen, 6, 6, 52, 52)

    $innerPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(255, 52, 211, 153), 3.0)
    $g.DrawEllipse($innerPen, 18, 18, 28, 28)

    $whiteBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::White)
    $g.FillEllipse($whiteBrush, 27, 27, 10, 10)
    $g.Dispose()

    $pngStream = New-Object System.IO.MemoryStream
    $bmp.Save($pngStream, [System.Drawing.Imaging.ImageFormat]::Png)
    $pngBytes = $pngStream.ToArray()
    $pngStream.Dispose()
    $bmp.Dispose()

    $icoStream = New-Object System.IO.FileStream($IconFile, [System.IO.FileMode]::Create)
    $bw = New-Object System.IO.BinaryWriter($icoStream)
    $bw.Write([UInt16]0)
    $bw.Write([UInt16]1)
    $bw.Write([UInt16]1)
    $bw.Write([Byte]$size)
    $bw.Write([Byte]$size)
    $bw.Write([Byte]0)
    $bw.Write([Byte]0)
    $bw.Write([UInt16]1)
    $bw.Write([UInt16]32)
    $bw.Write([UInt32]$pngBytes.Length)
    $bw.Write([UInt32]22)
    $bw.Write($pngBytes)
    $bw.Close()
    $icoStream.Close()
} catch {
    Write-Host "  [Info] Generation de l'icone personnalisee ignoree : $($_.Exception.Message)" -ForegroundColor DarkGray
}

# 2. Verifier que le build de production Next.js existe (ou le compiler si ForceBuild est actif)
$BuildIdFile = Join-Path $ProjectRoot ".next\BUILD_ID"
if ($ForceBuild -or (-not (Test-Path -LiteralPath $BuildIdFile))) {
    Write-Host "Compilation du build de production Next.js ('npm run build')..." -ForegroundColor Cyan
    Push-Location -LiteralPath $ProjectRoot
    try {
        & npm.cmd run build
        if ($LASTEXITCODE -ne 0) {
            throw "Echec de 'npm run build' (code $LASTEXITCODE)."
        }
    } finally {
        Pop-Location
    }
}

function New-NativeShortcutFallback {
    param(
        [string]$ShortcutPath,
        [string]$TargetLaunchScript,
        [string]$WorkDir,
        [string]$OptionalIconPath
    )
    $wsh = New-Object -ComObject WScript.Shell
    $shortcut = $wsh.CreateShortcut($ShortcutPath)
    $shortcut.TargetPath = "powershell.exe"
    $shortcut.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$TargetLaunchScript`""
    $shortcut.WorkingDirectory = $WorkDir
    $shortcut.WindowStyle = 7
    $shortcut.Description = "Lancer Our0b0r0s (http://localhost:3001)"
    if ($OptionalIconPath -and (Test-Path -LiteralPath $OptionalIconPath)) {
        $shortcut.IconLocation = "$OptionalIconPath,0"
    }
    $shortcut.Save()
}

$CreatedArtifacts = @()
$ExeCompiled = $false

# 3. Tentative de compilation .exe autonome via ps2exe avec fichier temporaire .build-launch.ps1
try {
    $ps2exeAvailable = [bool](Get-Module -ListAvailable -Name ps2exe -ErrorAction SilentlyContinue)
    if (-not $ps2exeAvailable) {
        Write-Host "Verification / installation du module PowerShell 'ps2exe' (portee utilisateur)..." -ForegroundColor Yellow
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        Install-PackageProvider -Name NuGet -MinimumVersion 2.8.5.201 -Force -Scope CurrentUser -ErrorAction SilentlyContinue | Out-Null
        Install-Module -Name ps2exe -Scope CurrentUser -Force -AllowClobber -ErrorAction Stop
        $ps2exeAvailable = $true
    }

    if ($ps2exeAvailable) {
        Import-Module ps2exe -ErrorAction Stop

        # Generer .build-launch.ps1 injectant le chemin local actuel de l'utilisateur sans modifier launch.ps1
        $escapedRootSingleQuote = $ProjectRoot.Replace("'", "''")
        $rawLaunchContent = Get-Content -LiteralPath $LaunchScript -Raw -Encoding UTF8
        $injectedHeader = @(
            "# Fichier temporaire de compilation ps2exe - supprime automatiquement",
            "`$InjectedProjectRoot = '$escapedRootSingleQuote'"
        ) -join "`r`n"

        $patchedContent = $rawLaunchContent -replace [Regex]::Escape('(Get-Location).Path'), '(if (Test-Path (Join-Path $InjectedProjectRoot "package.json")) { $InjectedProjectRoot } else { (Get-Location).Path })'
        $tempSource = $injectedHeader + "`r`n" + $patchedContent
        [System.IO.File]::WriteAllText($TempBuildScript, $tempSource, (New-Object System.Text.UTF8Encoding($true)))

        $ps2exeArgs = @{
            inputFile  = $TempBuildScript
            outputFile = $LocalExe
            noConsole  = $true
            title      = "Our0b0r0s"
            product    = "Our0b0r0s"
            version    = "1.0.0.0"
        }
        if (Test-Path -LiteralPath $IconFile) {
            $ps2exeArgs["iconFile"] = $IconFile
        }

        Write-Host "Compilation de Our0b0r0s.exe via ps2exe..." -ForegroundColor Cyan
        Invoke-ps2exe @ps2exeArgs | Out-Null

        if (-not (Test-Path -LiteralPath $LocalExe)) {
            throw "Le fichier Our0b0r0s.exe n'a pas ete produit par ps2exe."
        }

        $ExeCompiled = $true
        $CreatedArtifacts += $LocalExe

        # Copier Our0b0r0s.exe sur le Bureau Windows
        if ($DesktopDir -and (Test-Path -LiteralPath $DesktopDir)) {
            try {
                Copy-Item -LiteralPath $LocalExe -Destination $DesktopExe -Force -ErrorAction Stop
                $CreatedArtifacts += $DesktopExe
                Write-Host "  [OK] Our0b0r0s.exe copie sur le Bureau : $DesktopExe" -ForegroundColor Green
            } catch {
                Write-Host "  [Avertissement] Copie de l'exe sur le Bureau refusee ($($_.Exception.Message)) -> creation d'un raccourci .lnk..." -ForegroundColor Yellow
                New-NativeShortcutFallback -ShortcutPath $DesktopShortcut -TargetLaunchScript $LaunchScript -WorkDir $ProjectRoot -OptionalIconPath $IconFile
                $CreatedArtifacts += $DesktopShortcut
            }
        }
    }
} catch {
    Write-Host "  [Info] Compilation .exe via ps2exe indisponible ($($_.Exception.Message))." -ForegroundColor Yellow
    Write-Host "  -> Activation automatique du fallback sans droits admin (raccourci natif Windows .lnk)..." -ForegroundColor Cyan
} finally {
    if (Test-Path -LiteralPath $TempBuildScript) {
        Remove-Item -LiteralPath $TempBuildScript -Force -ErrorAction SilentlyContinue
    }
}

# 4. Fallback automatique sans droits admin / sans ps2exe : creation du raccourci natif Our0b0r0s.lnk
if (-not $ExeCompiled) {
    try {
        New-NativeShortcutFallback -ShortcutPath $LocalShortcut -TargetLaunchScript $LaunchScript -WorkDir $ProjectRoot -OptionalIconPath $IconFile
        $CreatedArtifacts += $LocalShortcut
        Write-Host "  [OK] Raccourci local cree : $LocalShortcut" -ForegroundColor Green
    } catch {
        Write-Host "  [Avertissement] Impossible de creer le raccourci local : $($_.Exception.Message)" -ForegroundColor Yellow
    }

    if ($DesktopDir -and (Test-Path -LiteralPath $DesktopDir)) {
        try {
            New-NativeShortcutFallback -ShortcutPath $DesktopShortcut -TargetLaunchScript $LaunchScript -WorkDir $ProjectRoot -OptionalIconPath $IconFile
            $CreatedArtifacts += $DesktopShortcut
            Write-Host "  [OK] Raccourci Bureau cree : $DesktopShortcut" -ForegroundColor Green
        } catch {
            Write-Host "  [Avertissement] Impossible de creer le raccourci sur le Bureau : $($_.Exception.Message)" -ForegroundColor Yellow
        }
    }
}

Write-Host "==============================================================" -ForegroundColor Cyan
Write-Host "Lanceur Windows pret :" -ForegroundColor Green
foreach ($item in $CreatedArtifacts) {
    Write-Host "  -> $item" -ForegroundColor Green
}
Write-Host "==============================================================" -ForegroundColor Cyan
