@echo off
setlocal enabledelayedexpansion
title EtherStud4Kids - Start

echo.
echo  ==========================================
echo   EtherStud4Kids  ^|  Starting...
echo  ==========================================
echo.

:: --- Check Docker running ---
docker info >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Docker is not running. Please start Docker Desktop first.
    pause & exit /b 1
)
echo [OK] Docker running

:: --- Check .env ---
if not exist .env (
    echo [ERROR] .env not found. Run install.bat first.
    pause & exit /b 1
)
echo [OK] .env found

:: --- Start all services ---
echo.
echo [..] Starting all services...
docker compose up -d
if errorlevel 1 (
    echo [ERROR] Failed to start services.
    pause & exit /b 1
)

:: --- Wait for DB ---
echo [..] Waiting for database...
:wait_db
docker compose exec -T db pg_isready -U etherstud >nul 2>&1
if errorlevel 1 (
    timeout /t 2 /nobreak >nul
    goto wait_db
)
echo [OK] Database ready

:: --- Wait for backend ---
echo [..] Waiting for backend...
set /a tries=0
:wait_backend
set /a tries+=1
if !tries! gtr 30 (
    echo [ERROR] Backend did not start in time.
    echo         Run: docker compose logs backend
    pause & exit /b 1
)
curl -sf http://localhost:8000/health >nul 2>&1
if errorlevel 1 (
    timeout /t 2 /nobreak >nul
    goto wait_backend
)
echo [OK] Backend healthy (http://localhost:8000)

:: --- Wait for frontend ---
echo [..] Waiting for frontend...
set /a tries=0
:wait_frontend
set /a tries+=1
if !tries! gtr 30 (
    echo [ERROR] Frontend did not start in time.
    echo         Run: docker compose logs frontend
    pause & exit /b 1
)
curl -sf http://localhost:3000 >nul 2>&1
if errorlevel 1 (
    timeout /t 2 /nobreak >nul
    goto wait_frontend
)
echo [OK] Frontend ready (http://localhost:3000)

:: --- Show status ---
echo.
docker compose ps
echo.
echo  ==========================================
echo   All services running!
echo.
echo   App:     http://localhost:3000
echo   API:     http://localhost:8000
echo   API docs: http://localhost:8000/docs
echo  ==========================================
echo.
echo  Press any key to open the app in your browser...
pause >nul
start http://localhost:3000
