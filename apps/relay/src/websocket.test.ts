import { randomUUID } from "node:crypto";
import { once } from "node:events";

import type { WebSocket } from "ws";
import { afterEach, describe, expect, it, vi } from "vitest";

import { digestToken } from "./auth.js";
import type { EncryptedEventRecord } from "./contracts.js";
import { MemoryRelayStore } from "./memory-store.js";
import { createRelayServer } from "./relay-server.js";
import type { RelayFanout, RelayFanoutListener } from "./upstash-fanout.js";

const userId = randomUUID();
const phone = { userId, deviceId: randomUUID() };
const mac = { userId, deviceId: randomUUID() };
const phoneToken = "p".repeat(48);
const macToken = "m".repeat(48);

class TestFanout implements RelayFanout {
  public readonly published: EncryptedEventRecord[] = [];
  private readonly listeners = new Set<RelayFanoutListener>();

  public async publish(event: EncryptedEventRecord): Promise<void> {
    this.published.push(event);
  }

  public subscribe(listener: RelayFanoutListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public async emit(event: EncryptedEventRecord): Promise<void> {
    await Promise.all(
      [...this.listeners].map(async (listener) => listener(event)),
    );
  }

  public async close(): Promise<void> {
    this.listeners.clear();
  }
}

async function fixture(fanout?: RelayFanout) {
  const store = new MemoryRelayStore();
  for (const device of [phone, mac]) {
    await store.registerDevice({
      ...device,
      label: device.deviceId,
      publicKey: "k".repeat(32),
      revokedAt: null,
    });
  }
  store.issueToken(digestToken(phoneToken), phone);
  store.issueToken(digestToken(macToken), mac);
  const sessionId = randomUUID();
  await store.createSession(phone, sessionId);
  await store.addSessionDevice(phone, sessionId, mac.deviceId);
  const server = await createRelayServer({
    store,
    logger: false,
    ...(fanout ? { fanout } : {}),
  });
  return { server, sessionId, fanout };
}

function nextMessage(socket: WebSocket): Promise<Record<string, unknown>> {
  return once(socket, "message").then(
    ([data]) => JSON.parse(String(data)) as Record<string, unknown>,
  );
}

function event(sessionId: string, sequence: number) {
  return {
    type: "event.append",
    sessionId,
    eventId: randomUUID(),
    sequence,
    keyId: "key-1",
    nonce: Buffer.alloc(12, sequence).toString("base64"),
    ciphertext: Buffer.from(`encrypted-${sequence}`).toString("base64"),
  };
}

const servers: Array<Awaited<ReturnType<typeof createRelayServer>>> = [];
afterEach(async () =>
  Promise.all(servers.splice(0).map(async (server) => server.close())),
);

describe("blind relay WebSocket", () => {
  it("accepts browser-authenticated HTTP frames and replays them for the paired worker", async () => {
    const { server, sessionId } = await fixture();
    servers.push(server);
    const frame = event(sessionId, 1);
    const post = (payload: object, token: string) =>
      server.inject({
        method: "POST",
        url: "/v1/frames",
        headers: { authorization: `Bearer ${token}` },
        payload,
      });
    expect((await post(frame, "invalid")).statusCode).toBe(401);
    expect((await post(frame, phoneToken)).json()).toMatchObject({
      type: "event.ack",
    });
    const replay = { type: "event.replay", sessionId, afterSequence: 0 };
    expect((await post(replay, macToken)).json().events).toMatchObject([
      { ciphertext: frame.ciphertext, senderDeviceId: phone.deviceId },
    ]);
    expect(
      (await post({ ...frame, prompt: "plaintext" }, phoneToken)).statusCode,
    ).toBe(400);
  });
  it("authenticates, broadcasts once, and replays missed ciphertext in order", async () => {
    const { server, sessionId } = await fixture();
    servers.push(server);
    const phoneSocket = await server.injectWS("/v1/ws", {
      headers: { authorization: `Bearer ${phoneToken}` },
    });
    const macSocket = await server.injectWS("/v1/ws", {
      headers: { authorization: `Bearer ${macToken}` },
    });

    const delivered = nextMessage(macSocket);
    const acknowledged = nextMessage(phoneSocket);
    const first = event(sessionId, 1);
    const firstEvent = {
      sessionId: first.sessionId,
      eventId: first.eventId,
      sequence: first.sequence,
      keyId: first.keyId,
      nonce: first.nonce,
      ciphertext: first.ciphertext,
    };
    phoneSocket.send(JSON.stringify(first));
    expect(await acknowledged).toMatchObject({
      type: "event.ack",
      eventId: first.eventId,
      sequence: 1,
    });
    expect(await delivered).toMatchObject({
      type: "event.deliver",
      event: firstEvent,
    });

    const noDuplicate = new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => resolve(true), 25);
      macSocket.once("message", () => {
        clearTimeout(timer);
        resolve(false);
      });
    });
    phoneSocket.send(JSON.stringify(first));
    await nextMessage(phoneSocket);
    expect(await noDuplicate).toBe(true);

    macSocket.close();
    await once(macSocket, "close");
    const second = event(sessionId, 2);
    phoneSocket.send(JSON.stringify(second));
    await nextMessage(phoneSocket);

    const reconnected = await server.injectWS("/v1/ws", {
      headers: { authorization: `Bearer ${macToken}` },
    });
    const replayed = nextMessage(reconnected);
    reconnected.send(
      JSON.stringify({ type: "event.replay", sessionId, afterSequence: 0 }),
    );
    const replay = await replayed;
    expect(replay.type).toBe("event.replay");
    expect(
      (replay.events as Array<{ sequence: number }>).map(
        ({ sequence }) => sequence,
      ),
    ).toEqual([1, 2]);

    phoneSocket.close();
    reconnected.close();
  });

  it("rejects malformed frames without echoing their content", async () => {
    const { server } = await fixture();
    servers.push(server);
    const socket = await server.injectWS("/v1/ws", {
      headers: { authorization: `Bearer ${phoneToken}` },
    });
    const response = nextMessage(socket);
    socket.send(
      JSON.stringify({ type: "event.append", prompt: "PLAINTEXT_CANARY" }),
    );
    expect(await response).toEqual({ type: "error", code: "INVALID_FRAME" });
    socket.close();
  });

  it("publishes and receives ciphertext through shared cross-instance fan-out", async () => {
    const fanout = new TestFanout();
    const { server, sessionId } = await fixture(fanout);
    servers.push(server);
    const phoneSocket = await server.injectWS("/v1/ws", {
      headers: { authorization: `Bearer ${phoneToken}` },
    });
    const macSocket = await server.injectWS("/v1/ws", {
      headers: { authorization: `Bearer ${macToken}` },
    });

    const first = event(sessionId, 1);
    const localDelivery = nextMessage(macSocket);
    phoneSocket.send(JSON.stringify(first));
    await nextMessage(phoneSocket);
    await localDelivery;
    await vi.waitFor(() => expect(fanout.published).toHaveLength(1));

    const remote: EncryptedEventRecord = {
      sessionId,
      eventId: randomUUID(),
      senderDeviceId: phone.deviceId,
      sequence: 2,
      keyId: "key-1",
      nonce: Buffer.alloc(12, 2).toString("base64"),
      ciphertext: Buffer.from("remote-encrypted").toString("base64"),
      storedAt: new Date(),
    };
    const delivered = nextMessage(macSocket);
    await fanout.emit(remote);
    expect(await delivered).toMatchObject({
      type: "event.deliver",
      event: { eventId: remote.eventId, sequence: 2 },
    });

    phoneSocket.close();
    macSocket.close();
  });
});
