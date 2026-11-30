@echo off
chcp 65001 >nul
title Our0b0r0s - Arret du serveur (Port 3001)
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\stop.ps1"
pause
