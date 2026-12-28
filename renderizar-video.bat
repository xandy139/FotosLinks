@echo off
chcp 65001 >nul
cd /d "%~dp0"

where deno >nul 2>nul
if %errorlevel%==0 (
  deno run --allow-net --allow-read --allow-write --allow-env --allow-run render-local\render.mjs %*
  goto :done
)

where node >nul 2>nul
if %errorlevel%==0 (
  node render-local\render.mjs %*
  goto :done
)

echo Erro: instale Deno ou Node.js 20+ para rodar o renderizador local.
:done
echo.
pause
