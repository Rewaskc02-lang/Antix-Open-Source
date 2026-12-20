import { ProtocolValidationError } from "./envelope.js";

export type CommandStatus =
  | "queued"
  | "leased"
  | "running"
  | "awaiting_approval"
  | "completed"
  | "failed"
  | "cancelled"
  | "expired"
  | "needs_review";

export interface CommandLease {
  ownerId: string;
  expiresAt: string;
}

export interface CommandRecord {
  id: string;
  sessionId: string;
  idempotencyKey: string;
  createdAt: string;
  expiresAt: string;
  status: CommandStatus;
  updatedAt: string;
  lease?: CommandLease;
}

export interface CreateCommandInput {
  id: string;
  sessionId: string;
  idempotencyKey: string;
  createdAt: string;
  expiresAt: string;
}

const legalTransitions: Record<CommandStatus, readonly CommandStatus[]> = {
  queued: ["leased", "cancelled", "expired"],
  leased: ["queued", "running", "cancelled", "expired", "needs_review"],
  running: [
    "awaiting_approval",
    "completed",
    "failed",
    "cancelled",
    "needs_review",
  ],
  awaiting_approval: [
    "running",
    "failed",
    "cancelled",
    "expired",
    "needs_review",
  ],
  completed: [],
  failed: [],
  cancelled: [],
  expired: [],
  needs_review: [],
};

export class IllegalCommandTransitionError extends Error {
  constructor(
    readonly from: CommandStatus,
    readonly to: CommandStatus,
  ) {
    super(`Illegal command transition: ${from} -> ${to}`);
    this.name = "IllegalCommandTransitionError";
  }
}

export function createCommand(input: CreateCommandInput): CommandRecord {
  requireIdentifier(input.id, "id");
  requireIdentifier(input.sessionId, "sessionId");
  requireIdentifier(input.idempotencyKey, "idempotencyKey");
  const createdAt = timestamp(input.createdAt, "createdAt");
  const expiresAt = timestamp(input.expiresAt, "expiresAt");
  if (expiresAt.valueOf() <= createdAt.valueOf()) {
    throw new ProtocolValidationError("expiresAt must be after createdAt");
  }
  return {
    ...input,
    status: "queued",
    updatedAt: input.createdAt,
  };
}

export function acquireCommandLease(
  command: CommandRecord,
  ownerId: string,
  leaseExpiresAt: Date,
  now: Date,
): CommandRecord {
  requireIdentifier(ownerId, "ownerId");
  assertValidDate(now, "now");
  assertValidDate(leaseExpiresAt, "leaseExpiresAt");
  if (command.status !== "queued") {
    throw new IllegalCommandTransitionError(command.status, "leased");
  }
  if (now.valueOf() >= Date.parse(command.expiresAt)) {
    throw new ProtocolValidationError("command has expired");
  }
  if (leaseExpiresAt.valueOf() <= now.valueOf()) {
    throw new ProtocolValidationError("lease must expire in the future");
  }
  if (leaseExpiresAt.valueOf() > Date.parse(command.expiresAt)) {
    throw new ProtocolValidationError("lease cannot outlive the command");
  }
  return {
    ...command,
    status: "leased",
    updatedAt: now.toISOString(),
    lease: { ownerId, expiresAt: leaseExpiresAt.toISOString() },
  };
}

export function transitionCommand(
  command: CommandRecord,
  nextStatus: CommandStatus,
  now: Date,
): CommandRecord {
  assertValidDate(now, "now");
  if (!legalTransitions[command.status].includes(nextStatus)) {
    throw new IllegalCommandTransitionError(command.status, nextStatus);
  }
  if (
    (nextStatus === "running" || nextStatus === "awaiting_approval") &&
    (!command.lease || now.valueOf() >= Date.parse(command.lease.expiresAt))
  ) {
    throw new ProtocolValidationError("active lease required");
  }

  const keepsLease =
    nextStatus === "leased" ||
    nextStatus === "running" ||
    nextStatus === "awaiting_approval";
  if (keepsLease) {
    return {
      ...command,
      status: nextStatus,
      updatedAt: now.toISOString(),
    };
  }
  const withoutLease = { ...command };
  delete withoutLease.lease;
  return {
    ...withoutLease,
    status: nextStatus,
    updatedAt: now.toISOString(),
  };
}

export function recoverCommand(
  command: CommandRecord,
  now: Date,
): CommandRecord {
  assertValidDate(now, "now");
  if (isTerminal(command.status)) return command;

  const commandExpired = now.valueOf() >= Date.parse(command.expiresAt);
  const leaseExpired =
    command.lease !== undefined &&
    now.valueOf() >= Date.parse(command.lease.expiresAt);

  if (command.status === "running" || command.status === "awaiting_approval") {
    if (commandExpired || leaseExpired) {
      return transitionCommand(command, "needs_review", now);
    }
    return command;
  }

  if (commandExpired) {
    return transitionCommand(command, "expired", now);
  }
  if (command.status === "leased" && leaseExpired) {
    return transitionCommand(command, "queued", now);
  }
  return command;
}

function isTerminal(status: CommandStatus): boolean {
  return [
    "completed",
    "failed",
    "cancelled",
    "expired",
    "needs_review",
  ].includes(status);
}

function requireIdentifier(value: string, field: string): void {
  if (value.length === 0 || value.length > 128) {
    throw new ProtocolValidationError(`${field} must be 1-128 characters`);
  }
}

function timestamp(value: string, field: string): Date {
  const result = new Date(value);
  if (Number.isNaN(result.valueOf()) || result.toISOString() !== value) {
    throw new ProtocolValidationError(`${field} must be an ISO timestamp`);
  }
  return result;
}

function assertValidDate(value: Date, field: string): void {
  if (Number.isNaN(value.valueOf())) {
    throw new ProtocolValidationError(`${field} must be a valid date`);
  }
}
