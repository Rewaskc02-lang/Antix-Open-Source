# Backup and Restore

Backups contain encrypted relay payloads plus account, device, and routing
metadata. Treat them as private data even though session content is encrypted.

## Backup

Mount a host backup directory into a temporary PostgreSQL container and run the
checked-in script. Keep files owner-readable only and encrypt off-site copies.

```sh
mkdir -p backups
chmod 700 backups
docker compose run --rm -v "$PWD/backups:/backups" postgres \
  sh /opt/antix/backup.sh /backups/antix.dump
```

The script validates that the archive can be listed. Copy the resulting archive
to a second encrypted location and record its checksum.

## Restore drill

Stop the relay before restoring. Restore into a disposable database first when
possible, then check `/ready`, session counts, and a fake-agent flow.

```sh
docker compose stop relay
docker compose run --rm -e RESTORE_CONFIRM_DATABASE=antix \
  -v "$PWD/backups:/backups:ro" postgres \
  sh /opt/antix/restore.sh /backups/antix.dump
docker compose up -d relay
curl --fail "https://${ANTIX_DOMAIN}/ready"
```

Never restore an untrusted archive. PostgreSQL dump files can contain executable
database statements. Retain daily backups for 7 days during the alpha and test
one restore before inviting testers.

Both scripts accept `DATABASE_HOST`, `DATABASE_PORT`, `DATABASE_USER`, and
`DATABASE_NAME`, with Compose-safe defaults. Restore additionally requires
`RESTORE_CONFIRM_DATABASE` to exactly match the target database name. This is a
destructive-operation guard, not a substitute for restoring into a disposable
database first.
