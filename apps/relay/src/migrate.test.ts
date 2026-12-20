import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  discoverMigrations,
  migrationChecksum,
  normalizeMigrationSql,
} from "./migrate.js";

const temporaryDirectories: string[] = [];
afterEach(async () =>
  Promise.all(
    temporaryDirectories
      .splice(0)
      .map(async (path) => rm(path, { recursive: true })),
  ),
);

describe("database migration runner", () => {
  it("discovers forward migrations in deterministic order", async () => {
    const directory = await mkdtemp(join(tmpdir(), "antix-migrations-"));
    temporaryDirectories.push(directory);
    await writeFile(join(directory, "010_later.sql"), "SELECT 10;");
    await writeFile(join(directory, "001_first.sql"), "SELECT 1;");
    await writeFile(join(directory, "001_first.down.sql"), "SELECT 0;");
    await writeFile(join(directory, "notes.txt"), "ignored");

    await expect(discoverMigrations(directory)).resolves.toEqual([
      "001_first.sql",
      "010_later.sql",
    ]);
  });

  it("normalizes transaction wrappers and produces stable checksums", () => {
    const normalized = normalizeMigrationSql(
      "BEGIN;\n\nSELECT 1;\n\nCOMMIT;\n",
    );
    expect(normalized).toBe("SELECT 1;");
    expect(migrationChecksum(normalized)).toMatch(/^[0-9a-f]{64}$/u);
    expect(migrationChecksum(normalized)).toBe(migrationChecksum("SELECT 1;"));
  });

  it("rejects migration names that cannot be ordered safely", async () => {
    const directory = await mkdtemp(join(tmpdir(), "antix-migrations-"));
    temporaryDirectories.push(directory);
    await writeFile(join(directory, "migration.sql"), "SELECT 1;");

    await expect(discoverMigrations(directory)).rejects.toThrow(
      "Migration names must start with digits",
    );
  });
});
