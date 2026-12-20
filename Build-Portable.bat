@echo off
rem Builds the portable ZE Browser from this source folder (see scripts\build-portable.ps1).
rem   Build-Portable.bat          full build: checks, all tests, package, smoke test
rem   Build-Portable.bat -Quick   skip the end-to-end tests (faster)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\build-portable.ps1" %*
set EXITCODE=%ERRORLEVEL%
echo.
if not "%EXITCODE%"=="0" echo Build failed - see the messages above.
pause
exit /b %EXITCODE%
