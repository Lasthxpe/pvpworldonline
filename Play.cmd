@echo off
title PvP World Online - close to stop
echo PvP World Online
echo Close this window to stop the server, or press Ctrl+C.
echo Progress is saved automatically.
echo.
cd /d "%~dp0"
set "ECONOMY_TEST_MODE=1"
set "EMPIRE_NODE=node"
where node >nul 2>nul
if errorlevel 1 set "EMPIRE_NODE=C:\Program Files\WindowsApps\OpenAI.CodexPrimaryRuntime.v26-1111-574-0_26.1111.574.0_x64__3k8sg7r9htsxt\dependencies\node\bin\node.exe"
start "" http://localhost:8770
"%EMPIRE_NODE%" server.js
if errorlevel 1 pause
