#!/bin/sh
set -eu

: "${DATABASE_PASSWORD:?set DATABASE_PASSWORD}"
database_host="${DATABASE_HOST:-postgres}"
database_port="${DATABASE_PORT:-5432}"
database_user="${DATABASE_USER:-antix}"
database_name="${DATABASE_NAME:-antix}"
: "${RESTORE_CONFIRM_DATABASE:?set RESTORE_CONFIRM_DATABASE to the target database name}"
[ "$RESTORE_CONFIRM_DATABASE" = "$database_name" ] || {
  echo "Restore confirmation does not match target database" >&2
  exit 2
}
backup_path="${1:?usage: restore.sh /backups/antix.dump}"
test -r "$backup_path"
PGPASSWORD="$DATABASE_PASSWORD" pg_restore \
  --host="$database_host" --port="$database_port" \
  --username="$database_user" --dbname="$database_name" \
  --clean --if-exists --no-owner --no-privileges --exit-on-error \
  "$backup_path"
echo "Restore completed: $backup_path"
