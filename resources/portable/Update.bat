@echo off
rem Updates ZE Browser from a downloaded ZIP while keeping the "data" folder (your accounts).
rem Usage: drag the new ZE-Browser-...-portable-win-x64.zip onto this file, or run it and choose the ZIP.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\update.ps1" -ZipPath "%~1"
echo.
pause
