# ==============================================================================
# Our0b0r0s - Generateur d'archives de Release portables (.zip Windows & macOS/Linux)
# ==============================================================================
$ErrorActionPreference = "Stop"

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$Version = "1.0.0"
$ProjectRoot = Split-Path -Parent $PSScriptRoot
$ReleasesDir = Join-Path $ProjectRoot "releases"

$WinZipName = "Our0b0r0s-v$Version-windows-kit.zip"
$UnixZipName = "Our0b0r0s-v$Version-mac-linux-kit.zip"
$WinZipPath = Join-Path $ReleasesDir $WinZipName
$UnixZipPath = Join-Path $ReleasesDir $UnixZipName
$SumsPath = Join-Path $ReleasesDir "SHA256SUMS.txt"

$TempBaseDir = Join-Path ([System.IO.Path]::GetTempPath()) ("our0b0r0s-release-" + [Guid]::NewGuid().ToString("N"))
$StagingRoot = Join-Path $TempBaseDir "Our0b0r0s"

function Copy-DirectoryClean {
    param(
        [Parameter(Mandatory = $true)][string]$SourceDir,
        [Parameter(Mandatory = $true)][string]$DestDir
    )
    if (-not [System.IO.Directory]::Exists($SourceDir)) {
        return
    }
    [void][System.IO.Directory]::CreateDirectory($DestDir)

    foreach ($filePath in [System.IO.Directory]::GetFiles($SourceDir)) {
        $fileName = [System.IO.Path]::GetFileName($filePath)
        $ext = [System.IO.Path]::GetExtension($filePath).ToLowerInvariant()
        if ($fileName -in @(".DS_Store", "Thumbs.db") -or $ext -in @(".exe", ".log", ".tsbuildinfo", ".lnk")) {
            continue
        }
        $targetFile = Join-Path $DestDir $fileName
        if ($ext -eq ".sh") {
            # Garantir les fins de lignes Unix LF sans BOM UTF-8
            $rawText = [System.IO.File]::ReadAllText($filePath, [System.Text.Encoding]::UTF8)
            $lfText = $rawText.Replace("`r`n", "`n").Replace("`r", "`n")
            [System.IO.File]::WriteAllText($targetFile, $lfText, (New-Object System.Text.UTF8Encoding($false)))
        } else {
            [System.IO.File]::Copy($filePath, $targetFile, $true)
        }
    }

    foreach ($subDir in [System.IO.Directory]::GetDirectories($SourceDir)) {
        $dirName = [System.IO.Path]::GetFileName($subDir)
        if ($dirName -in @("node_modules", ".next", ".git")) {
            continue
        }
        Copy-DirectoryClean -SourceDir $subDir -DestDir (Join-Path $DestDir $dirName)
    }
}

function Assert-StagingIsClean {
    param([Parameter(Mandatory = $true)][string]$StageDir)

    $violations = @()

    $forbiddenDirs = @(
        (Join-Path $StageDir "node_modules"),
        (Join-Path $StageDir ".next"),
        (Join-Path $StageDir ".git"),
        (Join-Path $StageDir "data\profiles")
    )
    foreach ($d in $forbiddenDirs) {
        if ([System.IO.Directory]::Exists($d)) {
            $violations += "Dossier interdit present dans le staging : $d"
        }
    }

    $envLocal = Join-Path $StageDir ".env.local"
    if ([System.IO.File]::Exists($envLocal)) {
        $violations += "Fichier sensible interdit present : .env.local"
    }

    $dataDir = Join-Path $StageDir "data"
    if ([System.IO.Directory]::Exists($dataDir)) {
        foreach ($dataFile in [System.IO.Directory]::GetFiles($dataDir, "*", [System.IO.SearchOption]::AllDirectories)) {
            $name = [System.IO.Path]::GetFileName($dataFile)
            if ($name -like "*.json") {
                $violations += "Fichier de donnees utilisateur interdit present : data/$name"
            }
            if ($name -ne ".gitkeep") {
                $violations += "Fichier inattendu dans data/ : data/$name"
            }
        }
    }

    $allStagedFiles = [System.IO.Directory]::GetFiles($StageDir, "*", [System.IO.SearchOption]::AllDirectories)
    foreach ($f in $allStagedFiles) {
        $name = [System.IO.Path]::GetFileName($f)
        $ext = [System.IO.Path]::GetExtension($f).ToLowerInvariant()
        if ($name -eq ".env.local" -or $name -like ".env.*.local") {
            $violations += "Fichier d'environnement local interdit : $f"
        }
        if ($ext -in @(".exe", ".log", ".tsbuildinfo")) {
            $violations += "Extension de fichier interdite ($ext) : $f"
        }
    }

    if ($violations.Count -gt 0) {
        Write-Host ""
        Write-Host "[ERREUR CRITIQUE DE SECURITE] Abandon du packaging :" -ForegroundColor Red
        foreach ($v in $violations) {
            Write-Host "  - $v" -ForegroundColor Red
        }
        exit 1
    }
}

