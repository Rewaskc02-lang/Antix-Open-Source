import {
  parseEventEnvelope,
  type EventEnvelope,
  type EventType,
} from "@agentbridge/protocol";

type JsonRecord = Record<string, unknown>;

export class CodexProtocolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CodexProtocolError";
  }
}

export class CodexEventMapper {
  #sequence = 0;
  #outputBytes = 0;
  readonly #streamedCommandItems = new Set<string>();

  constructor(
    readonly sessionId: string,
    private readonly clock: () => Date = () => new Date(),
    private readonly maxDeltaBytes = 256 * 1024,
    private readonly maxSessionOutputBytes = 8 * 1024 * 1024,
  ) {}

  started(): EventEnvelope {
    return this.event("session.started", { adapterId: "codex" });
  }

  map(message: unknown): EventEnvelope | readonly EventEnvelope[] | null {
    const notification = record(message);
    const method = string(notification.method);
    const params = record(notification.params);

    switch (method) {
      case "item/agentMessage/delta":
        return this.event("assistant.message.delta", {
          text: this.boundedString(params.delta),
        });
      case "item/commandExecution/outputDelta":
        if (typeof params.itemId === "string")
          this.#streamedCommandItems.add(params.itemId);
        return this.event("terminal.output", {
          stream: "stdout",
          data: this.boundedString(params.delta),
        });
      case "item/completed":
        return this.mapCompletedItem(params.item);
      case "turn/completed":
        return this.mapCompletedTurn(params.turn);
      case "turn/started":
      case "item/started":
      case "turn/diff/updated":
      case "serverRequest/resolved":
        return null;
      default:
        return null;
    }
  }

  approvalRequested(
    approvalId: string,
    action: string,
    reason: string,
    expiresAt: Date,
  ): EventEnvelope {
    return this.event("approval.requested", {
      approvalId,
      action,
      reason,
      expiresAt: expiresAt.toISOString(),
    });
  }

  approvalResolved(
    approvalId: string,
    decision: "approved" | "rejected",
  ): EventEnvelope {
    return this.event("approval.resolved", { approvalId, decision });
  }

  failed(code = "CODEX_PROTOCOL_ERROR"): EventEnvelope {
    return this.event("session.failed", {
      code,
      message: "Codex returned invalid output.",
      retryable: false,
    });
  }

  private mapCompletedItem(
    value: unknown,
  ): EventEnvelope | readonly EventEnvelope[] | null {
    const item = record(value);
    const type = string(item.type);
    if (type === "agentMessage") {
      return this.event("assistant.message.completed", {
        text: this.boundedString(item.text),
      });
    }
    if (type === "commandExecution") {
      if (
        typeof item.id === "string" &&
        this.#streamedCommandItems.has(item.id)
      )
        return null;
      if (item.aggregatedOutput === null || item.aggregatedOutput === undefined)
        return null;
      return this.event("terminal.output", {
        stream: "stdout",
        data: this.boundedString(item.aggregatedOutput),
      });
    }
    if (type !== "fileChange") return null;
    if (!Array.isArray(item.changes)) throw malformed();
    return item.changes.map((value) => {
      const change = record(value);
      const kind = record(change.kind);
      const kindType = string(kind.type);
      const mapped =
        kindType === "add"
          ? "created"
          : kindType === "delete"
            ? "deleted"
            : kindType === "update"
              ? "modified"
              : null;
      if (!mapped) throw malformed();
      return this.event("file.changed", {
        path: this.boundedString(change.path),
        change: mapped,
      });
    });
  }

  private mapCompletedTurn(value: unknown): EventEnvelope {
    const turn = record(value);
    const status = string(turn.status);
    if (status === "completed")
      return this.event("session.completed", {
        summary: "Codex turn completed.",
      });
    if (status === "interrupted")
      return this.event("session.cancelled", {
        reason: "Codex turn was interrupted.",
      });
    if (status === "failed") {
      return this.event("session.failed", {
        code: "CODEX_TURN_FAILED",
        message: "The Codex turn failed.",
        retryable: false,
      });
    }
    throw malformed();
  }

  private boundedString(value: unknown): string {
    const result = string(value);
    if (Buffer.byteLength(result, "utf8") > this.maxDeltaBytes) {
      throw new CodexProtocolError(
        `Codex output exceeds ${this.maxDeltaBytes} bytes`,
      );
    }
    this.#outputBytes += Buffer.byteLength(result, "utf8");
    if (this.#outputBytes > this.maxSessionOutputBytes) {
      throw new CodexProtocolError(
        `Codex session output exceeds ${this.maxSessionOutputBytes} bytes`,
      );
    }
    return result;
  }

  private event<T extends EventType>(
    type: T,
    payload: EventEnvelope["payload"],
  ): EventEnvelope {
    this.#sequence += 1;
    return parseEventEnvelope({
      version: "1",
      id: `${this.sessionId}-codex-${this.#sequence}`,
      sessionId: this.sessionId,
      sequence: this.#sequence,
      occurredAt: this.clock().toISOString(),
      type,
      payload,
    });
  }
}

function record(value: unknown): JsonRecord {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw malformed();
  return value as JsonRecord;
}

function string(value: unknown): string {
  if (typeof value !== "string") throw malformed();
  return value;
}

function malformed(): CodexProtocolError {
  return new CodexProtocolError("Malformed Codex notification");
}
