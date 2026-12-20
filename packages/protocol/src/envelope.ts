export const PROTOCOL_VERSION = "1" as const;

export interface EventPayloadMap {
  "session.started": { adapterId: string };
  "assistant.message.delta": { text: string };
  "assistant.message.completed": { text: string };
  "approval.requested": {
    approvalId: string;
    action: string;
    reason: string;
    expiresAt: string;
  };
  "approval.resolved": {
    approvalId: string;
    decision: "approved" | "rejected";
  };
  "file.changed": {
    path: string;
    change: "created" | "modified" | "deleted";
  };
  "terminal.output": { stream: "stdout" | "stderr"; data: string };
  "session.completed": { summary: string };
  "session.failed": { code: string; message: string; retryable: boolean };
  "session.cancelled": { reason: string };
}

export type EventType = keyof EventPayloadMap;

type EventEnvelopeFor<T extends EventType> = {
  version: typeof PROTOCOL_VERSION;
  id: string;
  sessionId: string;
  sequence: number;
  occurredAt: string;
  type: T;
  payload: EventPayloadMap[T];
};

export type EventEnvelope = {
  [T in EventType]: EventEnvelopeFor<T>;
}[EventType];

type UnknownRecord = Record<string, unknown>;
type PayloadParser = (value: unknown) => UnknownRecord;

const payloadParsers: Record<EventType, PayloadParser> = {
  "session.started": (value) => {
    const payload = exactRecord(value, ["adapterId"]);
    return { adapterId: nonEmptyString(payload.adapterId, "adapterId") };
  },
  "assistant.message.delta": textPayload,
  "assistant.message.completed": textPayload,
  "approval.requested": (value) => {
    const payload = exactRecord(value, [
      "approvalId",
      "action",
      "reason",
      "expiresAt",
    ]);
    return {
      approvalId: nonEmptyString(payload.approvalId, "approvalId"),
      action: nonEmptyString(payload.action, "action"),
      reason: nonEmptyString(payload.reason, "reason"),
      expiresAt: isoTimestamp(payload.expiresAt, "expiresAt"),
    };
  },
  "approval.resolved": (value) => {
    const payload = exactRecord(value, ["approvalId", "decision"]);
    return {
      approvalId: nonEmptyString(payload.approvalId, "approvalId"),
      decision: oneOf(payload.decision, ["approved", "rejected"], "decision"),
    };
  },
  "file.changed": (value) => {
    const payload = exactRecord(value, ["path", "change"]);
    return {
      path: nonEmptyString(payload.path, "path"),
      change: oneOf(
        payload.change,
        ["created", "modified", "deleted"],
        "change",
      ),
    };
  },
  "terminal.output": (value) => {
    const payload = exactRecord(value, ["stream", "data"]);
    return {
      stream: oneOf(payload.stream, ["stdout", "stderr"], "stream"),
      data: stringValue(payload.data, "data"),
    };
  },
  "session.completed": (value) => {
    const payload = exactRecord(value, ["summary"]);
    return { summary: stringValue(payload.summary, "summary") };
  },
  "session.failed": (value) => {
    const payload = exactRecord(value, ["code", "message", "retryable"]);
    if (typeof payload.retryable !== "boolean") {
      throw new ProtocolValidationError("retryable must be a boolean");
    }
    return {
      code: nonEmptyString(payload.code, "code"),
      message: nonEmptyString(payload.message, "message"),
      retryable: payload.retryable,
    };
  },
  "session.cancelled": (value) => {
    const payload = exactRecord(value, ["reason"]);
    return { reason: nonEmptyString(payload.reason, "reason") };
  },
};

export class ProtocolValidationError extends Error {
  readonly code = "INVALID_PROTOCOL_MESSAGE";

  constructor(message: string) {
    super(message);
    this.name = "ProtocolValidationError";
  }
}

export class UnsupportedProtocolVersionError extends ProtocolValidationError {
  readonly supportedVersions = [PROTOCOL_VERSION] as const;

  constructor(readonly receivedVersion: unknown) {
    super(`Unsupported protocol version: ${String(receivedVersion)}`);
    this.name = "UnsupportedProtocolVersionError";
  }
}

export function parseEventEnvelope(value: unknown): EventEnvelope {
  const envelope = exactRecord(value, [
    "version",
    "id",
    "sessionId",
    "sequence",
    "occurredAt",
    "type",
    "payload",
  ]);

  if (envelope.version !== PROTOCOL_VERSION) {
    throw new UnsupportedProtocolVersionError(envelope.version);
  }

  const type = eventType(envelope.type);
  const sequence = envelope.sequence;
  if (!Number.isSafeInteger(sequence) || (sequence as number) < 1) {
    throw new ProtocolValidationError(
      "sequence must be a positive safe integer",
    );
  }

  return {
    version: PROTOCOL_VERSION,
    id: boundedId(envelope.id, "id"),
    sessionId: boundedId(envelope.sessionId, "sessionId"),
    sequence: sequence as number,
    occurredAt: isoTimestamp(envelope.occurredAt, "occurredAt"),
    type,
    payload: payloadParsers[type](envelope.payload),
  } as EventEnvelope;
}

function textPayload(value: unknown): UnknownRecord {
  const payload = exactRecord(value, ["text"]);
  return { text: stringValue(payload.text, "text") };
}

function exactRecord(value: unknown, keys: readonly string[]): UnknownRecord {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ProtocolValidationError("value must be an object");
  }
  const record = value as UnknownRecord;
  const actualKeys = Object.keys(record).sort();
  const expectedKeys = [...keys].sort();
  if (
    actualKeys.length !== expectedKeys.length ||
    actualKeys.some((key, index) => key !== expectedKeys[index])
  ) {
    throw new ProtocolValidationError(
      "object contains missing or unknown fields",
    );
  }
  return record;
}

function eventType(value: unknown): EventType {
  if (typeof value !== "string" || !(value in payloadParsers)) {
    throw new ProtocolValidationError("type is not a supported event type");
  }
  return value as EventType;
}

function stringValue(value: unknown, field: string): string {
  if (typeof value !== "string") {
    throw new ProtocolValidationError(`${field} must be a string`);
  }
  return value;
}

function nonEmptyString(value: unknown, field: string): string {
  const result = stringValue(value, field);
  if (result.length === 0) {
    throw new ProtocolValidationError(`${field} must not be empty`);
  }
  return result;
}

function boundedId(value: unknown, field: string): string {
  const result = nonEmptyString(value, field);
  if (result.length > 128) {
    throw new ProtocolValidationError(`${field} is too long`);
  }
  return result;
}

function isoTimestamp(value: unknown, field: string): string {
  const result = stringValue(value, field);
  const date = new Date(result);
  if (Number.isNaN(date.valueOf()) || date.toISOString() !== result) {
    throw new ProtocolValidationError(`${field} must be an ISO timestamp`);
  }
  return result;
}

function oneOf<const T extends string>(
  value: unknown,
  allowed: readonly T[],
  field: string,
): T {
  if (typeof value !== "string" || !allowed.includes(value as T)) {
    throw new ProtocolValidationError(`${field} has an unsupported value`);
  }
  return value as T;
}
