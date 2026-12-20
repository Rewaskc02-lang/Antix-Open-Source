import { readFile } from "node:fs/promises";

import { describe, expect, it } from "vitest";

const migrationUrl = new URL(
  "../migrations/001_blind_relay.sql",
  import.meta.url,
);

describe("blind relay migration", () => {
  it("creates all Phase 5 records and enables ownership policies", async () => {
    const sql = await readFile(migrationUrl, "utf8");

    for (const table of [
      "users",
      "devices",
      "sessions",
      "encrypted_events",
      "commands",
      "approvals",
      "audit_metadata",
    ]) {
      expect(sql).toContain(`CREATE TABLE ${table}`);
    }
    expect(sql.match(/ENABLE ROW LEVEL SECURITY/g)).toHaveLength(7);
    expect(sql).toContain("current_setting('app.user_id', true)");
  });

  it("has no columns for decrypted private content", async () => {
    const sql = (await readFile(migrationUrl, "utf8")).toLowerCase();
    for (const forbiddenColumn of [
      "prompt",
      "response",
      "terminal",
      "diff",
      "approval_text",
      "plaintext",
    ]) {
      expect(sql).not.toMatch(
        new RegExp(`\\b${forbiddenColumn}\\s+(text|json|jsonb|bytea)\\b`),
      );
    }
  });
});
