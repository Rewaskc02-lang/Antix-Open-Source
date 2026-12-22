import { describe, expect, it } from "vitest";

import { reconcileReplay } from "./event-cache.js";

describe("recovery across reconnects", () => {
  it("advances through buffered events when a gap closes", () => {
    const start = { seq: 1, type: "start" };
    const delta = { seq: 2, type: "delta" };
    const done = { seq: 3, type: "done" };

    const first = reconcileReplay([start], [done]);
    expect(first.events).toEqual([start, done]);
    expect(first.replayAfter).toBe(1);

    const second = reconcileReplay(first.events, [delta, start]);
    expect(second.events).toEqual([start, delta, done]);
    expect(second.acknowledgedThrough).toBe(3);
    expect(second.replayAfter).toBe(3);

    const repeated = reconcileReplay(second.events, [done, delta]);
    expect(repeated).toEqual(second);
  });
});
