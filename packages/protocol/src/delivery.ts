import {
  PROTOCOL_VERSION,
  ProtocolValidationError,
  UnsupportedProtocolVersionError,
  type EventEnvelope,
} from "./envelope.js";

export interface Acknowledgement {
  version: typeof PROTOCOL_VERSION;
  sessionId: string;
  throughSequence: number;
}

export interface ReplayRequest {
  version: typeof PROTOCOL_VERSION;
  sessionId: string;
  afterSequence: number;
}

export type DeliveryResult =
  | { status: "accepted"; acknowledgement: Acknowledgement }
  | { status: "duplicate"; acknowledgement: Acknowledgement }
  | {
      status: "gap";
      missing: { from: number; to: number };
      replayRequest: ReplayRequest;
    };

export class DeliveryTracker {
  readonly #seenEventIds = new Set<string>();
  #throughSequence = 0;

  constructor(readonly sessionId: string) {
    if (sessionId.length === 0) {
      throw new ProtocolValidationError("sessionId must not be empty");
    }
  }

  receive(event: EventEnvelope): DeliveryResult {
    if (event.sessionId !== this.sessionId) {
      throw new ProtocolValidationError("event belongs to another session");
    }

    if (
      this.#seenEventIds.has(event.id) ||
      event.sequence <= this.#throughSequence
    ) {
      return { status: "duplicate", acknowledgement: this.acknowledgement() };
    }

    const nextSequence = this.#throughSequence + 1;
    if (event.sequence > nextSequence) {
      return {
        status: "gap",
        missing: { from: nextSequence, to: event.sequence - 1 },
        replayRequest: this.replayRequest(),
      };
    }

    this.#seenEventIds.add(event.id);
    this.#throughSequence = event.sequence;
    return { status: "accepted", acknowledgement: this.acknowledgement() };
  }

  acknowledgement(): Acknowledgement {
    return {
      version: PROTOCOL_VERSION,
      sessionId: this.sessionId,
      throughSequence: this.#throughSequence,
    };
  }

  replayRequest(): ReplayRequest {
    return {
      version: PROTOCOL_VERSION,
      sessionId: this.sessionId,
      afterSequence: this.#throughSequence,
    };
  }
}

export function parseAcknowledgement(value: unknown): Acknowledgement {
  const message = deliveryMessage(value, "throughSequence");
  return {
    version: PROTOCOL_VERSION,
    sessionId: message.sessionId,
    throughSequence: message.sequence,
  };
}

export function parseReplayRequest(value: unknown): ReplayRequest {
  const message = deliveryMessage(value, "afterSequence");
  return {
    version: PROTOCOL_VERSION,
    sessionId: message.sessionId,
    afterSequence: message.sequence,
  };
}

function deliveryMessage(
  value: unknown,
  sequenceField: "throughSequence" | "afterSequence",
): { sessionId: string; sequence: number } {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ProtocolValidationError("delivery message must be an object");
  }
  const message = value as Record<string, unknown>;
  const expectedKeys = ["sessionId", sequenceField, "version"].sort();
  const actualKeys = Object.keys(message).sort();
  if (
    actualKeys.length !== expectedKeys.length ||
    actualKeys.some((key, index) => key !== expectedKeys[index])
  ) {
    throw new ProtocolValidationError(
      "delivery message contains missing or unknown fields",
    );
  }
  if (message.version !== PROTOCOL_VERSION) {
    throw new UnsupportedProtocolVersionError(message.version);
  }
  if (typeof message.sessionId !== "string" || message.sessionId.length === 0) {
    throw new ProtocolValidationError("sessionId must not be empty");
  }
  const sequence = message[sequenceField];
  if (!Number.isSafeInteger(sequence) || (sequence as number) < 0) {
    throw new ProtocolValidationError(
      `${sequenceField} must be a non-negative safe integer`,
    );
  }
  return { sessionId: message.sessionId, sequence: sequence as number };
}
