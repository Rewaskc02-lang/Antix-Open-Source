import { describe, expect, it } from "vitest";

import { parsePushPayload, sessionPath } from "./notifications.js";

describe("Web Push privacy boundary", () => {
  it("creates fixed privacy-safe text and an encoded session route", () => {
    const notification = parsePushPayload({
      type: "approval_needed",
      sessionId: "session-1",
    });
    expect(notification).toEqual({
      title: "Antix needs your decision",
      body: "Open Antix to review it securely.",
      sessionId: "session-1",
    });
    expect(sessionPath(notification.sessionId)).toBe("/?session=session-1");
  });

  it("rejects injected text and malformed session identifiers", () => {
    expect(() =>
      parsePushPayload({
        type: "command_error",
        sessionId: "session-1",
        body: "secret command output",
      }),
    ).toThrow("Invalid push payload");
    expect(() =>
      parsePushPayload({ type: "command_error", sessionId: "../admin" }),
    ).toThrow("Invalid push payload");
  });
});
