@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Dang khoi dong Thu vien Hoc lieu so...
start "" http://127.0.0.1:8000
python server.py 8000
pause
