@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"
title EtherStud4Kids - Start

echo.
echo  ==========================================
echo   EtherStud4Kids  ^|  Start
echo  ==========================================
echo.

:: --- Check .env ---
if not exist ".env" (
    echo [ERR] .env nicht gefunden. Bitte zuerst install.bat ausfuehren.
    pause & exit /b 1
)
echo [OK] .env gefunden

:: --- Read ports from .env (defaults) ---
set "FRONTEND_PORT=1337"
set "BACKEND_PORT=8000"
for /f "tokens=2 delims==" %%A in ('findstr /b "FRONTEND_PORT=" .env 2^>nul') do set "FRONTEND_PORT=%%A"
for /f "tokens=2 delims==" %%A in ('findstr /b "BACKEND_PORT=" .env 2^>nul') do set "BACKEND_PORT=%%A"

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
echo [OK] Docker laeuft

:: --- Check images exist ---
echo.
set "IMG_COUNT=0"
for /f %%A in ('docker image ls --format "{{.Repository}}" 2^>nul') do (
    echo %%A | findstr /i "etherstud4kids" >nul 2>&1
    if not errorlevel 1 set /a IMG_COUNT+=1
)
if %IMG_COUNT% lss 2 (
    echo [ERR] Docker-Images fehlen ^(%IMG_COUNT% gefunden^). Bitte zuerst install.bat ausfuehren.
    pause & exit /b 1
)
echo [OK] Images vorhanden ^(%IMG_COUNT%^)

:: --- Build images ---
echo.
echo [..] Images bauen...
docker compose build
if errorlevel 1 (
    echo [ERR] Build fehlgeschlagen. Siehe Ausgabe oben.
    pause & exit /b 1
)
echo [OK] Build abgeschlossen

:: --- Start containers ---
echo.
echo [..] Container starten...
docker compose up -d
if errorlevel 1 (
    echo [ERR] docker compose up fehlgeschlagen.
    pause & exit /b 1
)
echo [OK] Container gestartet

:: --- Wait for DB ---
:check_db
echo.
echo [..] Datenbank pruefen...
set /a TRIES=0
:wait_db
set /a TRIES+=1
if !TRIES! gtr 20 (
    echo [!!] Datenbank-Check schlug fehl. Logs: docker compose logs db
    goto db_done
)
set "HEALTH="
for /f "tokens=*" %%A in ('docker compose ps --format "{{.Health}}" db 2^>nul') do set "HEALTH=%%A"
if "!HEALTH!"=="healthy" goto db_ok
<nul set /p "=."
timeout /t 2 /nobreak >nul
goto wait_db
:db_ok
echo [OK] Datenbank gesund
:db_done

:: --- Wait for backend ---
echo.
echo [..] Backend pruefen...
set /a TRIES=0
:wait_backend
set /a TRIES+=1
if !TRIES! gtr 30 (
    echo [!!] Backend antwortet nicht. Logs: docker compose logs backend
    goto backend_done
)
docker compose logs backend 2>nul | findstr /c:"Application startup complete" >nul
if not errorlevel 1 goto backend_ok
<nul set /p "=."
timeout /t 3 /nobreak >nul
goto wait_backend
:backend_ok
echo [OK] Backend bereit ^(http://localhost:%BACKEND_PORT%^)
:backend_done

:: --- Wait for frontend ---
echo.
echo [..] Frontend pruefen...
set /a TRIES=0
:wait_frontend
set /a TRIES+=1
if !TRIES! gtr 20 (
    echo [!!] Frontend nicht erreichbar. Logs: docker compose logs frontend
    goto frontend_done
)
curl -s --max-time 2 "http://localhost:%FRONTEND_PORT%" -o nul >nul 2>&1
if not errorlevel 1 goto frontend_ok
<nul set /p "=."
timeout /t 2 /nobreak >nul
goto wait_frontend
:frontend_ok
echo [OK] Frontend erreichbar ^(http://localhost:%FRONTEND_PORT%^)
:frontend_done

:: ── LAN-IP ermitteln ──────────────────────────────────────────────────────
set "LAN_IP="
for /f "delims=" %%A in ('powershell -NoProfile -Command "(Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.*' } | Select-Object -First 1).IPAddress" 2^>nul') do set "LAN_IP=%%A"

echo.
echo  ==========================================
echo   Fertig!
echo.
echo   App:      http://localhost:%FRONTEND_PORT%
if defined LAN_IP echo   LAN:      http://%LAN_IP%:%FRONTEND_PORT%
echo   API:      http://localhost:%BACKEND_PORT%
echo   API-Docs: http://localhost:%BACKEND_PORT%/docs
echo.
echo   Logs:     docker compose logs -f
echo   Stoppen:  docker compose down
echo  ==========================================
echo.

start http://localhost:%FRONTEND_PORT%
endlocal
