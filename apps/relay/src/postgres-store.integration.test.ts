import { randomUUID } from "node:crypto";

import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { digestToken } from "./auth.js";
import { AuthorizationError } from "./memory-store.js";
import { PostgresRelayStore } from "./postgres-store.js";

const databaseUrl = process.env.ANTIX_TEST_DATABASE_URL;
const run = databaseUrl ? describe : describe.skip;

run("PostgresRelayStore", () => {
  const pool = new Pool({ connectionString: databaseUrl });
  const store = new PostgresRelayStore(pool);
  const alice = { userId: randomUUID(), deviceId: randomUUID() };
  const mac = { userId: alice.userId, deviceId: randomUUID() };
  const bob = { userId: randomUUID(), deviceId: randomUUID() };
  const token = "postgres-integration-token".repeat(2);

  beforeAll(async () => {
    await pool.query(
      "TRUNCATE audit_metadata, approvals, commands, encrypted_events, session_devices, sessions, access_tokens, devices, users CASCADE",
    );
    await pool.query("INSERT INTO users(id) VALUES ($1), ($2)", [
      alice.userId,
      bob.userId,
    ]);
    for (const device of [alice, mac, bob]) {
      await pool.query(
        "INSERT INTO devices(id, user_id, label, public_key) VALUES ($1, $2, $3, $4)",
        [device.deviceId, device.userId, device.deviceId, "k".repeat(32)],
      );
    }
    await pool.query(
      "INSERT INTO access_tokens(token_digest, user_id, device_id, expires_at) VALUES ($1, $2, $3, now() + interval '1 hour')",
      [digestToken(token), alice.userId, alice.deviceId],
    );
  });

  afterAll(async () => pool.end());

  it("authenticates active devices and rejects them immediately after revocation", async () => {
    expect(await store.authenticateToken(digestToken(token))).toEqual(alice);
    await store.revokeDevice(alice, alice.deviceId, new Date());
    expect(await store.authenticateToken(digestToken(token))).toBeNull();
    await pool.query("UPDATE devices SET revoked_at = NULL WHERE id = $1", [
      alice.deviceId,
    ]);
  });

  it("isolates users and replays deduplicated ciphertext in order", async () => {
    const sessionId = randomUUID();
    await store.createSession(alice, sessionId);
    await store.addSessionDevice(alice, sessionId, mac.deviceId);
    const makeEvent = (sequence: number) => ({
      sessionId,
      eventId: randomUUID(),
      sequence,
      keyId: "key-1",
      nonce: Buffer.alloc(12, sequence).toString("base64"),
      ciphertext: Buffer.from(`cipher-${sequence}`).toString("base64"),
    });
    const second = makeEvent(2);
    const first = makeEvent(1);
    await store.appendEvent(alice, second);
    await store.appendEvent(alice, first);
    expect((await store.appendEvent(alice, first)).inserted).toBe(false);
    expect(
      (await store.replayEvents(mac, sessionId, 0)).map(
        ({ sequence }) => sequence,
      ),
    ).toEqual([1, 2]);
    await expect(store.replayEvents(bob, sessionId, 0)).rejects.toBeInstanceOf(
      AuthorizationError,
    );
  });

  it("atomically grants one command lease and stores no plaintext canary", async () => {
    const sessionId = randomUUID();
    const commandId = randomUUID();
    await store.createSession(alice, sessionId);
    await store.addSessionDevice(alice, sessionId, mac.deviceId);
    await pool.query(
      "INSERT INTO commands(id, session_id, ciphertext, key_id, nonce) VALUES ($1, $2, $3, $4, $5)",
      [
        commandId,
        sessionId,
        Buffer.from("encrypted-command").toString("base64"),
        "key-1",
        "n".repeat(16),
      ],
    );
    const now = new Date();
    expect(
      (
        await store.acquireCommandLease(
          alice,
          sessionId,
          commandId,
          30_000,
          now,
        )
      )?.holderDeviceId,
    ).toBe(alice.deviceId);
    expect(
      await store.acquireCommandLease(mac, sessionId, commandId, 30_000, now),
    ).toBeNull();

    const scan = await pool.query<{ contents: string }>(
      `SELECT concat_ws(' ',
         (SELECT string_agg(row_to_json(e)::text, ' ') FROM encrypted_events e),
         (SELECT string_agg(row_to_json(c)::text, ' ') FROM commands c),
         (SELECT string_agg(row_to_json(a)::text, ' ') FROM approvals a),
         (SELECT string_agg(row_to_json(m)::text, ' ') FROM audit_metadata m)
       ) AS contents`,
    );
    expect(scan.rows[0]?.contents).not.toContain("PLAINTEXT_CANARY");
  });
});
