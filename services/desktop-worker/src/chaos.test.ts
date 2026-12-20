import { describe, expect, it } from "vitest";

import { ExecutionGuard } from "./execution-guard.js";

const now = new Date("2026-11-28T10:00:00.000Z");

describe("Phase 9 chaos recovery", () => {
  it("executes at most once through duplicate and reordered delivery storms", () => {
    const guard = new ExecutionGuard();
    let executionCount = 0;
    const deliveries = Array.from({ length: 100 }, (_, index) => index).sort(
      (left, right) => (left % 7) - (right % 7),
    );

    for (let delivery = 0; delivery < deliveries.length; delivery += 1) {
      const claim = guard.claim("stable-intent", "exact-payload", 3, now);
      if (claim !== "execute") continue;
      executionCount += 1;
      guard.markStarted("stable-intent", now);
      guard.markCompleted("stable-intent", now);
    }

    expect(executionCount).toBe(1);
    expect(guard.record("stable-intent")).toMatchObject({
      attempts: 1,
      state: "completed",
    });
  });

  it("retries a pre-start network drop but quarantines a post-start crash", () => {
    const beforeStart = new ExecutionGuard();
    beforeStart.claim("safe-retry", "payload", 2, now);
    const relayRestart = ExecutionGuard.restore(beforeStart.snapshot());
    expect(relayRestart.recoverInterrupted(now)).toEqual([]);
    expect(relayRestart.claim("safe-retry", "payload", 2, now)).toBe("execute");

    const afterStart = new ExecutionGuard();
    afterStart.claim("uncertain", "payload", 2, now);
    afterStart.markStarted("uncertain", now);
    const workerRestart = ExecutionGuard.restore(afterStart.snapshot());
    expect(workerRestart.recoverInterrupted(now)).toEqual(["uncertain"]);
    expect(workerRestart.claim("uncertain", "payload", 2, now)).toBe(
      "needs_review",
    );
  });
});
