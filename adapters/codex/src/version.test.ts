import { describe, expect, it } from "vitest";

import { assertSupportedCodexVersion, parseCodexVersion } from "./version.js";

describe("Codex version support", () => {
  it("accepts the pinned 0.149 patch line", () => {
    expect(parseCodexVersion("codex-cli 0.149.0")).toEqual({
      major: 0,
      minor: 149,
      patch: 0,
    });
    expect(() =>
      assertSupportedCodexVersion("codex-cli 0.149.7"),
    ).not.toThrow();
  });

  it("fails clearly for malformed and unsupported versions", () => {
    expect(() => parseCodexVersion("unknown")).toThrow("Could not detect");
    expect(() => assertSupportedCodexVersion("codex-cli 0.150.0")).toThrow(
      "Supported Codex versions are >=0.149.0 and <0.150.0",
    );
  });
});
