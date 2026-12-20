import { describe, expect, it } from "vitest";

import { CodexAdapter } from "./adapter.js";
import { ProcessCodexConnectionFactory } from "./process-connection.js";

const live = process.env.CODEX_INTEGRATION === "1";

describe.skipIf(!live)("CodexAdapter live integration", () => {
  it("runs a real prompt against the pinned local app-server", async () => {
    const session = await new CodexAdapter(
      new ProcessCodexConnectionFactory(),
    ).startSession({
      sessionId: `live-${Date.now()}`,
      prompt: "Reply with exactly AGENTBRIDGE_LIVE_OK. Do not use tools.",
      workspacePath: process.cwd(),
    });
    const events = [];
    for await (const event of session.events) {
      events.push(event);
      if (event.type === "approval.requested") {
        await session.resolveApproval(event.payload.approvalId, "rejected");
      }
    }
    expect(events[0]?.type).toBe("session.started");
    expect(events.some(({ type }) => type === "assistant.message.delta")).toBe(
      true,
    );
    expect(events.at(-1)?.type).toBe("session.completed");
  }, 90_000);

  it("interrupts a real in-flight turn", async () => {
    const session = await new CodexAdapter(
      new ProcessCodexConnectionFactory(),
    ).startSession({
      sessionId: `cancel-${Date.now()}`,
      prompt:
        "Write the word AGENTBRIDGE_CANCEL_TARGET on 200 separate lines. Do not use tools.",
      workspacePath: process.cwd(),
    });
    const events = [];
    let cancellationSent = false;
    for await (const event of session.events) {
      events.push(event);
      if (event.type === "assistant.message.delta" && !cancellationSent) {
        cancellationSent = true;
        await session.cancel("Live cancellation test");
      }
    }
    expect(cancellationSent).toBe(true);
    expect(events.at(-1)?.type).toBe("session.cancelled");
  }, 90_000);
});
