@echo off
setlocal
where py >nul 2>&1
if errorlevel 1 (
  echo Python Launcher tidak dijumpai. Pasang Python 3.11-3.14 64-bit untuk Windows.
  pause
  exit /b 1
)
py -3 "%~dp0windows_setup.py"
set "result=%ERRORLEVEL%"
pause
exit /b %result%
