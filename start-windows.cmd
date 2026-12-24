@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js not found. Run: winget install OpenJS.NodeJS.LTS & pause & exit /b 1)
where ffmpeg >nul 2>nul || echo Warning: ffmpeg not found. Adding episodes needs it. Run: winget install Gyan.FFmpeg
if not exist node_modules\wrangler (call npm ci || (pause & exit /b 1))
if not exist .dev.vars copy .dev.vars.example .dev.vars >nul
call npm run dev
pause
