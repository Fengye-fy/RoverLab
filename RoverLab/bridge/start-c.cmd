@echo off
setlocal
cd /d "%~dp0"
set PYTHONDONTWRITEBYTECODE=1
gcc -std=c11 -O2 examples\line.c -o "%TEMP%\roverlab-line.exe" -lm
if errorlevel 1 goto fail
python bridge.py --native "%TEMP%\roverlab-line.exe"
if not errorlevel 1 exit /b 0
:fail
pause
exit /b 1
