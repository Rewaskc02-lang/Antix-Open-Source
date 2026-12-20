import type { EventEnvelope } from "@agentbridge/protocol";

import type { AgentAdapter, AgentSession } from "./adapter.js";
import type { StartSessionRequest } from "./adapter.js";

export interface ConformanceReport {
  passed: boolean;
  checks: readonly string[];
}

export async function runAdapterConformance(
  factory: (behavior: "complete" | "fail") => AgentAdapter,
): Promise<ConformanceReport> {
  const checks: string[] = [];
  const adapter = factory("complete");
  for (const capability of [
    "streaming",
    "approvals",
    "file_changes",
    "terminal_output",
    "cancellation",
  ] as const) {
    if (!adapter.capabilities.supports(capability)) {
      throw new Error(
        `Conformance requires declared capability: ${capability}`,
      );
    }
  }
  checks.push("capabilities");

  const success = await adapter.startSession(request("conformance-success"));
  const successEvents = await approveAndCollect(success, "conformance-success");
  assertOrdered(successEvents);
  if (successEvents.at(-1)?.type !== "session.completed") {
    throw new Error("Successful session did not complete");
  }
  checks.push("ordered-success", "approval");

  const failure = await factory("fail").startSession(
    request("conformance-failure"),
  );
  if ((await collect(failure.events)).at(-1)?.type !== "session.failed") {
    throw new Error("Failure scenario did not fail");
  }
  checks.push("failure");

  const cancelled = await factory("complete").startSession(
    request("conformance-cancel"),
  );
  await cancelled.cancel("Conformance cancellation");
  if ((await collect(cancelled.events)).at(-1)?.type !== "session.cancelled") {
    throw new Error("Cancellation scenario did not cancel");
  }
  checks.push("cancellation");

  return { passed: true, checks };
}

export async function runAdapterSessionConformance(
  adapter: AgentAdapter,
  sessionRequest: StartSessionRequest,
): Promise<ConformanceReport> {
  const checks: string[] = ["declared-capabilities"];
  const session = await adapter.startSession(sessionRequest);
  const events: EventEnvelope[] = [];
  for await (const event of session.events) {
    events.push(event);
    if (events.length > 10_000)
      throw new Error("Adapter emitted too many events");
    if (event.type === "approval.requested") {
      await session.resolveApproval(event.payload.approvalId, "approved");
    }
  }
  assertOrdered(events);
  checks.push("ordered-events");
  if (events[0]?.type !== "session.started") {
    throw new Error("Adapter session did not start");
  }
  const terminal = events.at(-1)?.type;
  if (
    !terminal ||
    !["session.completed", "session.failed", "session.cancelled"].includes(
      terminal,
    )
  ) {
    throw new Error("Adapter session did not reach a terminal event");
  }
  checks.push("terminal-event");
  if (events.some(({ type }) => type === "approval.requested"))
    checks.push("approval-round-trip");
  return { passed: true, checks };
}

async function approveAndCollect(
  session: AgentSession,
  sessionId: string,
): Promise<EventEnvelope[]> {
  const iterator = session.events[Symbol.asyncIterator]();
  const events: EventEnvelope[] = [];
  for (let index = 0; index < 4; index += 1) {
    const item = await iterator.next();
    if (item.done) throw new Error("Session ended before approval");
    events.push(item.value);
  }
  await session.resolveApproval(`${sessionId}-approval`, "approved");
  for await (const item of { [Symbol.asyncIterator]: () => iterator }) {
    events.push(item);
  }
  return events;
}

async function collect(
  events: AsyncIterable<EventEnvelope>,
): Promise<EventEnvelope[]> {
  const collected: EventEnvelope[] = [];
  for await (const event of events) collected.push(event);
  return collected;
}

function assertOrdered(events: readonly EventEnvelope[]): void {
  for (const [index, event] of events.entries()) {
    if (event.sequence !== index + 1) {
      throw new Error("Adapter events are not ordered");
    }
  }
}

function request(sessionId: string) {
  return {
    sessionId,
    prompt: "Run adapter conformance scenario",
    workspacePath: "/conformance/workspace",
  };
}
