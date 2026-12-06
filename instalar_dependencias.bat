@echo off
setlocal
cd /d "%~dp0"
title ESTIBA - Dependencias del conversor PDF y MPP
where py >nul 2>nul
if not errorlevel 1 (
  py -3 -m venv .venv
) else (
  python -m venv .venv
)
if errorlevel 1 goto fallo
".venv\Scripts\python.exe" -m pip install -r tools\requirements-conversion.txt
if errorlevel 1 goto fallo
echo.
echo Dependencias Python instaladas. Para convertir MPP necesitas tambien Java 11 o superior.
echo Ahora ejecuta iniciar.bat y usa el modulo Datos.
goto fin
:fallo
echo.
echo No se completaron las dependencias. Verifica Python e Internet.
echo Los archivos CSV, XLSX, XML y JSON ya convertidos se pueden usar sin este conversor.
:fin
pause
endlocal
