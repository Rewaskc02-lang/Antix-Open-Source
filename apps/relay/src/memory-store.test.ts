import { describe, expect, it } from "vitest";

import { AuthorizationError, MemoryRelayStore } from "./memory-store.js";

const alicePhone = { userId: "user-alice", deviceId: "device-phone" };
const aliceMac = { userId: "user-alice", deviceId: "device-mac" };
const bobPhone = { userId: "user-bob", deviceId: "device-bob" };

function encryptedEvent(sequence: number, eventId = `event-${sequence}`) {
  return {
    sessionId: "session-1",
    eventId,
    sequence,
    keyId: "key-1",
    nonce: `nonce-${sequence}`,
    ciphertext: `ciphertext-${sequence}`,
  };
}

async function readyStore() {
  const store = new MemoryRelayStore();
  for (const device of [alicePhone, aliceMac, bobPhone]) {
    await store.registerDevice({
      ...device,
      label: device.deviceId,
      publicKey: "public-key",
      revokedAt: null,
    });
  }
  await store.createSession(alicePhone, "session-1");
  await store.addSessionDevice(alicePhone, "session-1", aliceMac.deviceId);
  return store;
}

describe("MemoryRelayStore", () => {
  it("isolates sessions by owner and rejects revoked devices", async () => {
    const store = await readyStore();

    await expect(
      store.replayEvents(bobPhone, "session-1", 0),
    ).rejects.toBeInstanceOf(AuthorizationError);
    await store.revokeDevice(alicePhone, aliceMac.deviceId, new Date());
    await expect(
      store.replayEvents(aliceMac, "session-1", 0),
    ).rejects.toBeInstanceOf(AuthorizationError);
  });

  it("stores ciphertext events once and replays them in sequence order", async () => {
    const store = await readyStore();

    await store.appendEvent(alicePhone, encryptedEvent(2));
    await store.appendEvent(alicePhone, encryptedEvent(1));
    await store.appendEvent(alicePhone, encryptedEvent(1));

    const replay = await store.replayEvents(aliceMac, "session-1", 0);
    expect(replay.map(({ sequence }) => sequence)).toEqual([1, 2]);
    expect(JSON.stringify(replay)).not.toContain("prompt");
  });

  it("prevents device-ID takeover and conflicting session sequences", async () => {
    const store = await readyStore();
    await expect(
      store.registerDevice({
        ...bobPhone,
        deviceId: alicePhone.deviceId,
        label: "takeover",
        publicKey: "key",
        revokedAt: null,
      }),
    ).rejects.toBeInstanceOf(AuthorizationError);
    await store.appendEvent(alicePhone, encryptedEvent(1, "event-one"));
    await expect(
      store.appendEvent(alicePhone, encryptedEvent(1, "event-two")),
    ).rejects.toThrow("Session sequence already exists");
  });

  it("allows only one live command lease and permits takeover after expiry", async () => {
    const store = await readyStore();
    const now = new Date("2026-01-01T00:00:00.000Z");

    const first = await store.acquireCommandLease(
      alicePhone,
      "session-1",
      "command-1",
      1_000,
      now,
    );
    const blocked = await store.acquireCommandLease(
      aliceMac,
      "session-1",
      "command-1",
      1_000,
      now,
    );
    const takeover = await store.acquireCommandLease(
      aliceMac,
      "session-1",
      "command-1",
      1_000,
      new Date(now.getTime() + 1_001),
    );

    expect(first?.holderDeviceId).toBe(alicePhone.deviceId);
    expect(blocked).toBeNull();
    expect(takeover?.holderDeviceId).toBe(aliceMac.deviceId);
  });

  it("drops a revoked device's memberships and active leases immediately", async () => {
    const store = await readyStore();
    const now = new Date("2026-01-01T00:00:00.000Z");
    await store.acquireCommandLease(
      aliceMac,
      "session-1",
      "command-revoked",
      60_000,
      now,
    );

    await store.revokeDevice(alicePhone, aliceMac.deviceId, now);

    await expect(
      store.replayEvents(aliceMac, "session-1", 0),
    ).rejects.toBeInstanceOf(AuthorizationError);
    await expect(
      store.addSessionDevice(alicePhone, "session-1", aliceMac.deviceId),
    ).rejects.toBeInstanceOf(AuthorizationError);
    await expect(
      store.acquireCommandLease(
        alicePhone,
        "session-1",
        "command-revoked",
        60_000,
        now,
      ),
    ).resolves.toMatchObject({ holderDeviceId: alicePhone.deviceId });
  });
});
