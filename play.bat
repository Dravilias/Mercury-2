@echo off
rem Starts a local web server for Mercury 2 and opens the game in your browser.
rem (Older prototypes: http://localhost:8642/demo.html harbor demo, /index.html Lower Manhattan demo)
cd /d "%~dp0game"
start "Mercury 2 server" /min python -m http.server 8642
timeout /t 2 >nul
start "" http://localhost:8642/mercury.html
