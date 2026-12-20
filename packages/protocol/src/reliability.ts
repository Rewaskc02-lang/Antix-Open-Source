import { ProtocolValidationError } from "./envelope.js";

export type OfflineCommandStatus = "queued" | "cancelled" | "expired";

export interface EncryptedOfflineCommandInput {
  readonly commandId: string;
  readonly sessionId: string;
  readonly idempotencyKey: string;
  readonly ciphertext: string;
  readonly nonce: string;
  readonly keyId: string;
  readonly createdAt: string;
  readonly expiresAt: string;
}

export interface EncryptedOfflineCommand extends EncryptedOfflineCommandInput {
  readonly status: OfflineCommandStatus;
}

export class OfflineCommandQueue {
  readonly #commands: EncryptedOfflineCommand[] = [];

  enqueue(input: EncryptedOfflineCommandInput): "inserted" | "duplicate" {
    validateOfflineCommand(input);
    const duplicate = this.#commands.find(
      ({ idempotencyKey }) => idempotencyKey === input.idempotencyKey,
    );
    if (duplicate) {
      if (!sameIntent(duplicate, input)) {
        throw new ProtocolValidationError(
          "idempotency key reused with a different payload",
        );
      }
      return "duplicate";
    }
    if (this.#commands.some(({ commandId }) => commandId === input.commandId)) {
      throw new ProtocolValidationError("commandId must be unique");
    }
    this.#commands.push({ ...input, status: "queued" });
    return "inserted";
  }

  list(now: Date): readonly EncryptedOfflineCommand[] {
    this.expire(now);
    return this.#commands.filter(({ status }) => status === "queued");
  }

  snapshot(): readonly EncryptedOfflineCommand[] {
    return this.#commands.map((command) => ({ ...command }));
  }

  next(now: Date): EncryptedOfflineCommand | null {
    return this.list(now)[0] ?? null;
  }

  move(commandId: string, index: number): void {
    if (!Number.isSafeInteger(index) || index < 0) {
      throw new ProtocolValidationError("queue index must be non-negative");
    }
    const currentIndex = this.#commands.findIndex(
      (command) =>
        command.commandId === commandId && command.status === "queued",
    );
    if (currentIndex < 0)
      throw new ProtocolValidationError("command not queued");
    const [command] = this.#commands.splice(currentIndex, 1);
    if (!command) throw new ProtocolValidationError("command not queued");
    this.#commands.splice(Math.min(index, this.#commands.length), 0, command);
  }

  cancel(commandId: string, now: Date): boolean {
    assertValidDate(now, "now");
    const index = this.#commands.findIndex(
      (command) =>
        command.commandId === commandId && command.status === "queued",
    );
    if (index < 0) return false;
    const command = this.#commands[index];
    if (!command) return false;
    this.#commands[index] = { ...command, status: "cancelled" };
    return true;
  }

  private expire(now: Date): void {
    assertValidDate(now, "now");
    for (let index = 0; index < this.#commands.length; index += 1) {
      const command = this.#commands[index];
      if (
        command?.status === "queued" &&
        Date.parse(command.expiresAt) <= now.valueOf()
      ) {
        this.#commands[index] = { ...command, status: "expired" };
      }
    }
  }
}

export interface ApprovalBinding {
  readonly approvalId: string;
  readonly sessionId: string;
  readonly commandId: string;
  readonly actionHash: string;
  readonly requestedAt: string;
  readonly expiresAt: string;
}

export interface BoundApprovalDecision {
  readonly approvalId: string;
  readonly actionHash: string;
  readonly decision: "approved" | "rejected";
  readonly decidedAt: string;
}

export function bindApproval(input: ApprovalBinding): ApprovalBinding {
  for (const [field, value] of Object.entries(input)) {
    if (typeof value !== "string" || value.length === 0 || value.length > 256) {
      throw new ProtocolValidationError(`${field} must be 1-256 characters`);
    }
  }
  const requestedAt = parseTimestamp(input.requestedAt, "requestedAt");
  const expiresAt = parseTimestamp(input.expiresAt, "expiresAt");
  if (expiresAt <= requestedAt) {
    throw new ProtocolValidationError("approval expiry must follow request");
  }
  return { ...input };
}

