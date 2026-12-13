#!/usr/bin/env bash
# Агентурная РП — двойной ГМ. Запуск локально (macOS / Linux).
set -e
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "[X] Node.js не найден. Установите LTS-версию с https://nodejs.org и повторите."
  exit 1
fi

if [ ! -d node_modules ]; then
  echo "Устанавливаю зависимости..."
  npm install
fi

if [ ! -f .env ]; then
  echo "Создаю .env из шаблона..."
  cp .env.example .env
fi

if [ ! -f db/custom.db ]; then
  echo "Создаю базу данных..."
  npx prisma db push
fi

echo "Игра запускается: http://localhost:3000 (браузер откроется сам)"
(
  sleep 8
  open http://localhost:3000 2>/dev/null || xdg-open http://localhost:3000 2>/dev/null || true
) &

npx next dev -p 3000
