@echo off
chcp 65001 >nul
title Our0b0r0s - Installation Automatique
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\install-windows.ps1"
pause
