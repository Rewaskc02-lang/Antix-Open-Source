import { describe, expect, it } from "vitest";

import { PROTOCOL_VERSION, parseEventEnvelope } from "./envelope.js";

const validEnvelope = {
  version: PROTOCOL_VERSION,
  id: "evt-1",
  sessionId: "session-1",
  sequence: 1,
  occurredAt: "2026-11-27T10:00:00.000Z",
  type: "session.started",
  payload: { adapterId: "fake" },
};

describe("parseEventEnvelope", () => {
  it("accepts a valid versioned envelope", () => {
    expect(parseEventEnvelope(validEnvelope)).toEqual(validEnvelope);
  });

  it.each([
    ["unknown version", { ...validEnvelope, version: "2" }],
    ["empty event id", { ...validEnvelope, id: "" }],
    ["invalid sequence", { ...validEnvelope, sequence: 0 }],
    ["invalid timestamp", { ...validEnvelope, occurredAt: "tomorrow" }],
    ["unknown event type", { ...validEnvelope, type: "agent.magic" }],
    ["wrong payload", { ...validEnvelope, payload: { adapterId: "" } }],
    ["extra envelope field", { ...validEnvelope, plaintextSecret: "nope" }],
  ])("rejects an envelope with %s", (_name, envelope) => {
    expect(() => parseEventEnvelope(envelope)).toThrow();
  });

  it.each([
    ["assistant.message.delta", { text: "hello" }],
    ["assistant.message.completed", { text: "hello" }],
    [
      "approval.requested",
      {
        approvalId: "approval-1",
        action: "write_file",
        reason: "Update the requested file",
        expiresAt: "2026-11-27T10:01:00.000Z",
      },
    ],
    ["approval.resolved", { approvalId: "approval-1", decision: "approved" }],
    ["file.changed", { path: "src/index.ts", change: "modified" }],
    ["terminal.output", { stream: "stdout", data: "done\n" }],
    ["session.completed", { summary: "Finished" }],
    [
      "session.failed",
      { code: "ADAPTER_FAILURE", message: "Fake failure", retryable: false },
    ],
    ["session.cancelled", { reason: "Requested by user" }],
  ])("validates the %s payload", (type, payload) => {
    expect(
      parseEventEnvelope({ ...validEnvelope, type, payload }).payload,
    ).toEqual(payload);
  });
});
