import { describe, expect, it } from "vitest";

import type { EventEnvelope } from "./envelope.js";
import {
  DeliveryTracker,
  parseAcknowledgement,
  parseReplayRequest,
} from "./delivery.js";

function event(sequence: number, id = `event-${sequence}`): EventEnvelope {
  return {
    version: "1",
    id,
    sessionId: "session-1",
    sequence,
    occurredAt: "2026-11-27T10:00:00.000Z",
    type: "assistant.message.delta",
    payload: { text: String(sequence) },
  };
}

describe("DeliveryTracker", () => {
  it("accepts ordered events and advances the acknowledgement", () => {
    const tracker = new DeliveryTracker("session-1");

    expect(tracker.receive(event(1))).toEqual({
      status: "accepted",
      acknowledgement: {
        version: "1",
        sessionId: "session-1",
        throughSequence: 1,
      },
    });
    expect(tracker.receive(event(2)).status).toBe("accepted");
    expect(tracker.acknowledgement().throughSequence).toBe(2);
  });

  it("treats repeated ids and old sequences as harmless duplicates", () => {
    const tracker = new DeliveryTracker("session-1");
    tracker.receive(event(1));

    expect(tracker.receive(event(1))).toEqual({
      status: "duplicate",
      acknowledgement: expect.objectContaining({ throughSequence: 1 }),
    });
    expect(tracker.receive(event(1, "different-id")).status).toBe("duplicate");
  });

  it("detects a gap and provides a recoverable replay request", () => {
    const tracker = new DeliveryTracker("session-1");

    expect(tracker.receive(event(3))).toEqual({
      status: "gap",
      missing: { from: 1, to: 2 },
      replayRequest: {
        version: "1",
        sessionId: "session-1",
        afterSequence: 0,
      },
    });
    expect(tracker.acknowledgement().throughSequence).toBe(0);
  });

  it("recovers after missing events are replayed in order", () => {
    const tracker = new DeliveryTracker("session-1");

    expect(tracker.receive(event(3)).status).toBe("gap");
    expect(tracker.receive(event(1)).status).toBe("accepted");
    expect(tracker.receive(event(2)).status).toBe("accepted");
    expect(tracker.receive(event(3)).status).toBe("accepted");
    expect(tracker.acknowledgement().throughSequence).toBe(3);
  });

  it("rejects an event from another session", () => {
    const tracker = new DeliveryTracker("session-1");
    expect(() =>
      tracker.receive({ ...event(1), sessionId: "session-2" }),
    ).toThrow("session");
  });

  it("preserves ordering across deterministic sequence permutations", () => {
    const orders = [
      [1, 2, 3, 4],
      [2, 1, 2, 3, 4],
      [4, 1, 2, 3, 4],
      [1, 1, 3, 2, 3, 4],
    ];

    for (const order of orders) {
      const tracker = new DeliveryTracker("session-1");
      for (const sequence of order) tracker.receive(event(sequence));
      expect(tracker.acknowledgement().throughSequence).toBe(4);
    }
  });
});

describe("delivery control message validation", () => {
  it("parses strict acknowledgements and replay requests", () => {
    expect(
      parseAcknowledgement({
        version: "1",
        sessionId: "session-1",
        throughSequence: 0,
      }),
    ).toEqual({
      version: "1",
      sessionId: "session-1",
      throughSequence: 0,
    });
    expect(
      parseReplayRequest({
        version: "1",
        sessionId: "session-1",
        afterSequence: 4,
      }),
    ).toEqual({
      version: "1",
      sessionId: "session-1",
      afterSequence: 4,
    });
  });

  it.each([
    { version: "2", sessionId: "session-1", throughSequence: 0 },
    { version: "1", sessionId: "", throughSequence: 0 },
    { version: "1", sessionId: "session-1", throughSequence: -1 },
    {
      version: "1",
      sessionId: "session-1",
      throughSequence: 0,
      extra: true,
    },
  ])("rejects malformed acknowledgement %#", (message) => {
    expect(() => parseAcknowledgement(message)).toThrow();
  });
});
