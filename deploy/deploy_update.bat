@echo off
setlocal enabledelayedexpansion
chcp 65001 >nul
set PYTHONUTF8=1

title Universal Novel AI - Deploy Update

set "PROJECT_DIR=C:\wwwroot\ai-backend"
set "BACKEND_DIR=%PROJECT_DIR%\backend"
set "VENV_PYTHON=%PROJECT_DIR%\venv\Scripts\python.exe"
set "NGINX_DIR=C:\BtSoft\nginx"
set "FRONTEND_DST=C:\wwwroot\ai-frontend\dist"

echo.
echo ============================================
echo   Universal Novel AI - Deploy Update
echo ============================================
echo.

:: ============================================
::  STEP 1: Verify environment
:: ============================================
echo [1/5] Verifying environment...

if not exist "%VENV_PYTHON%" (
    echo [ERROR] Python venv not found: %VENV_PYTHON%
    echo         Run deploy_windows.bat first.
    pause
    exit /b 1
)

if not exist "%BACKEND_DIR%\migrate_workspace.py" (
    echo [ERROR] migrate_workspace.py not found.
    echo         Did you upload the new backend code?
    pause
    exit /b 1
)

if not exist "%FRONTEND_DST%\index.html" (
    echo [ERROR] Frontend dist not found: %FRONTEND_DST%
    echo         Upload frontend dist files to this path first.
    pause
    exit /b 1
)

echo [OK] Environment verified.
echo.

:: ============================================
::  STEP 2: Run data migration
:: ============================================
echo [2/5] Running data migration script...

cd /d "%BACKEND_DIR%"
set "PYTHONPATH=."
"%VENV_PYTHON%" migrate_workspace.py
if errorlevel 1 (
    echo [ERROR] Migration failed! Check output above.
    echo [WARN] Do NOT restart the backend until migration succeeds.
    pause
    exit /b 1
)
echo [OK] Migration completed.
echo.

:: ============================================
::  STEP 3: Verify frontend files
:: ============================================
echo [3/5] Verifying frontend files...

if not exist "%FRONTEND_DST%" (
    echo [ERROR] Frontend directory not found: %FRONTEND_DST%
    echo         Upload frontend dist files to this path first.
    pause
    exit /b 1
)

if not exist "%FRONTEND_DST%\index.html" (
    echo [ERROR] index.html not found in %FRONTEND_DST%
    echo         Upload frontend dist files to this path first.
    pause
    exit /b 1
)
echo [OK] Frontend files verified at %FRONTEND_DST%
echo.

:: ============================================
::  STEP 4: Restart backend
:: ============================================
echo [4/5] Restarting backend...

:: Kill process on port 8000
echo         Finding process on port 8000...
for /f "tokens=5" %%p in ('netstat -ano ^| findstr ":8000" ^| findstr "LISTENING"') do (
    set "OLD_PID=%%p"
)

if defined OLD_PID (
    echo         Killing PID !OLD_PID!...
    taskkill /PID !OLD_PID! /F >nul 2>&1
    timeout /t 2 >nul
    echo [OK] Old backend process killed.
) else (
    echo [OK] No existing backend process found.
)
echo.

:: Start new backend in a new window
echo         Starting new backend...
cd /d "%PROJECT_DIR%"
start "AI Backend - Port 8000" cmd /k "cd /d %PROJECT_DIR% && %VENV_PYTHON% -m uvicorn api.main:app --host 0.0.0.0 --port 8000 --app-dir backend"

:: Wait for backend to start
echo         Waiting for backend to start...
timeout /t 5 >nul

:: Verify backend is listening
netstat -ano | findstr ":8000" | findstr "LISTENING" >nul
if errorlevel 1 (
    echo [WARN] Backend may not have started. Check the backend window.
) else (
    echo [OK] Backend is running on port 8000.
)
echo.

:: ============================================
::  STEP 5: Restart Nginx
:: ============================================
echo [5/5] Restarting Nginx...

if not exist "%NGINX_DIR%\nginx.exe" (
    echo [WARN] Nginx not found at %NGINX_DIR%. Skipping.
    goto done
)

cd /d "%NGINX_DIR%"
nginx -s stop >nul 2>&1
timeout /t 2 >nul
start "" nginx.exe
echo [OK] Nginx restarted.
echo.

:done
echo ============================================
echo   Deploy Complete!
echo ============================================
echo.
echo   Backend:  http://127.0.0.1:8000
echo   Frontend: Check Nginx config for port
echo.
echo   Test with browser:
echo     1. Open the website
echo     2. Enter passkey "comet" to restore data
echo.
pause
