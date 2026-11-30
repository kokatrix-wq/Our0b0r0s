@echo off
chcp 65001 >nul
title Our0b0r0s - Demarrage
start "" powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0launch.ps1"
