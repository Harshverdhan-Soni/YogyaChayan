@echo off
REM YogyaChayan — run score_candidates.py from anywhere (double-click friendly)
cd /d "%~dp0.."
python "scripts\score_candidates.py" %*
echo.
pause
