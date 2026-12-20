#!/bin/sh
set -eu

: "${DATABASE_PASSWORD:?set DATABASE_PASSWORD}"
database_host="${DATABASE_HOST:-postgres}"
database_port="${DATABASE_PORT:-5432}"
database_user="${DATABASE_USER:-antix}"
database_name="${DATABASE_NAME:-antix}"
backup_path="${1:?usage: backup.sh /backups/antix.dump}"
umask 077
PGPASSWORD="$DATABASE_PASSWORD" pg_dump \
  --host="$database_host" --port="$database_port" \
  --username="$database_user" --dbname="$database_name" \
  --format=custom --no-owner --no-privileges --file="$backup_path"
pg_restore --list "$backup_path" >/dev/null
echo "Backup verified: $backup_path"