export function decideApproval(
  request: ApprovalBinding,
  decision: BoundApprovalDecision["decision"],
  now: Date,
): BoundApprovalDecision {
  assertValidDate(now, "now");
  return {
    approvalId: request.approvalId,
    actionHash: request.actionHash,
    decision,
    decidedAt: now.toISOString(),
  };
}

export function validateApprovalDecision(
  request: ApprovalBinding,
  decision: BoundApprovalDecision,
  now: Date,
): boolean {
  assertValidDate(now, "now");
  return (
    request.approvalId === decision.approvalId &&
    request.actionHash === decision.actionHash &&
    Date.parse(request.expiresAt) > now.valueOf() &&
    Date.parse(decision.decidedAt) <= now.valueOf()
  );
}

export type NotificationEvent = {
  readonly type: "approval_needed" | "command_completed" | "command_error";
  readonly sessionId: string;
};

export interface PlannedNotification {
  readonly title: string;
  readonly body: string;
  readonly sessionId: string;
  readonly isBatched: boolean;
  readonly deliverAfterHour?: number;
}

export function planNotifications(
  events: readonly NotificationEvent[],
  options: {
    readonly quietHours: {
      readonly startHour: number;
      readonly endHour: number;
    };
    readonly nowHour: number;
  },
): readonly PlannedNotification[] {
  if (events.length === 0) return [];
  const { startHour, endHour } = options.quietHours;
  const isQuiet =
    startHour > endHour
      ? options.nowHour >= startHour || options.nowHour < endHour
      : options.nowHour >= startHour && options.nowHour < endHour;
  if (isQuiet) {
    return [
      {
        title: `Antix has ${events.length} update${events.length === 1 ? "" : "s"}`,
        body: "Open Antix to review them securely.",
        sessionId: events[0]?.sessionId ?? "",
        isBatched: true,
        deliverAfterHour: endHour,
      },
    ];
  }
  return events.map((event) => ({
    title:
      event.type === "approval_needed"
        ? "Antix needs your decision"
        : event.type === "command_completed"
          ? "Antix task finished"
          : "Antix task needs attention",
    body: "Open Antix to view the encrypted session.",
    sessionId: event.sessionId,
    isBatched: false,
  }));
}

function validateOfflineCommand(input: EncryptedOfflineCommandInput): void {
  for (const field of [
    "commandId",
    "sessionId",
    "idempotencyKey",
    "ciphertext",
    "nonce",
    "keyId",
  ] as const) {
    const value = input[field];
    if (value.length === 0 || value.length > 512 * 1024) {
      throw new ProtocolValidationError(`${field} has an invalid length`);
    }
  }
  const createdAt = parseTimestamp(input.createdAt, "createdAt");
  const expiresAt = parseTimestamp(input.expiresAt, "expiresAt");
  if (expiresAt <= createdAt) {
    throw new ProtocolValidationError("expiresAt must be after createdAt");
  }
}

function sameIntent(
  existing: EncryptedOfflineCommand,
  input: EncryptedOfflineCommandInput,
): boolean {
  return (
    existing.commandId === input.commandId &&
    existing.sessionId === input.sessionId &&
    existing.ciphertext === input.ciphertext &&
    existing.nonce === input.nonce &&
    existing.keyId === input.keyId &&
    existing.createdAt === input.createdAt &&
    existing.expiresAt === input.expiresAt
  );
}

function parseTimestamp(value: string, field: string): number {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.valueOf()) || parsed.toISOString() !== value) {
    throw new ProtocolValidationError(`${field} must be an ISO timestamp`);
  }
  return parsed.valueOf();
}

function assertValidDate(value: Date, field: string): void {
  if (Number.isNaN(value.valueOf())) {
    throw new ProtocolValidationError(`${field} must be a valid date`);
  }
}
