@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"
title EtherStud4Kids - Install

echo.
echo  ==========================================
echo   EtherStud4Kids  ^|  Install
echo  ==========================================
echo.

:: ── Docker installiert? ────────────────────────────────────────────────────
docker --version >nul 2>&1
if not errorlevel 1 goto docker_installed

echo [!!] Docker nicht gefunden.
echo.

:: Winget verfuegbar?
winget --version >nul 2>&1
if errorlevel 1 goto no_winget

echo [..] Installiere Docker Desktop via winget...
winget install --id Docker.DockerDesktop -e --accept-source-agreements --accept-package-agreements
if errorlevel 1 (
    echo [ERR] Winget-Installation fehlgeschlagen.
    goto no_winget
)
echo [OK] Docker Desktop installiert.
echo.
echo  Bitte Docker Desktop starten, dann dieses Skript erneut ausfuehren.
pause & exit /b 0

:no_winget
echo [ERR] Docker nicht gefunden und winget nicht verfuegbar.
echo       Bitte Docker Desktop manuell installieren:
echo       https://www.docker.com/products/docker-desktop
start https://www.docker.com/products/docker-desktop
pause & exit /b 1

:docker_installed
echo [OK] Docker gefunden

:: ── Docker-Daemon lauft? ──────────────────────────────────────────────────
docker info >nul 2>&1
if not errorlevel 1 goto docker_ready

echo [!!] Docker nicht aktiv - starte Docker Desktop...
start "" "C:\Program Files\Docker\Docker\Docker Desktop.exe" 2>nul
if errorlevel 1 (
    :: Fallback: suche in anderen Pfaden
    for /f "delims=" %%P in ('where /r "%ProgramFiles%" "Docker Desktop.exe" 2^>nul') do (
        start "" "%%P" 2>nul
        goto wait_docker
    )
    for /f "delims=" %%P in ('where /r "%LocalAppData%\Programs" "Docker Desktop.exe" 2^>nul') do (
        start "" "%%P" 2>nul
        goto wait_docker
    )
)
:wait_docker
set /a WAIT=0
:wait_docker_loop
timeout /t 3 /nobreak >nul
docker info >nul 2>&1
if not errorlevel 1 goto docker_ready
set /a WAIT+=3
if !WAIT! geq 120 (
    echo [ERR] Docker hat nicht gestartet ^(2 Min. gewartet^).
    echo       Bitte Docker Desktop manuell starten, dann erneut versuchen.
    pause & exit /b 1
)
<nul set /p "=."
goto wait_docker_loop

:docker_ready
echo [OK] Docker-Daemon laeuft

:: ── Docker Compose verfuegbar? ────────────────────────────────────────────
docker compose version >nul 2>&1
if not errorlevel 1 goto compose_ok
echo [ERR] docker compose nicht verfuegbar.
echo       Bitte Docker Desktop auf die neueste Version aktualisieren.
pause & exit /b 1
:compose_ok
echo [OK] Docker Compose gefunden

:: ── .env anlegen ─────────────────────────────────────────────────────────
if exist .env goto env_ok
if not exist .env.example (
    echo [ERR] .env.example fehlt. Bitte Repository neu klonen.
    pause & exit /b 1
)
copy .env.example .env >nul
echo [OK] .env aus .env.example erstellt

:: Zufaellige Credentials generieren
for /f "delims=" %%A in ('powershell -NoProfile -Command "[System.BitConverter]::ToString([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(24)).Replace('-','').ToLower()"') do set "DB_PASS=%%A"
for /f "delims=" %%A in ('powershell -NoProfile -Command "[System.BitConverter]::ToString([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).Replace('-','').ToLower()"') do set "SECRET=%%A"

powershell -NoProfile -Command ^
  "$e = Get-Content '.env';" ^
  "$e = $e -replace '^DB_PASSWORD=.*',   'DB_PASSWORD=%DB_PASS%';" ^
  "$e = $e -replace '^DATABASE_URL=.*',  'DATABASE_URL=postgresql+asyncpg://etherstud:%DB_PASS%@db:5432/etherstud';" ^
  "$e = $e -replace '^SECRET_KEY=.*',    'SECRET_KEY=%SECRET%';" ^
  "$e | Set-Content '.env'"

echo [OK] Sichere Zugangsdaten automatisch generiert
goto env_done
:env_ok
echo [OK] .env vorhanden
:env_done

:: ── Images bauen ─────────────────────────────────────────────────────────
echo.
echo [..] Basis-Images laden...
docker compose pull --ignore-buildable 2>nul
echo [OK] Pull abgeschlossen (Fehler bei Build-Only-Images sind normal)

echo.
echo [..] Anwendungs-Images bauen...
docker compose build --no-cache
if errorlevel 1 (
    echo [ERR] Build fehlgeschlagen. Siehe Ausgabe oben.
    pause & exit /b 1
)
echo [OK] Build abgeschlossen

:: ── Datenbank + Schema ───────────────────────────────────────────────────
echo.
echo [..] Datenbank starten...
docker compose up -d db
timeout /t 5 /nobreak >nul

set /a TRIES=0
:wait_db
set /a TRIES+=1
if !TRIES! gtr 30 (
    echo [ERR] Datenbank nicht bereit. Logs: docker compose logs db
    docker compose down
    pause & exit /b 1
)
docker compose exec -T db pg_isready -U etherstud >nul 2>&1
if not errorlevel 1 goto db_ready
<nul set /p "=."
timeout /t 2 /nobreak >nul
goto wait_db
:db_ready
echo [OK] Datenbank bereit

echo.
echo [..] Backend starten (Schema initialisieren)...
docker compose up -d backend
timeout /t 5 /nobreak >nul

set /a TRIES=0
:wait_backend
set /a TRIES+=1
if !TRIES! gtr 30 (
    echo [ERR] Backend hat nicht gestartet. Logs: docker compose logs backend
    docker compose down
    pause & exit /b 1
)
docker compose logs backend 2>nul | findstr /c:"Application startup complete" >nul
if not errorlevel 1 goto backend_ok
<nul set /p "=."
timeout /t 2 /nobreak >nul
goto wait_backend
:backend_ok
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
endlocal
