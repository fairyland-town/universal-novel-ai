@echo off
chcp 65001 >nul
echo ========================================
echo   前端部署脚本
echo ========================================
echo.

:: 设置目录
set FRONTEND_DIST=D:\desktop\version\frontend\dist
set DEPLOY_DIR=C:\wwwroot\ai-frontend\dist

:: 检查前端文件是否存在
if not exist "%FRONTEND_DIST%\index.html" (
    echo [错误] 前端文件不存在: %FRONTEND_DIST%
    pause
    exit /b 1
)

:: 创建部署目录
echo [1/2] 复制前端文件...
if not exist "%DEPLOY_DIR%" mkdir "%DEPLOY_DIR%"
xcopy /E /Y /I "%FRONTEND_DIST%\*" "%DEPLOY_DIR%\*"

:: 重启 Nginx
echo [2/2] 重启 Nginx...
cd /d C:\BtSoft\nginx
nginx -s stop
timeout /t 2 >nul
start "" nginx.exe

echo.
echo ========================================
echo   部署完成!
echo ========================================
echo.
echo   前端文件: %DEPLOY_DIR%
echo.
pause
