@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"
title EtherStud4Kids - Install

echo.
echo  ==========================================
echo   EtherStud4Kids  ^|  Install
echo  ==========================================
echo.

:: --- Check Docker installed ---
docker --version >nul 2>&1
if errorlevel 1 (
    echo [ERR] Docker nicht gefunden. Bitte Docker Desktop installieren:
    echo       https://www.docker.com/products/docker-desktop
    pause & exit /b 1
)
echo [OK] Docker gefunden

:: --- Check / auto-start Docker daemon ---
docker info >nul 2>&1
if not errorlevel 1 goto docker_ready

echo [!!] Docker nicht aktiv - starte Docker Desktop...
start "" "C:\Program Files\Docker\Docker\Docker Desktop.exe"
set /a WAIT=0
:wait_docker
timeout /t 3 /nobreak >nul
docker info >nul 2>&1
if not errorlevel 1 goto docker_ready
set /a WAIT+=3
if !WAIT! geq 90 (
    echo [ERR] Docker hat nicht gestartet. Bitte Docker Desktop manuell starten.
    pause & exit /b 1
)
<nul set /p "=."
goto wait_docker
:docker_ready
echo [OK] Docker-Daemon laeuft

:: --- Check docker compose ---
docker compose version >nul 2>&1
if errorlevel 1 (
    echo [ERR] docker compose nicht verfuegbar. Bitte Docker Desktop aktualisieren.
    pause & exit /b 1
)
echo [OK] Docker Compose gefunden

:: --- .env setup ---
if exist .env goto env_ok
if not exist .env.example (
    echo [ERR] .env.example fehlt. Bitte Repository neu klonen.
    pause & exit /b 1
)
copy .env.example .env >nul
echo [OK] .env aus .env.example erstellt
echo.
echo  !! WICHTIG: .env anpassen bevor es weitergeht !!
echo     DB_PASSWORD, SECRET_KEY und VITE_API_URL / VITE_WS_URL
echo     auf die lokale IP oder Domain setzen.
echo.
echo  Oeffne .env in Notepad...
start notepad .env
echo.
pause
goto env_done
:env_ok
echo [OK] .env vorhanden
:env_done

:: --- Pull base images ---
echo.
echo [..] Basis-Images laden...
docker compose pull --ignore-buildable
echo [OK] Pull abgeschlossen

:: --- Build ---
echo.
echo [..] Anwendungs-Images bauen...
docker compose build --no-cache
if errorlevel 1 (
    echo [ERR] Build fehlgeschlagen. Siehe Ausgabe oben.
    pause & exit /b 1
)
echo [OK] Build abgeschlossen

:: --- Start DB for schema init ---
echo.
echo [..] Datenbank starten und Schema initialisieren...
docker compose up -d db
timeout /t 5 /nobreak >nul

:init_wait_db
docker compose exec -T db pg_isready -U etherstud >nul 2>&1
if errorlevel 1 (
    <nul set /p "=."
    timeout /t 2 /nobreak >nul
    goto init_wait_db
)
echo [OK] Datenbank bereit

docker compose up -d backend
timeout /t 5 /nobreak >nul

set /a TRIES=0
:init_wait_backend
set /a TRIES+=1
if !TRIES! gtr 30 (
    echo [ERR] Backend hat nicht gestartet. Logs: docker compose logs backend
    docker compose down
    pause & exit /b 1
)
docker compose logs backend 2>nul | findstr /c:"Application startup complete" >nul
if not errorlevel 1 goto init_backend_ok
<nul set /p "=."
timeout /t 2 /nobreak >nul
goto init_wait_backend
:init_backend_ok
echo [OK] Backend gestartet - Schema initialisiert

docker compose down
echo [OK] Dienste gestoppt

echo.
echo  ==========================================
echo   Installation abgeschlossen!
echo   start.bat ausfuehren um die App zu starten.
echo  ==========================================
echo.
pause
