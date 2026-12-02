@echo off
rem Korean Trainer: get new lessons -> build -> apply to Anki (Anki must be closed) -> sync with AnkiWeb
setlocal
cd /d "%~dp0"
set PY=.venv\Scripts\python.exe
set PYTHONIOENCODING=utf-8
if not exist "%PY%" (
  echo Run setup.bat first.
  goto :fail
)
git pull --ff-only
"%PY%" build_lessons.py || goto :fail
"%PY%" tools\apply_lessons.py || goto :fail
"%PY%" tools\sync.py
pause
exit /b 0
:fail
echo FAILED
pause
exit /b 1
