@echo off
setlocal
cd /d "%~dp0"
set PYTHONDONTWRITEBYTECODE=1
g++ -std=c++17 -O2 examples\vision.cpp -o "%TEMP%\roverlab-vision.exe" -static-libgcc -static-libstdc++
if errorlevel 1 goto fail
python bridge.py --native "%TEMP%\roverlab-vision.exe"
if not errorlevel 1 exit /b 0
:fail
pause
exit /b 1
