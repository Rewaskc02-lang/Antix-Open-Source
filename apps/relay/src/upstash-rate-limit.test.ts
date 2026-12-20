import { describe, expect, it, vi } from "vitest";

import {
  createUpstashRateLimitStore,
  rateLimitStoreFromEnvironment,
} from "./upstash-rate-limit.js";

describe("Upstash rate-limit store", () => {
  it("atomically increments a shared counter and returns its TTL", async () => {
    const request = vi.fn(
      async (input: string | URL | Request, init?: RequestInit) => {
        void input;
        void init;
        return new Response(JSON.stringify({ result: [3, 42_000] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      },
    );
    const Store = createUpstashRateLimitStore({
      url: "https://redis.example.test/",
      token: "test-token",
      request,
    });
    const store = new Store({});

    await expect(
      new Promise<{ current: number; ttl: number }>((resolve, reject) => {
        store.incr(
          "client:127.0.0.1",
          (error, result) => {
            if (error) reject(error);
            else if (result) resolve(result);
          },
          60_000,
          100,
        );
      }),
    ).resolves.toEqual({ current: 3, ttl: 42_000 });

    expect(request).toHaveBeenCalledWith(
      "https://redis.example.test",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          authorization: "Bearer test-token",
        }),
      }),
    );
    const body = JSON.parse(
      (request.mock.calls[0]?.[1] as RequestInit | undefined)?.body as string,
    ) as unknown[];
    expect(body.slice(0, 3)).toEqual(["EVAL", expect.any(String), "1"]);
    expect(body.at(-2)).toBe("antix:rate-limit:client:127.0.0.1");
    expect(body.at(-1)).toBe("60000");
  });

  it("fails closed when Upstash returns an invalid response", async () => {
    const Store = createUpstashRateLimitStore({
      url: "https://redis.example.test",
      token: "test-token",
      request: async () =>
        new Response(JSON.stringify({ result: ["bad", -1] }), { status: 200 }),
    });
    const store = new Store({});

    await expect(
      new Promise((resolve, reject) => {
        store.incr(
          "client",
          (error, result) => {
            if (error) reject(error);
            else resolve(result);
          },
          60_000,
          100,
        );
      }),
    ).rejects.toThrow("invalid counter response");
  });

  it("only enables the shared store when both credentials exist", () => {
    expect(rateLimitStoreFromEnvironment({})).toBeUndefined();
    expect(() =>
      rateLimitStoreFromEnvironment({ UPSTASH_REDIS_REST_URL: "https://x" }),
    ).toThrow("UPSTASH_REDIS_REST_TOKEN");
    expect(
      rateLimitStoreFromEnvironment({
        UPSTASH_REDIS_REST_URL: "https://redis.example.test",
        UPSTASH_REDIS_REST_TOKEN: "token",
      }),
    ).toBeTypeOf("function");
  });
});
