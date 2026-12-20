import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { Pool, type PoolClient } from "pg";

const MIGRATION_NAME = /^\d{3,}_[a-z0-9_]+\.sql$/u;
const MIGRATION_LOCK_ID = 1_180_199_288;

export async function discoverMigrations(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const candidates = entries
    .filter(
      (entry) =>
        entry.isFile() &&
        entry.name.endsWith(".sql") &&
        !entry.name.endsWith(".down.sql"),
    )
    .map(({ name }) => name);
  const invalid = candidates.find((name) => !MIGRATION_NAME.test(name));
  if (invalid) {
    throw new Error(`Migration names must start with digits: ${invalid}`);
  }
  return candidates.toSorted((left, right) => left.localeCompare(right));
}

export function normalizeMigrationSql(sql: string): string {
  return sql
    .replace(/^\s*BEGIN\s*;\s*/iu, "")
    .replace(/\s*COMMIT\s*;\s*$/iu, "")
    .trim();
}

export function migrationChecksum(sql: string): string {
  return createHash("sha256").update(sql, "utf8").digest("hex");
}

export async function runMigrations(
  databaseUrl: string,
  directory = resolve(dirname(fileURLToPath(import.meta.url)), "../migrations"),
): Promise<readonly string[]> {
  const pool = new Pool({ connectionString: databaseUrl, max: 1 });
  const applied: string[] = [];
  try {
    for (const name of await discoverMigrations(directory)) {
      const sql = normalizeMigrationSql(
        await readFile(resolve(directory, name), "utf8"),
      );
      const checksum = migrationChecksum(sql);
      const client = await pool.connect();
      try {
        if (await applyMigration(client, name, checksum, sql))
          applied.push(name);
      } finally {
        client.release();
      }
    }
    return applied;
  } finally {
    await pool.end();
  }
}

async function applyMigration(
  client: PoolClient,
  name: string,
  checksum: string,
  sql: string,
): Promise<boolean> {
  await client.query("BEGIN");
  try {
    await client.query("SELECT pg_advisory_xact_lock($1)", [MIGRATION_LOCK_ID]);
    await client.query(`CREATE TABLE IF NOT EXISTS antix_schema_migrations (
      name text PRIMARY KEY,
      checksum text NOT NULL CHECK (char_length(checksum) = 64),
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    const existing = await client.query<{ checksum: string }>(
      "SELECT checksum FROM antix_schema_migrations WHERE name = $1",
      [name],
    );
    const storedChecksum = existing.rows[0]?.checksum;
    if (storedChecksum) {
      if (storedChecksum !== checksum) {
        throw new Error(`Applied migration ${name} has changed`);
      }
      await client.query("COMMIT");
      return false;
    }
    await client.query(sql);
    await client.query(
      "INSERT INTO antix_schema_migrations(name, checksum) VALUES ($1, $2)",
      [name, checksum],
    );
    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

async function main(): Promise<void> {
  const databaseUrl =
    process.env.DATABASE_URL ?? process.env.ANTIX_TEST_DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is required");
  const applied = await runMigrations(databaseUrl);
  console.log({ event: "relay_migrations_complete", applied });
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  await main();
}
