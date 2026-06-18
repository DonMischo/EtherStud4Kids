@echo off
setlocal
cd /d "%~dp0"
title EtherStud4Kids - Stop

echo.
echo  ==========================================
echo   EtherStud4Kids  ^|  Stop
echo  ==========================================
echo.

docker compose down
if errorlevel 1 (
    echo [ERR] docker compose down fehlgeschlagen.
    pause & exit /b 1
)

echo.
echo [OK] Alle Container gestoppt.
echo.
endlocal
