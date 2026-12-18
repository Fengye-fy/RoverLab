@echo off
setlocal
cd /d "%~dp0"
set PYTHONDONTWRITEBYTECODE=1
wsl.exe -d Ubuntu-24.04 --exec bash --noprofile --norc -c "source /opt/ros/jazzy/setup.bash && exec python3 -B -u examples/ros_control.py"
if not errorlevel 1 exit /b 0
:fail
pause
exit /b 1
