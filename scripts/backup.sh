#!/bin/bash
# Daily PostgreSQL dump. Writes a file under BACKUP_DIR.
# If BACKUP_S3_URI is set and the aws CLI is installed, the same file is copied there.
# Credentials stay in the environment; this script does not print them.
set -eu
set -o pipefail
if [ -n "${DB_PASSWORD:-}" ]; then
  export PGPASSWORD="$DB_PASSWORD"
fi

stamp=$(date -u +%Y%m%dT%H%M%SZ)
dir=${BACKUP_DIR:-./backups}
mkdir -p "$dir"
file="$dir/warehouse-$stamp.sql.gz"

if [ -n "${DATABASE_URL:-}" ]; then
  pg_dump "$DATABASE_URL" | gzip > "$file"
else
  pg_dump \
    -h "${DB_HOST:-127.0.0.1}" \
    -p "${DB_PORT:-5432}" \
    -U "${DB_USER:-postgres}" \
    -d "${DB_NAME:-warehouse}" | gzip > "$file"
fi

if [ -n "${BACKUP_S3_URI:-}" ]; then
  if ! command -v aws >/dev/null 2>&1; then
    echo "BACKUP_S3_URI is set, but the aws CLI is not installed" >&2
    exit 1
  fi
  aws s3 cp "$file" "${BACKUP_S3_URI%/}/warehouse-$stamp.sql.gz"
fi

echo "backup written: $file"
