@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js not found. Run: winget install OpenJS.NodeJS.LTS & pause & exit /b 1)
where ffmpeg >nul 2>nul || echo Warning: ffmpeg not found. Adding episodes needs it. Run: winget install Gyan.FFmpeg
if not exist node_modules\wrangler (call npm ci || (pause & exit /b 1))
if not exist .dev.vars copy .dev.vars.example .dev.vars >nul
if "%~1"=="phone" (call npm run dev:phone & pause & exit /b)
start "" /b powershell -NoProfile -Command "for($i=0;$i -lt 300;$i++){try{$null=Invoke-WebRequest -UseBasicParsing http://localhost:8787/healthz;Start-Process http://localhost:8787;break}catch{Start-Sleep 1}}" <nul >nul 2>nul
call npm run dev
pause
