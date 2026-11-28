@echo off
setlocal
REM ============================================================================
REM Lanzador de Estacion de Impresion Silenciosa para Windows (--kiosk-printing)
REM Usa un perfil dedicado para no interferir con otras ventanas de Chrome.
REM ============================================================================

set "POS_URL=%~1"
if "%POS_URL%"=="" (
    set /p POS_URL=Ingresa la URL de tu POS (ej. https://tu-pos.vercel.app): 
)
if "%POS_URL%"=="" exit /b 1

set "PROFILE_DIR=%LOCALAPPDATA%\POS_PrintStation"
if not exist "%PROFILE_DIR%" mkdir "%PROFILE_DIR%"

set "CHROME_EXE="
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "CHROME_EXE=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if "%CHROME_EXE%"=="" if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "CHROME_EXE=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if "%CHROME_EXE%"=="" if exist "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe" set "CHROME_EXE=%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"

if not "%CHROME_EXE%"=="" (
    echo Abriendo Chrome en modo impresion silenciosa...
    start "" "%CHROME_EXE%" --kiosk-printing --user-data-dir="%PROFILE_DIR%" --no-first-run --new-window "%POS_URL%"
    exit /b 0
)

set "EDGE_EXE="
if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" set "EDGE_EXE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if "%EDGE_EXE%"=="" if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" set "EDGE_EXE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"

if not "%EDGE_EXE%"=="" (
    echo Chrome no encontrado. Abriendo Microsoft Edge en modo impresion silenciosa...
    start "" "%EDGE_EXE%" --kiosk-printing --user-data-dir="%PROFILE_DIR%" --no-first-run --new-window "%POS_URL%"
    exit /b 0
)

echo No se encontro Google Chrome ni Microsoft Edge instalado.
pause
exit /b 1
