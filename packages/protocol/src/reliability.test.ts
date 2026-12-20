import { describe, expect, it } from "vitest";

import {
  OfflineCommandQueue,
  bindApproval,
  decideApproval,
  planNotifications,
  validateApprovalDecision,
} from "./reliability.js";

const now = new Date("2026-11-28T10:00:00.000Z");

describe("OfflineCommandQueue", () => {
  it("stores only encrypted command bodies and supports reorder and cancellation", () => {
    const queue = new OfflineCommandQueue();
    queue.enqueue({
      commandId: "cmd-1",
      sessionId: "session-1",
      idempotencyKey: "intent-1",
      ciphertext: "encrypted-one",
      nonce: "nonce-one",
      keyId: "key-1",
      createdAt: now.toISOString(),
      expiresAt: "2026-11-28T10:10:00.000Z",
    });
    queue.enqueue({
      commandId: "cmd-2",
      sessionId: "session-1",
      idempotencyKey: "intent-2",
      ciphertext: "encrypted-two",
      nonce: "nonce-two",
      keyId: "key-1",
      createdAt: now.toISOString(),
      expiresAt: "2026-11-28T10:10:00.000Z",
    });

    queue.move("cmd-2", 0);
    expect(queue.list(now).map(({ commandId }) => commandId)).toEqual([
      "cmd-2",
      "cmd-1",
    ]);
    expect(queue.cancel("cmd-1", now)).toBe(true);
    expect(queue.list(now).map(({ commandId }) => commandId)).toEqual([
      "cmd-2",
    ]);
    expect(JSON.stringify(queue.snapshot())).not.toContain("prompt");
  });

  it("deduplicates one intent and rejects a changed encrypted body", () => {
    const queue = new OfflineCommandQueue();
    const input = {
      commandId: "cmd-1",
      sessionId: "session-1",
      idempotencyKey: "intent-1",
      ciphertext: "encrypted-one",
      nonce: "nonce-one",
      keyId: "key-1",
      createdAt: now.toISOString(),
      expiresAt: "2026-11-28T10:10:00.000Z",
    };
    expect(queue.enqueue(input)).toBe("inserted");
    expect(queue.enqueue(input)).toBe("duplicate");
    expect(() =>
      queue.enqueue({ ...input, commandId: "cmd-2", ciphertext: "changed" }),
    ).toThrow("different payload");
  });

  it("expires stale commands before they can be leased", () => {
    const queue = new OfflineCommandQueue();
    queue.enqueue({
      commandId: "cmd-1",
      sessionId: "session-1",
      idempotencyKey: "intent-1",
      ciphertext: "encrypted",
      nonce: "nonce",
      keyId: "key-1",
      createdAt: now.toISOString(),
      expiresAt: "2026-11-28T10:00:01.000Z",
    });
    expect(queue.next(new Date("2026-11-28T10:00:02.000Z"))).toBeNull();
    expect(queue.snapshot()[0]?.status).toBe("expired");
  });
});

describe("approval binding", () => {
  it("accepts a decision only for the exact action before expiry", () => {
    const request = bindApproval({
      approvalId: "approval-1",
      sessionId: "session-1",
      commandId: "cmd-1",
      actionHash: "sha256:exact-action",
      requestedAt: now.toISOString(),
      expiresAt: "2026-11-28T10:05:00.000Z",
    });
    const decision = decideApproval(request, "approved", now);
    expect(validateApprovalDecision(request, decision, now)).toBe(true);
    expect(
      validateApprovalDecision(
        { ...request, actionHash: "sha256:changed-action" },
        decision,
        now,
      ),
    ).toBe(false);
    expect(
      validateApprovalDecision(
        request,
        decision,
        new Date("2026-11-28T10:06:00.000Z"),
      ),
    ).toBe(false);
  });
});

describe("privacy-safe notification planning", () => {
  it("batches quiet-hour events without sensitive content", () => {
    const planned = planNotifications(
      [
        { type: "approval_needed", sessionId: "session-1" },
        { type: "command_error", sessionId: "session-1" },
      ],
      { quietHours: { startHour: 22, endHour: 7 }, nowHour: 23 },
    );
    expect(planned).toEqual([
      {
        title: "Antix has 2 updates",
        body: "Open Antix to review them securely.",
        sessionId: "session-1",
        isBatched: true,
        deliverAfterHour: 7,
      },
    ]);
    expect(JSON.stringify(planned)).not.toContain("command_error");
  });
});