function New-PortableZipFromStage {
    param(
        [Parameter(Mandatory = $true)][string]$StageParentDir,
        [Parameter(Mandatory = $true)][string]$RootFolderName,
        [Parameter(Mandatory = $true)][string]$DestinationZipPath,
        [Parameter(Mandatory = $true)][ValidateSet("windows", "unix")][string]$TargetPlatform
    )

    if ([System.IO.File]::Exists($DestinationZipPath)) {
        [System.IO.File]::Delete($DestinationZipPath)
    }

    $stageFolder = Join-Path $StageParentDir $RootFolderName
    $allFiles = [System.IO.Directory]::GetFiles($stageFolder, "*", [System.IO.SearchOption]::AllDirectories) | Sort-Object

    $zipStream = New-Object System.IO.FileStream($DestinationZipPath, [System.IO.FileMode]::Create)
    $archive = New-Object System.IO.Compression.ZipArchive($zipStream, [System.IO.Compression.ZipArchiveMode]::Create, $false)
    try {
        foreach ($fullPath in $allFiles) {
            $relFromStage = $fullPath.Substring($stageFolder.Length).TrimStart('\', '/')
            $relPosix = $relFromStage.Replace('\', '/')
            $ext = [System.IO.Path]::GetExtension($fullPath).ToLowerInvariant()

            if ($TargetPlatform -eq "unix") {
                # Kit macOS / Linux : sans les .bat ni les scripts PowerShell Windows
                if ($ext -eq ".bat" -or $ext -eq ".ps1") {
                    continue
                }
            }

            $entryName = "$RootFolderName/$relPosix"
            $entry = [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
                $archive,
                $fullPath,
                $entryName,
                [System.IO.Compression.CompressionLevel]::Optimal
            )

            # Positionner les permissions Unix (0755 pour .sh, 0644 pour le reste)
            try {
                if ($ext -eq ".sh") {
                    $entry.ExternalAttributes = (0x81ED -shl 16)
                } else {
                    $entry.ExternalAttributes = (0x81A4 -shl 16)
                }
            } catch {}
        }
    } finally {
        $archive.Dispose()
        $zipStream.Dispose()
    }
}

function Assert-And-DisplayZipEntries {
    param([Parameter(Mandatory = $true)][string]$ZipPath)

    $zipFileName = [System.IO.Path]::GetFileName($ZipPath)
    Write-Host ""
    Write-Host "Inspection de l'archive : $zipFileName" -ForegroundColor Cyan

    $archive = [System.IO.Compression.ZipFile]::OpenRead($ZipPath)
    try {
        $entryNames = @()
        $violations = @()

        foreach ($entry in $archive.Entries) {
            $fullName = $entry.FullName
            $entryNames += $fullName
            $leaf = [System.IO.Path]::GetFileName($fullName)
            $ext = [System.IO.Path]::GetExtension($fullName).ToLowerInvariant()

            if ($leaf -in @(".env.local", "settings.json", "prospects.json", "tours.json")) {
                $violations += "Entree interdite detectee dans $zipFileName : $fullName"
            }
            if ($ext -in @(".exe", ".log", ".tsbuildinfo")) {
                $violations += "Extension interdite ($ext) detectee dans $zipFileName : $fullName"
            }
            if ($fullName -match "(^|/|\\)(node_modules|\.next|\.git)(/|\\|$)" -or $fullName -match "(^|/|\\)data(/|\\)profiles(/|\\|$)") {
                $violations += "Repertoire interdit detecte dans $zipFileName : $fullName"
            }

            # Verification LF stricte sur les scripts .sh dans l'archive
            if ($ext -eq ".sh") {
                $stream = $entry.Open()
                $ms = New-Object System.IO.MemoryStream
                $stream.CopyTo($ms)
                $stream.Dispose()
                $bytes = $ms.ToArray()
                $ms.Dispose()
                if ($bytes -contains [byte]13) {
                    $violations += "Fins de lignes CRLF detectees dans le script Unix : $fullName"
                }
                if ($bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF) {
                    $violations += "BOM UTF-8 interdit detecte dans le script Unix : $fullName"
                }
            }
        }

        if ($violations.Count -gt 0) {
            Write-Host "[ECHEC VERIFICATION ZIP]" -ForegroundColor Red
            foreach ($v in $violations) {
                Write-Host "  - $v" -ForegroundColor Red
            }
            exit 1
        }

        Write-Host "  [OK] Aucune donnee privee, cle API, binaire .exe ou node_modules detecte ($($entryNames.Count) fichiers)." -ForegroundColor Green
        foreach ($n in ($entryNames | Sort-Object)) {
            Write-Host "    $n" -ForegroundColor Gray
        }
    } finally {
        $archive.Dispose()
    }
}

Write-Host "==============================================================" -ForegroundColor Cyan
Write-Host "  Our0b0r0s v$Version - Generation des kits de Release (.zip) " -ForegroundColor Cyan
Write-Host "==============================================================" -ForegroundColor Cyan

# 1. Preparer le dossier releases/ sans supprimer RELEASE_NOTES_v1.0.0.md
if (-not [System.IO.Directory]::Exists($ReleasesDir)) {
    [void][System.IO.Directory]::CreateDirectory($ReleasesDir)
} else {
    Get-ChildItem -LiteralPath $ReleasesDir -Filter "*.zip" -File -ErrorAction SilentlyContinue | ForEach-Object {
        Remove-Item -LiteralPath $_.FullName -Force
    }
    if ([System.IO.File]::Exists($SumsPath)) {
        [System.IO.File]::Delete($SumsPath)
    }
}

try {
    # 2. Assembler le dossier de staging propre Our0b0r0s/ dans Temp
    [void][System.IO.Directory]::CreateDirectory($StagingRoot)

    $sourceDirs = @("app", "components", "lib", "types", "scripts", "public")
    foreach ($dirName in $sourceDirs) {
        $srcDir = Join-Path $ProjectRoot $dirName
        if ([System.IO.Directory]::Exists($srcDir)) {
            Copy-DirectoryClean -SourceDir $srcDir -DestDir (Join-Path $StagingRoot $dirName)
        }
    }

    $rootFiles = @(
        "package.json",
        "package-lock.json",
        "tsconfig.json",
        "next.config.mjs",
        "postcss.config.mjs",
        "tailwind.config.ts",
        ".eslintrc.json",
        ".gitignore",
        ".env.example",
        "README.md",
        "LICENSE",
        "launch.ps1",
        "1-INSTALLER.bat",
        "2-LANCER.bat",
        "3-ARRETER.bat"
    )
    foreach ($fileName in $rootFiles) {
        $srcFile = Join-Path $ProjectRoot $fileName
        if ([System.IO.File]::Exists($srcFile)) {
            [System.IO.File]::Copy($srcFile, (Join-Path $StagingRoot $fileName), $true)
        }
    }

    # Dossier data/ vide avec uniquement data/.gitkeep
    $stageDataDir = Join-Path $StagingRoot "data"
    [void][System.IO.Directory]::CreateDirectory($stageDataDir)
    [System.IO.File]::WriteAllText((Join-Path $stageDataDir ".gitkeep"), "", (New-Object System.Text.UTF8Encoding($false)))

    # 3. Verification stricte des exclusions sur le staging
    Assert-StagingIsClean -StageDir $StagingRoot
    Write-Host "[OK] Dossier de staging verifie et conforme aux regles de securite." -ForegroundColor Green

    # 4. Generer les 2 archives .zip
    Write-Host "Generation de $WinZipName..." -ForegroundColor Cyan
    New-PortableZipFromStage -StageParentDir $TempBaseDir -RootFolderName "Our0b0r0s" -DestinationZipPath $WinZipPath -TargetPlatform "windows"

    Write-Host "Generation de $UnixZipName..." -ForegroundColor Cyan
    New-PortableZipFromStage -StageParentDir $TempBaseDir -RootFolderName "Our0b0r0s" -DestinationZipPath $UnixZipPath -TargetPlatform "unix"

    # 5. Generer releases/SHA256SUMS.txt avec empreintes SHA-256 et tailles en Ko
    $sumLines = @(
        "# Our0b0r0s v$Version - Empreintes SHA-256 des archives de distribution",
        "# Genere le $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')",
        ""
    )
    foreach ($zipPath in @($WinZipPath, $UnixZipPath)) {
        $hash = (Get-FileHash -LiteralPath $zipPath -Algorithm SHA256).Hash.ToLowerInvariant()
        $fileInfo = Get-Item -LiteralPath $zipPath
        $sizeKb = [Math]::Round($fileInfo.Length / 1KB, 2)
        $name = $fileInfo.Name
        $sumLines += "$hash  $name  ($sizeKb Ko)"
    }
    [System.IO.File]::WriteAllText($SumsPath, ($sumLines -join "`n") + "`n", (New-Object System.Text.UTF8Encoding($false)))
    Write-Host "[OK] Fichier d'empreintes genere : $SumsPath" -ForegroundColor Green

    # 6. Inspecter automatiquement le contenu des deux archives .zip
    Assert-And-DisplayZipEntries -ZipPath $WinZipPath
    Assert-And-DisplayZipEntries -ZipPath $UnixZipPath

    Write-Host ""
    Write-Host "==============================================================" -ForegroundColor Green
    Write-Host "  Packaging Release Our0b0r0s v$Version termine avec succes ! " -ForegroundColor Green
    Write-Host "==============================================================" -ForegroundColor Green
    Get-Content -LiteralPath $SumsPath | ForEach-Object { Write-Host "  $_" -ForegroundColor White }
} finally {
    if ([System.IO.Directory]::Exists($TempBaseDir)) {
        [System.IO.Directory]::Delete($TempBaseDir, $true)
    }
}
