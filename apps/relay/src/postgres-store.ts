import { randomUUID } from "node:crypto";

import { Pool, type PoolClient } from "pg";

import type {
  AppendEventResult,
  CommandLease,
  DeviceProvisioningInput,
  DeviceRecord,
  EncryptedEventInput,
  EncryptedEventRecord,
  Principal,
  RelayStore,
} from "./contracts.js";
import { AuthorizationError } from "./memory-store.js";

interface EventRow {
  session_id: string;
  event_id: string;
  sender_device_id: string;
  sequence: string;
  key_id: string;
  nonce: string;
  ciphertext: string;
  stored_at: Date;
}

export class PostgresRelayStore implements RelayStore {
  public constructor(private readonly pool: Pool) {}

  public async isReady(): Promise<boolean> {
    try {
      await this.pool.query("SELECT 1");
      return true;
    } catch {
      return false;
    }
  }

  public async authenticateToken(
    tokenDigest: string,
  ): Promise<Principal | null> {
    const result = await this.pool.query<Principal>(
      'SELECT user_id AS "userId", device_id AS "deviceId" FROM authenticate_relay_token($1)',
      [tokenDigest],
    );
    return result.rows[0] ?? null;
  }

  public async provisionDevice(
    input: DeviceProvisioningInput,
  ): Promise<Principal> {
    const client = await this.pool.connect();
    const candidateUserId = randomUUID();
    try {
      await client.query("BEGIN");
      await client.query("INSERT INTO users(id) VALUES ($1)", [
        candidateUserId,
      ]);
      await client.query(
        `INSERT INTO external_identities(provider, subject, user_id)
         VALUES ($1, $2, $3) ON CONFLICT (provider, subject) DO NOTHING`,
        [input.provider, input.subject, candidateUserId],
      );
      const identity = await client.query<{ user_id: string }>(
        "SELECT user_id FROM external_identities WHERE provider = $1 AND subject = $2 FOR UPDATE",
        [input.provider, input.subject],
      );
      const userId = identity.rows[0]?.user_id;
      if (!userId)
        throw new Error("External identity could not be provisioned");
      if (userId !== candidateUserId) {
        await client.query("DELETE FROM users WHERE id = $1", [
          candidateUserId,
        ]);
      }
      const device = await client.query<{
        user_id: string;
        public_key: string;
      }>(
        `INSERT INTO devices(id, user_id, label, public_key)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (id) DO UPDATE SET label = EXCLUDED.label
         WHERE devices.user_id = EXCLUDED.user_id
           AND devices.public_key = EXCLUDED.public_key
           AND devices.revoked_at IS NULL
         RETURNING user_id, public_key`,
        [input.deviceId, userId, input.label, input.publicKey],
      );
      if (device.rowCount !== 1) throw new AuthorizationError();
      await client.query(
        `INSERT INTO access_tokens(token_digest, user_id, device_id, expires_at)
         VALUES ($1, $2, $3, $4)`,
        [input.tokenDigest, userId, input.deviceId, input.tokenExpiresAt],
      );
      await client.query("COMMIT");
      return { userId, deviceId: input.deviceId };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  public async registerDevice(device: DeviceRecord): Promise<void> {
    await this.withUser(device, async (client) => {
      await client.query(
        "INSERT INTO devices(id, user_id, label, public_key, revoked_at) VALUES ($1, $2, $3, $4, $5)",
        [
          device.deviceId,
          device.userId,
          device.label,
          device.publicKey,
          device.revokedAt,
        ],
      );
    });
  }

  public async revokeDevice(
    principal: Principal,
    deviceId: string,
    at: Date,
  ): Promise<boolean> {
    return this.withUser(principal, async (client) => {
      await this.assertActive(client, principal);
      const result = await client.query(
        "UPDATE devices SET revoked_at = $1 WHERE id = $2 AND user_id = $3 AND revoked_at IS NULL",
        [at, deviceId, principal.userId],
      );
      if (result.rowCount !== 1) throw new AuthorizationError();
      await client.query("DELETE FROM session_devices WHERE device_id = $1", [
        deviceId,
      ]);
      await client.query(
        `UPDATE commands
         SET holder_device_id = NULL, lease_token = NULL, lease_expires_at = NULL,
             state = CASE WHEN state = 'leased' THEN 'queued' ELSE state END
         WHERE holder_device_id = $1 AND state = 'leased'`,
        [deviceId],
      );
      return true;
    });
  }

  public async createSession(
    principal: Principal,
    sessionId: string,
  ): Promise<void> {
    await this.withUser(principal, async (client) => {
      await this.assertActive(client, principal);
      await client.query("INSERT INTO sessions(id, owner_id) VALUES ($1, $2)", [
        sessionId,
        principal.userId,
      ]);
      await client.query(
        "INSERT INTO session_devices(session_id, device_id) VALUES ($1, $2)",
        [sessionId, principal.deviceId],
      );
    });
  }

  public async addSessionDevice(
    principal: Principal,
    sessionId: string,
    deviceId: string,
  ): Promise<boolean> {
    return this.withUser(principal, async (client) => {
      await this.assertActive(client, principal);
      const result = await client.query(
        `INSERT INTO session_devices(session_id, device_id)
         SELECT $1, d.id FROM devices d JOIN sessions s ON s.id = $1
         WHERE d.id = $2 AND d.user_id = $3 AND d.revoked_at IS NULL AND s.owner_id = $3
         ON CONFLICT DO NOTHING`,
        [sessionId, deviceId, principal.userId],
      );
      if (result.rowCount !== 1) throw new AuthorizationError();
      return true;
    });
  }

  public async isSessionMember(
    principal: Principal,
    sessionId: string,
  ): Promise<boolean> {
    return this.withUser(principal, async (client) => {
      const result = await client.query(
        `SELECT 1 FROM session_devices sd
         JOIN devices d ON d.id = sd.device_id
         JOIN sessions s ON s.id = sd.session_id
         WHERE sd.session_id = $1 AND sd.device_id = $2 AND s.owner_id = $3 AND d.revoked_at IS NULL`,
        [sessionId, principal.deviceId, principal.userId],
      );
      return result.rowCount === 1;
    });
  }

  public async appendEvent(
    principal: Principal,
    event: EncryptedEventInput,
  ): Promise<AppendEventResult> {
    return this.withUser(principal, async (client) => {
      await this.assertSessionMember(client, principal, event.sessionId);
      const inserted = await client.query<EventRow>(
        `INSERT INTO encrypted_events(session_id, event_id, sender_device_id, sequence, key_id, nonce, ciphertext)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (session_id, event_id) DO NOTHING RETURNING *`,
        [
          event.sessionId,
          event.eventId,
          principal.deviceId,
          event.sequence,
          event.keyId,
          event.nonce,
          event.ciphertext,
        ],
      );
      const row =
        inserted.rows[0] ??
        (
          await client.query<EventRow>(
            "SELECT * FROM encrypted_events WHERE session_id = $1 AND event_id = $2",
            [event.sessionId, event.eventId],
          )
        ).rows[0];
      if (!row) throw new Error("Stored event could not be loaded");
      return { event: mapEvent(row), inserted: inserted.rowCount === 1 };
    });
  }

  public async replayEvents(
    principal: Principal,
    sessionId: string,
    afterSequence: number,
  ): Promise<readonly EncryptedEventRecord[]> {
    return this.withUser(principal, async (client) => {
      await this.assertSessionMember(client, principal, sessionId);
      const result = await client.query<EventRow>(
        "SELECT * FROM encrypted_events WHERE session_id = $1 AND sequence > $2 ORDER BY sequence, event_id LIMIT 1000",
        [sessionId, afterSequence],
      );
      return result.rows.map(mapEvent);
    });
  }

  public async acquireCommandLease(
    principal: Principal,
    sessionId: string,
    commandId: string,
    leaseMs: number,
    now: Date,
  ): Promise<CommandLease | null> {
    return this.withUser(principal, async (client) => {
      await this.assertSessionMember(client, principal, sessionId);
      const leaseToken = randomUUID();
      const expiresAt = new Date(now.getTime() + leaseMs);
      const result = await client.query<{
        id: string;
        session_id: string;
        holder_device_id: string;
        lease_token: string;
        lease_expires_at: Date;
      }>(
        `UPDATE commands SET holder_device_id = $1, lease_token = $2, lease_expires_at = $3, state = 'leased'
         WHERE id = $4 AND session_id = $5
           AND (lease_expires_at IS NULL OR lease_expires_at <= $6 OR holder_device_id = $1)
         RETURNING id, session_id, holder_device_id, lease_token, lease_expires_at`,
        [principal.deviceId, leaseToken, expiresAt, commandId, sessionId, now],
      );
      const row = result.rows[0];
      return row
        ? {
            commandId: row.id,
            sessionId: row.session_id,
            holderDeviceId: row.holder_device_id,
            leaseToken: row.lease_token,
            expiresAt: row.lease_expires_at,
          }
        : null;
    });
  }

  private async withUser<T>(
    principal: Principal,
    operation: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT set_config('app.user_id', $1, true)", [
        principal.userId,
      ]);
      const result = await operation(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  private async assertActive(
    client: PoolClient,
    principal: Principal,
  ): Promise<void> {
    const result = await client.query(
      "SELECT 1 FROM devices WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL",
      [principal.deviceId, principal.userId],
    );
    if (result.rowCount !== 1) throw new AuthorizationError();
  }

  private async assertSessionMember(
    client: PoolClient,
    principal: Principal,
    sessionId: string,
  ): Promise<void> {
    const result = await client.query(
      `SELECT 1 FROM session_devices sd JOIN devices d ON d.id = sd.device_id
       JOIN sessions s ON s.id = sd.session_id
       WHERE sd.session_id = $1 AND sd.device_id = $2 AND s.owner_id = $3 AND d.revoked_at IS NULL`,
      [sessionId, principal.deviceId, principal.userId],
    );
    if (result.rowCount !== 1) throw new AuthorizationError();
  }
}

function mapEvent(row: EventRow): EncryptedEventRecord {
  return {
    sessionId: row.session_id,
    eventId: row.event_id,
    senderDeviceId: row.sender_device_id,
    sequence: Number(row.sequence),
    keyId: row.key_id,
    nonce: row.nonce,
    ciphertext: row.ciphertext,
    storedAt: row.stored_at,
  };
}
