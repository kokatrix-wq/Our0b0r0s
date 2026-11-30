# ==============================================================================
# Our0b0r0s - Script d'arret propre du serveur local (Port 3001 uniquement)
# ==============================================================================
$ErrorActionPreference = "SilentlyContinue"

$Port = 3001
$ProjectDir = if ($PSScriptRoot) {
    Split-Path -Parent $PSScriptRoot
} else {
    (Get-Location).Path
}
$stoppedPids = New-Object System.Collections.Generic.HashSet[int]

Write-Host "Recherche des processus Our0b0r0s actifs sur le port $Port..." -ForegroundColor Cyan

# 1. Identification directe par port TCP 3001 via Get-NetTCPConnection
$connections = Get-NetTCPConnection -LocalPort $Port -ErrorAction SilentlyContinue
if ($connections) {
    foreach ($conn in $connections) {
        $procId = [int]$conn.OwningProcess
        if ($procId -gt 4 -and -not $stoppedPids.Contains($procId)) {
            $proc = Get-Process -Id $procId -ErrorAction SilentlyContinue
            if ($proc) {
                Write-Host "  -> Arret du processus $($proc.ProcessName) (PID $procId) sur le port $Port" -ForegroundColor Yellow
                Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue
                [void]$stoppedPids.Add($procId)
            }
        }
    }
}

# 2. Fallback netstat si Get-NetTCPConnection n'a rien retourne
if ($stoppedPids.Count -eq 0) {
    $netstatLines = netstat -ano 2>$null | Select-String -Pattern ":$Port\s+.*LISTENING\s+(\d+)$"
    foreach ($matchInfo in $netstatLines) {
        if ($matchInfo.Matches.Count -gt 0) {
            $procId = [int]$matchInfo.Matches[0].Groups[1].Value
            if ($procId -gt 4 -and -not $stoppedPids.Contains($procId)) {
                $proc = Get-Process -Id $procId -ErrorAction SilentlyContinue
                if ($proc) {
                    Write-Host "  -> Arret du processus $($proc.ProcessName) (PID $procId) sur le port $Port" -ForegroundColor Yellow
                    Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue
                    [void]$stoppedPids.Add($procId)
                }
            }
        }
    }
}

# 3. Identification complementaire des processus parents node/cmd associes au projet local ou au port 3001
if ($ProjectDir) {
    $escapedDir = [Regex]::Escape($ProjectDir)
    $cimProcs = Get-CimInstance Win32_Process -Filter "Name = 'node.exe' OR Name = 'cmd.exe'" -ErrorAction SilentlyContinue
    if ($cimProcs) {
        foreach ($p in $cimProcs) {
            $cmdLine = [string]$p.CommandLine
            $procId = [int]$p.ProcessId
            if ($procId -gt 4 -and -not $stoppedPids.Contains($procId)) {
                if (($escapedDir -and ($cmdLine -match $escapedDir)) -or ($cmdLine -match "-p\s+$Port\b")) {
                    Write-Host "  -> Arret du processus associe $($p.Name) (PID $procId)" -ForegroundColor Yellow
                    Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue
                    [void]$stoppedPids.Add($procId)
                }
            }
        }
    }
}

if ($stoppedPids.Count -eq 0) {
    Write-Host "Aucun processus Our0b0r0s actif sur le port $Port." -ForegroundColor Green
} else {
    Write-Host "Our0b0r0s arrete proprement ($($stoppedPids.Count) processus termine(s)). Le port $Port est libere." -ForegroundColor Green
}
