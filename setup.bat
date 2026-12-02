@echo off
rem Korean Trainer: one-time setup on this computer (safe to run again). Needs Python 3.12+ and Git.
cd /d "%~dp0"
python tools\setup_machine.py
pause
