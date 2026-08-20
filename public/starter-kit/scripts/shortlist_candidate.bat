@echo off
REM YogyaChayan — shortlist_candidate. Pass a Candidate ID, or double-click and type one.
cd /d "%~dp0.."
python "scripts\shortlist_candidate.py" %*
echo.
pause
