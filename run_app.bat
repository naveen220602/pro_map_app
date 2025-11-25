@echo off
cd /d "D:\python\pro_map_app"

REM ---- Start Flask server hidden in background ----
start "" /min python app.py

REM ---- Wait for Flask to start ----
timeout /t 2 >nul

REM ---- Launch Chrome ----
start "" "C:\Program Files\Google\Chrome\Application\chrome.exe" http://127.0.0.1:5000/static/index.html

echo ============================================
echo Flask Server running at http://127.0.0.1:5000
echo Press ENTER to stop the server and exit
echo ============================================
pause >nul

REM ---- Kill python.exe that is running app.py ----
echo Stopping server...
taskkill /F /IM python.exe >nul 2>&1

echo Done!
exit
