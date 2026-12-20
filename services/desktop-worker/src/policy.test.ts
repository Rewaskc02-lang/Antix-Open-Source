import { describe, expect, it } from "vitest";

import { LocalPolicyEngine } from "./policy.js";

describe("LocalPolicyEngine", () => {
  const policy = new LocalPolicyEngine();

  it("allows reads, asks for writes, and asks for ordinary commands", () => {
    expect(
      policy.evaluate({ kind: "read", target: "src/index.ts" }).decision,
    ).toBe("allow");
    expect(
      policy.evaluate({ kind: "write", target: "src/index.ts" }).decision,
    ).toBe("ask");
    expect(
      policy.evaluate({ kind: "command", command: "pnpm test" }).decision,
    ).toBe("ask");
  });

  it("denies destructive commands even when an allow rule also matches", () => {
    const permissive = new LocalPolicyEngine([
      { decision: "allow", kinds: ["command"] },
    ]);
    const result = permissive.evaluate({
      kind: "command",
      command: "git reset --hard HEAD",
    });

    expect(result.decision).toBe("deny");
    expect(result.reason).toContain("destructive");
  });

  it("denies network commands by default and the emergency stop overrides everything", () => {
    expect(
      policy.evaluate({ kind: "command", command: "curl https://example.com" })
        .decision,
    ).toBe("deny");
    policy.activateEmergencyStop("user requested stop");
    expect(
      policy.evaluate({ kind: "read", target: "src/index.ts" }),
    ).toMatchObject({
      decision: "deny",
      reason: "Emergency stop is active: user requested stop",
    });
  });

  it("denies explicit Codex network permission operations by default", () => {
    const networkPolicy = new LocalPolicyEngine();
    expect(
      networkPolicy.evaluate({ kind: "network", target: "codex-request" })
        .decision,
    ).toBe("deny");
  });
});
