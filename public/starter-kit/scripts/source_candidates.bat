@echo off
REM YogyaChayan — run source_candidates.py from anywhere (double-click friendly)
cd /d "%~dp0.."
python "scripts\source_candidates.py" %*
echo.
pause
