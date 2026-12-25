@echo off
cd /d "%~dp0"
if not exist node_modules\web-push\package.json (
  echo Dependencies missing. Review package-lock.json and run npm ci before launching.
  pause
  exit /b 1
)
set PORT=3000
set HOST=127.0.0.1
start "" /b powershell.exe -NoProfile -Command "foreach ($attempt in 1..30) {try {if ((Invoke-RestMethod 'http://127.0.0.1:3000/api/health').status -eq 'ok') {Start-Process 'http://127.0.0.1:3000'; break}} catch {} Start-Sleep -Milliseconds 500}"
node server.mjs
pause
