@echo off
REM YogyaChayan — run pending_outreach.py from anywhere (double-click friendly)
cd /d "%~dp0.."
python "scripts\pending_outreach.py" %*
echo.
pause
