@echo off
chcp 65001 >nul
cd /d "%~dp0frontend"
echo Starting Frontend (Vite) on port 5173...
npm run dev
pause
