@echo off
cd /d "%~dp0"
python build_local.py %*
if errorlevel 1 pause
