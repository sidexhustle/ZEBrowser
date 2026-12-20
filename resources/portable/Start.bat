@echo off
rem Starts ZE Browser. Your accounts and settings are kept in the "data" folder next to this file.
if exist "%~dp0.ze-update-journal" goto recover
if exist "%~dp0.ze-update-lock" goto recover
:launch
start "" "%~dp0app\ZE Browser.exe" %*
exit /b
:recover
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\update.ps1" -Root "%~dp0." -RecoverOnly
if errorlevel 1 exit /b 1
goto launch
