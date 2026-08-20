@echo off
REM YogyaChayan — reject_candidate. Pass a Candidate ID, or double-click and type one.
cd /d "%~dp0.."
python "scripts\reject_candidate.py" %*
echo.
pause
