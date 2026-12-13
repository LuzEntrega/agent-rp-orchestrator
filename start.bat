@echo off
chcp 65001 >nul
title Агентурная РП — двойной ГМ
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [X] Node.js не найден.
  echo     Установите LTS-версию с https://nodejs.org и запустите этот файл снова.
  pause
  exit /b 1
)

if not exist node_modules (
  echo Устанавливаю зависимости, это займёт одну-две минуты...
  call npm install
  if errorlevel 1 (
    echo [X] Установка не удалась. Проверьте интернет и запустите файл снова.
    pause
    exit /b 1
  )
)

if not exist .env (
  echo Создаю .env из шаблона...
  copy /Y .env.example .env >nul
)

if not exist db\custom.db (
  echo Создаю базу данных...
  call npx prisma db push
  if errorlevel 1 (
    echo [X] Не удалось создать базу данных.
    pause
    exit /b 1
  )
)

echo.
echo ============================================================
echo   Игра запускается: http://localhost:3000
echo   Браузер откроется сам через несколько секунд.
echo   Чтобы остановить игру — закройте это окно.
echo ============================================================
echo.
start /min cmd /c "timeout /t 10 /nobreak >nul & start "" http://localhost:3000"
call npx next dev -p 3000
pause
