@echo off
cd /d "%~dp0"
if not exist node_modules call npm install && call npx playwright install chromium firefox webkit
start "" cmd /c "timeout /t 2 >nul & start http://localhost:8230"
node server.js
pause
