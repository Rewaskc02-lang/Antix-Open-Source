import { randomUUID } from "node:crypto";

import { afterEach, describe, expect, it } from "vitest";

import { digestToken } from "./auth.js";
import { MemoryRelayStore } from "./memory-store.js";
import { createRelayServer } from "./relay-server.js";

const token = "a".repeat(48);
const alice = { userId: randomUUID(), deviceId: randomUUID() };
const bob = { userId: randomUUID(), deviceId: randomUUID() };

async function fixture(rateLimitMax = 100) {
  const store = new MemoryRelayStore();
  await store.registerDevice({
    ...alice,
    label: "Alice phone",
    publicKey: "p".repeat(32),
    revokedAt: null,
  });
  await store.registerDevice({
    ...bob,
    label: "Bob phone",
    publicKey: "p".repeat(32),
    revokedAt: null,
  });
  store.issueToken(digestToken(token), alice);
  const server = await createRelayServer({
    store,
    logger: false,
    rateLimitMax,
  });
  return { server, store };
}

const servers: Array<Awaited<ReturnType<typeof createRelayServer>>> = [];
afterEach(async () =>
  Promise.all(servers.splice(0).map(async (server) => server.close())),
);

describe("relay HTTP API", () => {
  it("reports liveness and database readiness without exposing details", async () => {
    const { server } = await fixture();
    servers.push(server);

    const health = await server.inject({ method: "GET", url: "/health" });
    expect(health.json()).toEqual({ status: "ok" });
    expect(health.headers["x-request-id"]).toBeTypeOf("string");
    expect(
      (await server.inject({ method: "GET", url: "/ready" })).json(),
    ).toEqual({ status: "ready" });
  });

  it("requires a valid active-device bearer token", async () => {
    const { server } = await fixture();
    servers.push(server);

    const missing = await server.inject({
      method: "POST",
      url: "/v1/sessions",
      payload: { sessionId: randomUUID() },
    });
    const invalid = await server.inject({
      method: "POST",
      url: "/v1/sessions",
      headers: { authorization: `Bearer ${"x".repeat(48)}` },
      payload: { sessionId: randomUUID() },
    });
    expect(missing.statusCode).toBe(401);
    expect(invalid.statusCode).toBe(401);
    expect(missing.json()).toEqual({
      error: { code: "UNAUTHENTICATED", message: "Authentication required" },
    });
  });

  it("exchanges a verified managed session for a short-lived device token", async () => {
    const store = new MemoryRelayStore();
    const server = await createRelayServer({
      store,
      logger: false,
      identityVerifier: {
        verify: async () => ({ provider: "clerk", subject: "user_123" }),
      },
    });
    servers.push(server);
    const deviceId = randomUUID();
    const response = await server.inject({
      method: "POST",
      url: "/v1/bootstrap/devices",
      headers: { authorization: `Bearer ${"clerk-session".repeat(3)}` },
      payload: { deviceId, label: "Browser", publicKey: "k".repeat(32) },
    });
    expect(response.statusCode).toBe(201);
    expect(response.json().accessToken).toMatch(/^[A-Za-z0-9_-]{64}$/);
    const access = await server.inject({
      method: "POST",
      url: "/v1/sessions",
      headers: { authorization: `Bearer ${response.json().accessToken}` },
      payload: { sessionId: randomUUID() },
    });
    expect(access.statusCode).toBe(201);
  });

  it("creates a session but rejects cross-user device membership", async () => {
    const { server } = await fixture();
    servers.push(server);
    const sessionId = randomUUID();
    const headers = { authorization: `Bearer ${token}` };

    expect(
      (
        await server.inject({
          method: "POST",
          url: "/v1/sessions",
          headers,
          payload: { sessionId },
        })
      ).statusCode,
    ).toBe(201);
    const crossUser = await server.inject({
      method: "POST",
      url: `/v1/sessions/${sessionId}/devices`,
      headers,
      payload: { deviceId: bob.deviceId },
    });
    expect(crossUser.statusCode).toBe(403);
  });

  it("registers a paired device under the authenticated user's ownership", async () => {
    const { server, store } = await fixture();
    servers.push(server);
    const deviceId = randomUUID();
    const response = await server.inject({
      method: "POST",
      url: "/v1/devices",
      headers: { authorization: `Bearer ${token}` },
      payload: { deviceId, label: "Alice Mac", publicKey: "q".repeat(32) },
    });
    const sessionId = randomUUID();
    await store.createSession(alice, sessionId);

    expect(response.statusCode).toBe(201);
    await expect(
      store.addSessionDevice(alice, sessionId, deviceId),
    ).resolves.toBe(true);
  });

  it("validates UUID inputs and rate limits repeated requests", async () => {
    const { server } = await fixture(2);
    servers.push(server);
    const headers = { authorization: `Bearer ${token}` };

    const invalid = await server.inject({
      method: "POST",
      url: "/v1/sessions",
      headers,
      payload: { sessionId: "bad" },
    });
    expect(invalid.statusCode).toBe(400);
    await server.inject({ method: "GET", url: "/health" });
    const limited = await server.inject({ method: "GET", url: "/health" });
    expect(limited.statusCode).toBe(429);
    expect(limited.json().error.code).toBe("RATE_LIMITED");
  });

  it("revokes a same-user device and immediately blocks its token", async () => {
    const { server, store } = await fixture();
    servers.push(server);
    const secondToken = "b".repeat(48);
    const secondDevice = { userId: alice.userId, deviceId: randomUUID() };
    await store.registerDevice({
      ...secondDevice,
      label: "Alice Mac",
      publicKey: "p".repeat(32),
      revokedAt: null,
    });
    store.issueToken(digestToken(secondToken), secondDevice);

    const revoked = await server.inject({
      method: "DELETE",
      url: `/v1/devices/${secondDevice.deviceId}`,
      headers: { authorization: `Bearer ${token}` },
    });
    const denied = await server.inject({
      method: "POST",
      url: "/v1/sessions",
      headers: { authorization: `Bearer ${secondToken}` },
      payload: { sessionId: randomUUID() },
    });
    expect(revoked.statusCode).toBe(204);
    expect(denied.statusCode).toBe(401);
  });

  it("never writes request bodies, tokens, or plaintext canaries to structured logs", async () => {
    const store = new MemoryRelayStore();
    await store.registerDevice({
      ...alice,
      label: "Alice",
      publicKey: "p".repeat(32),
      revokedAt: null,
    });
    store.issueToken(digestToken(token), alice);
    const logLines: string[] = [];
    const server = await createRelayServer({
      store,
      logStream: { write: (line: string) => void logLines.push(line) },
    });
    servers.push(server);

    await server.inject({
      method: "POST",
      url: "/v1/sessions",
      headers: { authorization: `Bearer ${token}` },
      payload: { sessionId: randomUUID(), prompt: "PLAINTEXT_CANARY" },
    });

    const logs = logLines.join("\n");
    expect(logs).not.toContain(token);
    expect(logs).not.toContain("PLAINTEXT_CANARY");
    expect(logs).not.toContain("authorization");
  });
});
