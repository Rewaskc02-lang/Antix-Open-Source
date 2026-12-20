import { describe, expect, it } from "vitest";

import { SecretRedactor } from "./redaction.js";

describe("SecretRedactor", () => {
  it("redacts known values, bearer tokens, assignments, and private key blocks", () => {
    const redactor = new SecretRedactor(["known-secret-value"]);
    const input = [
      "known-secret-value",
      "Authorization: Bearer abcdefghijklmnopqrstuvwxyz123456",
      "API_KEY=super-secret-key",
      "-----BEGIN PRIVATE KEY-----\nprivate-material\n-----END PRIVATE KEY-----",
    ].join("\n");

    const output = redactor.redact(input);
    expect(output).not.toContain("known-secret-value");
    expect(output).not.toContain("abcdefghijklmnopqrstuvwxyz123456");
    expect(output).not.toContain("super-secret-key");
    expect(output).not.toContain("private-material");
    expect(output.match(/\[REDACTED\]/g)?.length).toBeGreaterThanOrEqual(4);
  });

  it("ignores short known values to avoid corrupting ordinary output", () => {
    const redactor = new SecretRedactor(["short"]);
    expect(redactor.redact("a short note")).toBe("a short note");
  });
});
