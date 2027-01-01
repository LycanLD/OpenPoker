@echo off
chcp 65001 >nul
title Texas Hold'em Poker Server
cd /d "%~dp0"

echo ===================================================
echo   TEXAS HOLD'EM POKER - DANG KHOI DONG MAY CHU...
echo ===================================================
echo.
echo Trinh duyet se tu dong mo tai: http://localhost:3001
echo (Luu y: Giu cua so nay mo trong luc choi game!)
echo.

start "" cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:3001"
node server\index.js

echo.
echo May chu da dung. Nhan phim bat ky de dong...
pause >nul
