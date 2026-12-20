import { describe, expect, it } from "vitest";

import {
  mergeReplay,
  readAcknowledgement,
  reconcileReplay,
  writeAcknowledgement,
} from "./event-cache.js";

describe("reconnect-safe event state", () => {
  it("orders replayed events and removes duplicates by sequence", () => {
    expect(
      mergeReplay(
        [{ seq: 2, type: "delta" }],
        [
          { seq: 1, type: "start" },
          { seq: 2, type: "delta" },
          { seq: 3, type: "done" },
        ],
      ),
    ).toEqual([
      { seq: 1, type: "start" },
      { seq: 2, type: "delta" },
      { seq: 3, type: "done" },
    ]);
  });

  it("acknowledges only the contiguous sequence before a replay gap", () => {
    expect(
      reconcileReplay(
        [{ seq: 1, type: "start" }],
        [
          { seq: 3, type: "done" },
          { seq: 2, type: "delta" },
          { seq: 5, type: "late" },
        ],
      ),
    ).toEqual({
      events: [
        { seq: 1, type: "start" },
        { seq: 2, type: "delta" },
        { seq: 3, type: "done" },
        { seq: 5, type: "late" },
      ],
      acknowledgedThrough: 3,
      replayAfter: 3,
    });
  });

  it("persists only the acknowledgement sequence, never event plaintext", () => {
    writeAcknowledgement("session-1", 14);
    expect(readAcknowledgement("session-1")).toBe(14);
    expect(JSON.stringify(sessionStorage)).not.toContain("prompt");
  });
});
