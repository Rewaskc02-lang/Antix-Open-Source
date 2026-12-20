import { performance } from "node:perf_hooks";

import { describe, expect, it } from "vitest";

import { MemoryRelayStore } from "./memory-store.js";

const phone = { userId: "load-user", deviceId: "load-phone" };
const worker = { userId: "load-user", deviceId: "load-worker" };

async function storeFixture() {
  const store = new MemoryRelayStore();
  for (const device of [phone, worker]) {
    await store.registerDevice({
      ...device,
      label: device.deviceId,
      publicKey: "public-key-for-performance-test",
      revokedAt: null,
    });
  }
  await store.createSession(phone, "load-session");
  await store.addSessionDevice(phone, "load-session", worker.deviceId);
  return store;
}

describe("private-alpha performance budgets", () => {
  it("replays 5,000 encrypted events in order within the local budget", async () => {
    const store = await storeFixture();
    const startedAt = performance.now();
    for (let sequence = 1; sequence <= 5_000; sequence += 1) {
      await store.appendEvent(phone, {
        sessionId: "load-session",
        eventId: `event-${sequence}`,
        sequence,
        keyId: "key-1",
        nonce: `nonce-${sequence}`,
        ciphertext: `ciphertext-${sequence}`,
      });
    }
    const replay = await store.replayEvents(worker, "load-session", 0);
    const durationMs = performance.now() - startedAt;

    expect(replay).toHaveLength(5_000);
    expect(replay[0]?.sequence).toBe(1);
    expect(replay.at(-1)?.sequence).toBe(5_000);
    expect(durationMs).toBeLessThan(5_000);
  });

  it("grants only one worker during a 100-request lease race", async () => {
    const store = await storeFixture();
    const contenders = Array.from({ length: 100 }, (_, index) => ({
      userId: "load-user",
      deviceId: `contender-${index}`,
    }));
    for (const contender of contenders) {
      await store.registerDevice({
        ...contender,
        label: contender.deviceId,
        publicKey: "public-key-for-performance-test",
        revokedAt: null,
      });
      await store.addSessionDevice(phone, "load-session", contender.deviceId);
    }
    const claims = await Promise.all(
      contenders.map((contender) =>
        store.acquireCommandLease(
          contender,
          "load-session",
          "one-command",
          30_000,
          new Date("2026-11-28T10:00:00.000Z"),
        ),
      ),
    );
    expect(claims.filter(Boolean)).toHaveLength(1);
  });
});
