@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"
title EtherStud4Kids - Dev

echo.
echo  ==========================================
echo   EtherStud4Kids  ^|  Dev (Hot Reload)
echo  ==========================================
echo.

if not exist ".env" (
    echo [ERR] .env nicht gefunden. Bitte zuerst install.bat ausfuehren.
    pause & exit /b 1
)

docker info >nul 2>&1
if errorlevel 1 (
    echo [ERR] Docker laeuft nicht. Bitte Docker Desktop starten.
    pause & exit /b 1
)

echo [..] Backend-Image bauen (fuer --reload)...
docker compose -f docker-compose.dev.yml build backend
if errorlevel 1 (
    echo [ERR] Build fehlgeschlagen.
    pause & exit /b 1
)

echo.
echo [OK] Starte Dev-Stack...
echo      Frontend HMR: http://localhost:5173
echo      API:          http://localhost:8000
echo      Logs: Strg+C zum Beenden
echo.

docker compose -f docker-compose.dev.yml up
endlocal
