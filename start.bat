@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"
title EtherStud4Kids - Start

echo.
echo  ==========================================
echo   EtherStud4Kids  ^|  Starting...
echo  ==========================================
echo.

:: --- Check .env ---
if not exist ".env" (
    echo    [ERR] .env nicht gefunden. Bitte zuerst install.bat ausfuehren.
    pause & exit /b 1
)
echo    [OK] .env found

:: --- Read ports from .env (defaults: 3000 / 8000) ---
set "FRONTEND_PORT=3000"
set "BACKEND_PORT=8000"
for /f "tokens=2 delims==" %%A in ('findstr /b "FRONTEND_PORT=" .env 2^>nul') do set "FRONTEND_PORT=%%A"
for /f "tokens=2 delims==" %%A in ('findstr /b "BACKEND_PORT=" .env 2^>nul') do set "BACKEND_PORT=%%A"

:: --- Docker check / auto-start ---
echo    [..] Docker pruefen...
docker info >nul 2>&1
if errorlevel 1 (
    echo    [!!] Docker nicht aktiv - starte Docker Desktop...
    start "" "C:\Program Files\Docker\Docker\Docker Desktop.exe"
    set /a WAIT=0
    :wait_docker
    timeout /t 3 /nobreak >nul
    docker info >nul 2>&1
    if not errorlevel 1 goto docker_ready
    set /a WAIT+=3
    if !WAIT! geq 90 (
        echo    [ERR] Docker hat nicht gestartet. Bitte Docker Desktop manuell starten.
        pause & exit /b 1
    )
    <nul set /p "=."
    goto wait_docker
    :docker_ready
    echo.
)
echo    [OK] Docker laeuft

:: --- Check images exist ---
echo.
echo    [..] Images pruefen...
set "IMG_COUNT=0"
for /f %%A in ('docker compose images -q 2^>nul') do set /a IMG_COUNT+=1
if %IMG_COUNT% lss 2 (
    echo    [ERR] Docker-Images fehlen ^(%IMG_COUNT% gefunden^). Bitte zuerst install.bat ausfuehren.
    pause & exit /b 1
)
echo    [OK] Images vorhanden ^(%IMG_COUNT%^)

:: --- Start containers ---
echo.
echo    [..] Container starten...
set "RUNNING=0"
for /f %%A in ('docker compose ps --status running -q 2^>nul') do set /a RUNNING+=1
if %RUNNING% geq 3 (
    echo    [OK] Alle Container laufen bereits
) else (
    docker compose up -d
    if errorlevel 1 (
        echo    [ERR] docker compose up fehlgeschlagen.
        pause & exit /b 1
    )
    echo    [OK] Container gestartet
)

:: --- Wait for DB ---
echo.
echo    [..] Datenbank pruefen...
set /a TRIES=0
:check_db
timeout /t 2 /nobreak >nul
set /a TRIES+=1
set "HEALTH="
for /f "tokens=*" %%A in ('docker compose ps --format "{{.Health}}" db 2^>nul') do set "HEALTH=%%A"
if "!HEALTH!"=="healthy" goto db_ok
if %TRIES% geq 20 (
    echo    [!!] Datenbank-Health-Check schlug fehl. Logs: docker compose logs db
    goto db_done
)
<nul set /p "=."
goto check_db
:db_ok
echo    [OK] Datenbank gesund
:db_done

:: --- Wait for backend ---
echo.
echo    [..] Backend pruefen...
set /a TRIES=0
:check_backend
timeout /t 3 /nobreak >nul
set /a TRIES+=1
docker compose logs backend 2>nul | findstr /c:"Application startup complete" >nul
if not errorlevel 1 goto backend_ok
if %TRIES% geq 30 (
    echo    [!!] Backend antwortet noch nicht. Logs: docker compose logs backend
    goto backend_done
)
<nul set /p "=."
goto check_backend
:backend_ok
echo    [OK] Backend bereit ^(http://localhost:%BACKEND_PORT%^)
:backend_done

:: --- Wait for frontend ---
echo.
echo    [..] Frontend pruefen...
set /a TRIES=0
:check_frontend
timeout /t 2 /nobreak >nul
set /a TRIES+=1
curl -s --max-time 2 "http://localhost:%FRONTEND_PORT%" -o nul >nul 2>&1
if not errorlevel 1 goto frontend_ok
if %TRIES% geq 20 (
    echo    [!!] Frontend nicht erreichbar. Logs: docker compose logs frontend
    goto frontend_done
)
<nul set /p "=."
goto check_frontend
:frontend_ok
echo    [OK] Frontend erreichbar ^(http://localhost:%FRONTEND_PORT%^)
:frontend_done

echo.
echo  ==========================================
echo   Fertig!
echo.
echo   App:      http://localhost:%FRONTEND_PORT%
echo   API:      http://localhost:%BACKEND_PORT%
echo   API-Docs: http://localhost:%BACKEND_PORT%/docs
echo.
echo   Logs:     docker compose logs -f
echo   Stoppen:  docker compose down
echo  ==========================================
echo.

start http://localhost:%FRONTEND_PORT%
endlocal
