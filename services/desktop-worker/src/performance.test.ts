import { performance } from "node:perf_hooks";

import { describe, expect, it } from "vitest";

import { SecretRedactor } from "./redaction.js";

describe("large local output budget", () => {
  it("redacts a 2 MiB terminal stream without leaking the canary", () => {
    const canary = "ALPHA_SECRET_CANARY";
    const output = `${"safe-output\n".repeat(174_000)}${canary}`;
    const startedAt = performance.now();
    const redacted = new SecretRedactor([canary]).redact(output);
    const durationMs = performance.now() - startedAt;

    expect(redacted).not.toContain(canary);
    expect(redacted).toContain("[REDACTED]");
    expect(durationMs).toBeLessThan(2_000);
  });
});
