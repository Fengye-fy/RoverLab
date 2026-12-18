@echo off
setlocal
cd /d "%~dp0"
set PYTHONDONTWRITEBYTECODE=1
python bridge.py --python examples\control.py
if not errorlevel 1 exit /b 0
:fail
pause
exit /b 1
