@echo off
REM YogyaChayan — run sync_candidates.py from anywhere (double-click friendly)
cd /d "%~dp0.."
python "scripts\sync_candidates.py" %*
echo.
pause
