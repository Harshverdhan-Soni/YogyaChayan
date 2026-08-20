@echo off
REM YogyaChayan — run fetch_company_profile.py from anywhere (double-click friendly)
cd /d "%~dp0.."
python "scripts\fetch_company_profile.py" %*
echo.
pause
