@echo off
cd /d "%~dp0"

where node >nul 2>nul
if %errorlevel%==0 (
  echo Iniciando Drive Links com Node.js...
  node src\server.js
  goto :end
)

where deno >nul 2>nul
if %errorlevel%==0 (
  echo Node.js nao encontrado no PATH; iniciando Drive Links com Deno...
  deno run --allow-net --allow-read --allow-write --allow-env src\server.js
  goto :end
)

echo Erro: instale o Node.js 22.5+ (https://nodejs.org) para executar o sistema.
pause
:end
