#!/bin/sh
# Entrypoint chung cho 3 dịch vụ Express.
# Chạy migrate/seed (nếu workspace đã khai báo script db:migrate / db:seed) rồi khởi động dịch vụ.
# Docker Compose chỉ khởi động container sau khi PostgreSQL healthy (depends_on: service_healthy).
set -e

if [ "${DB_MIGRATE_ON_START:-false}" = "true" ]; then
  echo "[entrypoint] npm run db:migrate (nếu có)"
  npm run --if-present db:migrate
fi

if [ "${DB_SEED_ON_START:-false}" = "true" ]; then
  echo "[entrypoint] npm run db:seed (nếu có)"
  npm run --if-present db:seed
fi

# exec để Node nhận trực tiếp tín hiệu SIGTERM/SIGINT khi docker compose stop
exec "$@"
