@echo off
chcp 65001 >nul
cd /d "%~dp0"
node -e "if(+process.versions.node.split('.')[0]<24)process.exit(1)" 2>nul
if errorlevel 1 (
 echo Установите Node.js 24 LTS или новее с https://nodejs.org/ и повторите запуск.
 pause
 exit /b 1
)
call npm ci --no-audit --no-fund
if errorlevel 1 goto failed
node setup.mjs
if errorlevel 1 goto failed
pause
exit /b
:failed
echo Настройка не завершена. Проверьте сообщения выше.
pause
exit /b 1
