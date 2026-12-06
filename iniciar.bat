@echo off
setlocal
cd /d "%~dp0"
title DAHEMI ESTIBA - Control de obra
if exist ".venv\Scripts\python.exe" (
  ".venv\Scripts\python.exe" iniciar.py
  goto fin
)
where py >nul 2>nul
if not errorlevel 1 (
  py -3 iniciar.py
  goto fin
)
where python >nul 2>nul
if not errorlevel 1 (
  python iniciar.py
  goto fin
)
echo Necesitas Python 3.10 o superior para usar este iniciador.
echo Instala Python desde https://www.python.org/downloads/windows/
echo Tambien puedes abrir index.html para probar la demostracion local.
:fin
pause
endlocal
