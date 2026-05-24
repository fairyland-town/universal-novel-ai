@echo off
title AI Backend - Windows Deploy

set "PROJECT_DIR=C:\wwwroot\ai-backend"
set "VENV_DIR=%PROJECT_DIR%\venv"

echo.
echo ============================================
echo   AI Backend - Windows One-Click Deploy
echo ============================================
echo.

:: ============================================
::  STEP 1: Kill all stuck python.exe processes
:: ============================================
echo [1/6] Killing stale python.exe processes...
taskkill /f /im python.exe >nul 2>&1
echo [OK] Done.
echo.

:: ============================================
::  STEP 2: Verify Python 3.12
:: ============================================
echo [2/6] Verifying Python 3.12...
py -3.12 --version >nul 2>&1
if not %errorlevel% == 0 (
    echo [ERROR] Python 3.12 not found via 'py -3.12'.
    echo         Please install Python 3.12 from https://www.python.org/downloads/
    echo         Make sure to check "Add to PATH" during install.
    pause
    exit /b 1
)
for /f "tokens=*" %%v in ('py -3.12 --version 2^>^&1') do echo         %%v
echo [OK] Python 3.12 verified.
echo.

:: ============================================
::  STEP 3: Create clean virtual environment
:: ============================================
echo [3/6] Creating fresh virtual environment...
if exist "%VENV_DIR%" (
    echo         Removing old venv...
    rmdir /s /q "%VENV_DIR%" >nul 2>&1
)
py -3.12 -m venv "%VENV_DIR%"
if not %errorlevel% == 0 (
    echo [ERROR] Failed to create virtual environment.
    pause
    exit /b 1
)
echo [OK] Virtual environment created at %VENV_DIR%
echo.

:: ============================================
::  STEP 4: Install dependencies
:: ============================================
echo [4/6] Installing dependencies...
"%VENV_DIR%\Scripts\python.exe" -m pip install --upgrade pip -q
if not exist "%PROJECT_DIR%\requirements.txt" goto no_reqs
"%VENV_DIR%\Scripts\pip.exe" install -r "%PROJECT_DIR%\requirements.txt" -q
if not %errorlevel% == 0 (
    echo [ERROR] pip install failed. Check requirements.txt.
    pause
    exit /b 1
)
echo [OK] All packages installed.
goto after_reqs
:no_reqs
echo [WARN] requirements.txt not found, skipped.
:after_reqs
echo.

:: ============================================
::  STEP 5: Check .env config
:: ============================================
echo [5/6] Checking .env config...
if not exist "%PROJECT_DIR%\.env" (
    echo [WARN] .env not found. Create it at:
    echo         %PROJECT_DIR%\.env
    echo.
    echo         Required keys:
    echo           LLM_API_KEY=sk-your-key
    echo           LLM_BASE_URL=https://api.deepseek.com/v1
    echo           LLM_MODEL_NAME=deepseek-chat
    echo           LLM_MOCK=false
    echo           LLM_TIMEOUT=60
    echo           STORAGE_MODE=local
    echo           DEVICE_ID=server
    echo.
) else (
    echo [OK] .env found.
)
echo.

:: ============================================
::  STEP 6: Generate start_backend.bat
:: ============================================
echo [6/6] Generating start_backend.bat...

(
echo @echo off
echo title AI Backend - Port 8000
echo cd /d "%PROJECT_DIR%"
echo echo Starting uvicorn on http://0.0.0.0:8000 ...
echo "%VENV_DIR%\Scripts\python.exe" -m uvicorn api.main:app --host 0.0.0.0 --port 8000 --app-dir backend
echo pause
) > "%PROJECT_DIR%\start_backend.bat"

echo [OK] Created: %PROJECT_DIR%\start_backend.bat
echo.

echo ============================================
echo   Deploy Complete!
echo ============================================
echo.
echo   To start the server, run:
echo     %PROJECT_DIR%\start_backend.bat
echo.
echo   Or double-click start_backend.bat in the project folder.
echo.
pause
