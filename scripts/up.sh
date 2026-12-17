#!/usr/bin/env bash
# Локальный склад: Postgres 16 + API. Если 5432/8080 заняты, поднимает boss-db и boss-api.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
API_PORT="${API_PORT:-8090}"
DB_PORT="${DB_PORT:-54330}"

if curl -sf "http://localhost:${API_PORT}/health" >/dev/null; then
  echo "API уже слушает http://localhost:${API_PORT}"
  exit 0
fi

echo "Сборка образа warehouse-boss-api"
docker build -t warehouse-boss-api "$ROOT"

if ! docker ps --format '{{.Names}}' | grep -qx boss-db; then
  docker run -d --name boss-db \
    -e POSTGRES_USER=postgres \
    -e POSTGRES_PASSWORD=postgres \
    -e POSTGRES_DB=warehouse \
    -p "${DB_PORT}:5432" \
    -v "$ROOT/warehouse_schema.sql:/docker-entrypoint-initdb.d/01_schema.sql:ro" \
    postgres:16-alpine
  for _ in 1 2 3 4 5 6 7 8 9 10 11 12; do
    docker exec boss-db pg_isready -U postgres -d warehouse && break
    sleep 1
  done
fi

docker rm -f boss-api >/dev/null 2>&1 || true
docker run -d --name boss-api \
  --link boss-db:postgres \
  -p "${API_PORT}:8080" \
  -e SERVER_HOST=0.0.0.0 \
  -e SERVER_PORT=8080 \
  -e DB_HOST=postgres \
  -e DB_PORT=5432 \
  -e DB_USER=postgres \
  -e DB_PASSWORD=postgres \
  -e DB_NAME=warehouse \
  -e DB_SSLMODE=disable \
  -e PUSH_PROVIDER=mock \
  -e DEBT_CHECK_INTERVAL="${DEBT_CHECK_INTERVAL:-1m}" \
  -e WORKER_BATCH_SIZE=100 \
  -e LOGIN_PASSWORD="${LOGIN_PASSWORD:-}" \
  warehouse-boss-api

for _ in 1 2 3 4 5 6 7 8 9 10; do
  curl -sf "http://localhost:${API_PORT}/health" && break
  sleep 1
done
echo
echo "API: http://localhost:${API_PORT}   логины boss (руководитель) и admin (продавец), пароль из LOGIN_PASSWORD"
echo "Если API не поднялся на новой базе: LOGIN_PASSWORD='ваш пароль' scripts/up.sh"
echo "Телефон босса: в /Users/asliddin/mobile задайте EXPO_PUBLIC_API_URL=http://localhost:${API_PORT}"
