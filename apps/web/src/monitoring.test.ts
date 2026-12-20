import { describe, expect, it } from "vitest";

import { sanitizeMonitoringEvent } from "./monitoring.js";

describe("web monitoring privacy boundary", () => {
  it("strips identity, request data, breadcrumb data, and arbitrary extras", () => {
    const sanitized = sanitizeMonitoringEvent({
      request: {
        url: "https://antix.example/dashboard?session=secret",
        data: "PLAINTEXT_CANARY",
        headers: { authorization: "Bearer secret" },
      },
      user: { email: "tester@example.com" },
      extra: { pairingCode: "483921" },
      breadcrumbs: [
        { category: "ui.click", message: "button", data: { value: "secret" } },
      ],
    });

    expect(sanitized.request).toEqual({ url: "/dashboard" });
    expect(sanitized.user).toBeUndefined();
    expect(sanitized.extra).toBeUndefined();
    expect(sanitized.breadcrumbs).toEqual([
      { category: "ui.click", message: "button" },
    ]);
    expect(JSON.stringify(sanitized)).not.toContain("secret");
    expect(JSON.stringify(sanitized)).not.toContain("PLAINTEXT_CANARY");
  });
});
