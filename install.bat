@echo off
setlocal enabledelayedexpansion
title EtherStud4Kids - Install

echo.
echo  ==========================================
echo   EtherStud4Kids  ^|  Install
echo  ==========================================
echo.

:: --- Check Docker ---
docker --version >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Docker not found. Please install Docker Desktop first.
    echo         https://www.docker.com/products/docker-desktop
    pause & exit /b 1
)
echo [OK] Docker found

:: --- Check Docker running ---
docker info >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Docker daemon is not running. Please start Docker Desktop.
    pause & exit /b 1
)
echo [OK] Docker daemon running

:: --- Check docker compose ---
docker compose version >nul 2>&1
if errorlevel 1 (
    echo [ERROR] docker compose not available. Please update Docker Desktop.
    pause & exit /b 1
)
echo [OK] Docker Compose found

:: --- .env setup ---
if not exist .env (
    if not exist .env.example (
        echo [ERROR] .env.example missing. Please re-clone the repository.
        pause & exit /b 1
    )
    copy .env.example .env >nul
    echo [OK] Created .env from .env.example

    echo.
    echo  !! IMPORTANT: Edit .env before continuing !!
    echo     Set DB_PASSWORD, SECRET_KEY, and VITE_API_URL / VITE_WS_URL
    echo     to your local IP or domain name.
    echo.
    echo  Opening .env in Notepad...
    start notepad .env
    echo.
    pause
) else (
    echo [OK] .env already exists
)

:: --- Pull base images ---
echo.
echo [..] Pulling base images (this may take a few minutes)...
docker compose pull --ignore-buildable
if errorlevel 1 (
    echo [WARN] Some images could not be pulled (may be build-only). Continuing.
)

:: --- Build images ---
echo.
echo [..] Building application images...
docker compose build --no-cache
if errorlevel 1 (
    echo [ERROR] Build failed. Check output above.
    pause & exit /b 1
)
echo [OK] Build complete

:: --- Start once to initialise DB ---
echo.
echo [..] Starting services to initialise database...
docker compose up -d db
timeout /t 5 /nobreak >nul

:wait_db
docker compose exec db pg_isready -U etherstud >nul 2>&1
if errorlevel 1 (
    echo [..] Waiting for database...
    timeout /t 2 /nobreak >nul
    goto wait_db
)
echo [OK] Database ready

docker compose up -d backend
timeout /t 5 /nobreak >nul

:wait_backend
curl -sf http://localhost:8000/health >nul 2>&1
if errorlevel 1 (
    echo [..] Waiting for backend...
    timeout /t 2 /nobreak >nul
    goto wait_backend
)
echo [OK] Backend healthy

docker compose down
echo [OK] Services stopped after init

echo.
echo  ==========================================
echo   Installation complete!
echo   Run start.bat to launch the application.
echo  ==========================================
echo.
pause
