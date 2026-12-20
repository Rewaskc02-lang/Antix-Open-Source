import { describe, expect, it } from "vitest";

import { monitoringSampleRate, sanitizeMonitoringEvent } from "./monitoring.js";

describe("relay monitoring privacy boundary", () => {
  it("removes request contents, headers, user data, and extras", () => {
    const sanitized = sanitizeMonitoringEvent({
      request: {
        url: "https://antix.example/v1/sessions",
        data: { prompt: "PLAINTEXT_CANARY" },
        headers: { authorization: "Bearer secret", cookie: "session=secret" },
        cookies: { session: "secret" },
      },
      user: { email: "tester@example.com", ip_address: "127.0.0.1" },
      extra: { token: "secret" },
      tags: { route: "/v1/sessions" },
    });

    expect(sanitized.request).toEqual({ url: "/v1/sessions" });
    expect(sanitized.user).toBeUndefined();
    expect(sanitized.extra).toBeUndefined();
    expect(JSON.stringify(sanitized)).not.toContain("secret");
    expect(JSON.stringify(sanitized)).not.toContain("PLAINTEXT_CANARY");
  });

  it("defaults tracing off and accepts only bounded sample rates", () => {
    expect(monitoringSampleRate(undefined)).toBe(0);
    expect(monitoringSampleRate("0.05")).toBe(0.05);
    expect(monitoringSampleRate("-1")).toBe(0);
    expect(monitoringSampleRate("2")).toBe(0);
    expect(monitoringSampleRate("bad")).toBe(0);
  });
});
