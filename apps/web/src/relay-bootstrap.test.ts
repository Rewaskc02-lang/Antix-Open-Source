import { describe, expect, it } from "vitest";

import {
  deviceUuidForPublicKeys,
  parseRelaySession,
} from "./relay-bootstrap.js";

describe("browser relay bootstrap", () => {
  it("derives a stable, valid relay UUID from the browser public keys", async () => {
    const keys = {
      signing: { kty: "EC", x: "signing-x", y: "signing-y" },
      agreement: { kty: "EC", x: "agreement-x", y: "agreement-y" },
    };
    const first = await deviceUuidForPublicKeys(keys);
    const reordered = await deviceUuidForPublicKeys({
      agreement: { y: "agreement-y", x: "agreement-x", kty: "EC" },
      signing: { y: "signing-y", kty: "EC", x: "signing-x" },
    });
    expect(first).toBe(reordered);
    expect(first).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u,
    );
  });

  it("rejects malformed or cross-device bootstrap responses", () => {
    const deviceId = "00000000-0000-4000-8000-000000000001";
    expect(() =>
      parseRelaySession(
        {
          deviceId: "00000000-0000-4000-8000-000000000002",
          accessToken: "a".repeat(64),
          expiresAt: new Date().toISOString(),
        },
        deviceId,
      ),
    ).toThrow("Invalid relay response");
    expect(() =>
      parseRelaySession(
        { deviceId, accessToken: "short", expiresAt: "not-a-date" },
        deviceId,
      ),
    ).toThrow("Invalid relay response");
  });
});
