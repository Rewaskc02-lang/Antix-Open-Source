import {
  parseEventEnvelope,
  type EventEnvelope,
  type EventPayloadMap,
  type EventType,
} from "@agentbridge/protocol";

import {
  ADAPTER_CAPABILITIES,
  CapabilityRegistry,
  type AgentAdapter,
  type AgentSession,
  type ApprovalDecision,
  type StartSessionRequest,
} from "./adapter.js";

export interface FakeAdapterOptions {
  behavior?: "complete" | "fail";
}

export class FakeAgentAdapter implements AgentAdapter {
  readonly id = "fake";
  readonly capabilities = new CapabilityRegistry(ADAPTER_CAPABILITIES);
  readonly #behavior: "complete" | "fail";

  constructor(options: FakeAdapterOptions = {}) {
    this.#behavior = options.behavior ?? "complete";
  }

  async startSession(request: StartSessionRequest): Promise<AgentSession> {
    validateRequest(request);
    return new FakeAgentSession(request, this.capabilities, this.#behavior);
  }
}

class FakeAgentSession implements AgentSession {
  readonly events: AsyncIterable<EventEnvelope>;
  #decision?: ApprovalDecision;
  #cancelReason?: string;

  constructor(
    private readonly request: StartSessionRequest,
    private readonly capabilities: CapabilityRegistry,
    private readonly behavior: "complete" | "fail",
  ) {
    this.events = this.stream();
  }

  async resolveApproval(
    approvalId: string,
    decision: ApprovalDecision,
  ): Promise<void> {
    this.capabilities.require("approvals");
    if (approvalId !== `${this.request.sessionId}-approval`) {
      throw new Error("Unknown approval request");
    }
    if (this.#decision !== undefined) {
      throw new Error("Approval has already been resolved");
    }
    this.#decision = decision;
  }

  async cancel(reason: string): Promise<void> {
    this.capabilities.require("cancellation");
    if (reason.length === 0) throw new Error("Cancellation reason is required");
    this.#cancelReason = reason;
  }

  private async *stream(): AsyncGenerator<EventEnvelope> {
    let sequence = 1;
    const emit = <T extends EventType>(
      type: T,
      payload: EventPayloadMap[T],
    ): EventEnvelope =>
      event(this.request.sessionId, sequence++, type, payload);

    yield emit("session.started", { adapterId: "fake" });
    if (this.#cancelReason) {
      yield emit("session.cancelled", { reason: this.#cancelReason });
      return;
    }

    this.capabilities.require("streaming");
    yield emit("assistant.message.delta", { text: "Working on the request." });
    yield emit("assistant.message.completed", {
      text: "The deterministic plan is ready.",
    });

    if (this.behavior === "fail") {
      yield emit("session.failed", {
        code: "FAKE_ADAPTER_FAILURE",
        message: "Failure requested by the deterministic test scenario.",
        retryable: false,
      });
      return;
    }

    this.capabilities.require("approvals");
    const approvalId = `${this.request.sessionId}-approval`;
    yield emit("approval.requested", {
      approvalId,
      action: "write_file",
      reason: "Apply the deterministic fake change.",
      expiresAt: "2026-11-27T10:05:00.000Z",
    });

    if (this.#cancelReason) {
      yield emit("session.cancelled", { reason: this.#cancelReason });
      return;
    }
    if (this.#decision === undefined) {
      yield emit("session.failed", {
        code: "APPROVAL_NOT_RESOLVED",
        message: "The approval must be resolved before execution continues.",
        retryable: false,
      });
      return;
    }

    yield emit("approval.resolved", {
      approvalId,
      decision: this.#decision,
    });
    if (this.#decision === "rejected") {
      yield emit("session.failed", {
        code: "APPROVAL_REJECTED",
        message: "The requested action was rejected.",
        retryable: false,
      });
      return;
    }

    this.capabilities.require("file_changes");
    yield emit("file.changed", { path: "src/example.ts", change: "modified" });
    this.capabilities.require("terminal_output");
    yield emit("terminal.output", { stream: "stdout", data: "tests passed\n" });
    yield emit("session.completed", { summary: "Fake session completed." });
  }
}

function event<T extends EventType>(
  sessionId: string,
  sequence: number,
  type: T,
  payload: EventPayloadMap[T],
): EventEnvelope {
  return parseEventEnvelope({
    version: "1",
    id: `${sessionId}-event-${sequence}`,
    sessionId,
    sequence,
    occurredAt: new Date(
      Date.parse("2026-11-27T10:00:00.000Z") + (sequence - 1) * 1000,
    ).toISOString(),
    type,
    payload,
  });
}

function validateRequest(request: StartSessionRequest): void {
  if (
    request.sessionId.length === 0 ||
    request.prompt.length === 0 ||
    request.workspacePath.length === 0
  ) {
    throw new Error("Session id, prompt, and workspace path are required");
  }
}
