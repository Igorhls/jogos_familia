@echo off
chcp 65001 >nul
title Noite de Jogos em Familia
cd /d "%~dp0"

if not exist "node_modules" (
  echo Instalando dependencias pela primeira vez...
  call npm install
)

if not exist "dist" (
  echo Preparando aplicativo...
  call npm run build
)

echo.
echo Iniciando Noite de Jogos em Familia...
echo Abrindo a tela do Projetor/TV em http://localhost:3000
echo.
start "" "http://localhost:3000"
node server/index.js
pause
