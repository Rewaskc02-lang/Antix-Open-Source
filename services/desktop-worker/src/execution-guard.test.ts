import { describe, expect, it } from "vitest";

import { ExecutionGuard } from "./execution-guard.js";

const now = new Date("2026-11-28T10:00:00.000Z");

describe("ExecutionGuard", () => {
  it("claims one idempotent intent exactly once across duplicate delivery", () => {
    const guard = new ExecutionGuard();
    expect(guard.claim("intent-1", "payload-a", 3, now)).toBe("execute");
    guard.markStarted("intent-1", now);
    guard.markCompleted("intent-1", now);

    for (let duplicate = 0; duplicate < 25; duplicate += 1) {
      expect(guard.claim("intent-1", "payload-a", 3, now)).toBe("duplicate");
    }
    expect(guard.record("intent-1")?.attempts).toBe(1);
  });

  it("rejects one key reused for a different payload", () => {
    const guard = new ExecutionGuard();
    expect(guard.claim("intent-1", "payload-a", 3, now)).toBe("execute");
    expect(() => guard.claim("intent-1", "payload-b", 3, now)).toThrow(
      "different payload",
    );
  });

  it("moves a started command to needs_review after a worker crash", () => {
    const guard = new ExecutionGuard();
    guard.claim("intent-1", "payload-a", 3, now);
    guard.markStarted("intent-1", now);

    const restarted = ExecutionGuard.restore(guard.snapshot());
    expect(restarted.recoverInterrupted(now)).toEqual(["intent-1"]);
    expect(restarted.claim("intent-1", "payload-a", 3, now)).toBe(
      "needs_review",
    );
  });

  it("retries only failures known to happen before execution and caps attempts", () => {
    const guard = new ExecutionGuard();
    expect(guard.claim("intent-1", "payload-a", 2, now)).toBe("execute");
    guard.markSafeToRetry("intent-1", now);
    expect(guard.claim("intent-1", "payload-a", 2, now)).toBe("execute");
    guard.markSafeToRetry("intent-1", now);
    expect(guard.claim("intent-1", "payload-a", 2, now)).toBe("exhausted");
  });

  it("blocks claims after a session or global kill switch is revoked", () => {
    const guard = new ExecutionGuard();
    guard.revokeSession("session-1");
    expect(() =>
      guard.claim("intent-1", "payload-a", 2, now, "session-1"),
    ).toThrow("revoked");
    guard.activateKillSwitch();
    expect(() =>
      guard.claim("intent-2", "payload-b", 2, now, "session-2"),
    ).toThrow("kill switch");
  });
});
