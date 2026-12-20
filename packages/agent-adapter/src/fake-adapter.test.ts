import { describe, expect, it } from "vitest";

import type { EventEnvelope } from "@agentbridge/protocol";

import {
  runAdapterConformance,
  runAdapterSessionConformance,
} from "./conformance.js";
import { FakeAgentAdapter } from "./fake-adapter.js";

async function finishApprovedSession(): Promise<EventEnvelope[]> {
  const session = await new FakeAgentAdapter().startSession({
    sessionId: "session-1",
    prompt: "Make the requested update",
    workspacePath: "/safe/workspace",
  });
  const iterator = session.events[Symbol.asyncIterator]();
  const events: EventEnvelope[] = [];

  for (let index = 0; index < 4; index += 1) {
    const item = await iterator.next();
    if (!item.done) events.push(item.value);
  }
  await session.resolveApproval("session-1-approval", "approved");
  for await (const event of { [Symbol.asyncIterator]: () => iterator }) {
    events.push(event);
  }
  return events;
}

describe("FakeAgentAdapter", () => {
  it("passes the capability-aware session conformance flow", async () => {
    await expect(
      runAdapterSessionConformance(new FakeAgentAdapter(), {
        sessionId: "session-conformance-live",
        prompt: "Run conformance",
        workspacePath: "/workspace",
      }),
    ).resolves.toMatchObject({ passed: true });
  });
  it("streams every successful MVP event in deterministic order", async () => {
    const first = await finishApprovedSession();
    const second = await finishApprovedSession();

    expect(second).toEqual(first);
    expect(first.map((event) => event.type)).toEqual([
      "session.started",
      "assistant.message.delta",
      "assistant.message.completed",
      "approval.requested",
      "approval.resolved",
      "file.changed",
      "terminal.output",
      "session.completed",
    ]);
    expect(first.map((event) => event.sequence)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8,
    ]);
  });

  it("reports deterministic adapter failure on demand", async () => {
    const session = await new FakeAgentAdapter({
      behavior: "fail",
    }).startSession({
      sessionId: "session-fail",
      prompt: "fail",
      workspacePath: "/safe/workspace",
    });
    const events: EventEnvelope[] = [];
    for await (const event of session.events) events.push(event);

    expect(events.at(-1)).toEqual(
      expect.objectContaining({ type: "session.failed" }),
    );
  });

  it("cancels on demand without producing later side effects", async () => {
    const session = await new FakeAgentAdapter().startSession({
      sessionId: "session-cancel",
      prompt: "cancel",
      workspacePath: "/safe/workspace",
    });
    await session.cancel("Requested by user");
    const events: EventEnvelope[] = [];
    for await (const event of session.events) events.push(event);

    expect(events.map((event) => event.type)).toEqual([
      "session.started",
      "session.cancelled",
    ]);
  });

  it("passes the published adapter conformance kit", async () => {
    const report = await runAdapterConformance(
      (behavior) => new FakeAgentAdapter({ behavior }),
    );

    expect(report.passed).toBe(true);
    expect(report.checks).toEqual([
      "capabilities",
      "ordered-success",
      "approval",
      "failure",
      "cancellation",
    ]);
  });
});
