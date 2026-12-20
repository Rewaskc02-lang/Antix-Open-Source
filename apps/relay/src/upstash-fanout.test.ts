import { randomUUID } from "node:crypto";

import { describe, expect, it, vi } from "vitest";

import type { EncryptedEventRecord } from "./contracts.js";
import {
  createUpstashRelayFanout,
  relayFanoutFromEnvironment,
} from "./upstash-fanout.js";

const encryptedEvent: EncryptedEventRecord = {
  sessionId: randomUUID(),
  eventId: randomUUID(),
  senderDeviceId: randomUUID(),
  sequence: 7,
  keyId: "key-1",
  nonce: Buffer.alloc(12, 7).toString("base64"),
  ciphertext: Buffer.from("encrypted-only").toString("base64"),
  storedAt: new Date("2026-11-29T00:00:00.000Z"),
};

function encodedMessage(originId: string): string {
  return Buffer.from(
    JSON.stringify({ originId, event: encryptedEvent }),
    "utf8",
  ).toString("base64url");
}

describe("Upstash relay fan-out", () => {
  it("publishes an encrypted event without placing credentials in the URL", async () => {
    const request = vi.fn(
      async (input: string | URL | Request, init?: RequestInit) => {
        void input;
        void init;
        return new Response(JSON.stringify({ result: 1 }), { status: 200 });
      },
    );
    const fanout = createUpstashRelayFanout({
      url: "https://redis.example.test/",
      token: "test-token",
      instanceId: "instance-a",
      request,
    });

    await fanout.publish(encryptedEvent);

    expect(request).toHaveBeenCalledWith(
      "https://redis.example.test",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          authorization: "Bearer test-token",
        }),
      }),
    );
    const command = JSON.parse(
      (request.mock.calls[0]?.[1] as RequestInit).body as string,
    ) as unknown[];
    expect(command.slice(0, 2)).toEqual(["PUBLISH", "antix:relay-events"]);
    expect(JSON.stringify(command)).not.toContain("test-token");
    await fanout.close();
  });

  it("delivers foreign events from the SSE subscription and ignores echoes", async () => {
    const stream = [
      `data: message,antix:relay-events,${encodedMessage("instance-a")}\n\n`,
      `data: message,antix:relay-events,${encodedMessage("instance-b")}\n\n`,
    ].join("");
    const request = vi.fn(
      async (_input: string | URL | Request, init?: RequestInit) => {
        if (init?.headers && (init.headers as Record<string, string>).accept) {
          return new Response(stream, { status: 200 });
        }
        return new Response(JSON.stringify({ result: 1 }), { status: 200 });
      },
    );
    const fanout = createUpstashRelayFanout({
      url: "https://redis.example.test",
      token: "test-token",
      instanceId: "instance-a",
      request,
    });

    const delivered = new Promise<EncryptedEventRecord>((resolve) => {
      fanout.subscribe(resolve);
    });
    await expect(delivered).resolves.toMatchObject({
      eventId: encryptedEvent.eventId,
      sequence: 7,
    });
    await fanout.close();
    expect(request).toHaveBeenCalledWith(
      "https://redis.example.test/subscribe/antix%3Arelay-events",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("requires complete Upstash configuration", () => {
    expect(relayFanoutFromEnvironment({})).toBeUndefined();
    expect(() =>
      relayFanoutFromEnvironment({ UPSTASH_REDIS_REST_TOKEN: "token" }),
    ).toThrow("UPSTASH_REDIS_REST_URL");
    expect(
      relayFanoutFromEnvironment({
        UPSTASH_REDIS_REST_URL: "https://redis.example.test",
        UPSTASH_REDIS_REST_TOKEN: "token",
      }),
    ).toBeDefined();
  });
});
