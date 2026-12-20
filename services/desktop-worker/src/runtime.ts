import type { EventEnvelope } from "@agentbridge/protocol";

import type { RelayChannel } from "./connection.js";
import type {
  DesktopWorker,
  WorkerCommand,
  WorkerContinuityRequest,
} from "./worker.js";

interface ExecuteMessage {
  type: "command.execute";
  command: WorkerCommand;
}

/** Bridges authenticated, locally decrypted relay messages to the safe worker boundary. */
export class WorkerRelayRuntime {
  readonly #worker: DesktopWorker;
  readonly #channel: RelayChannel;

  constructor(worker: DesktopWorker, channel: RelayChannel) {
    this.#worker = worker;
    this.#channel = channel;
  }

  start(): void {
    this.#channel.onMessage((message) => void this.#handle(message));
  }

  async #handle(raw: string): Promise<void> {
    let commandId = "unknown";
    try {
      const message = parseExecuteMessage(raw);
      commandId = message.command.commandId;
      const events = await this.#worker.run(message.command);
      this.#send({ type: "worker.events", commandId, events });
    } catch {
      this.#send({
        type: "worker.error",
        commandId,
        error: "Worker command was rejected or failed locally",
      });
    }
  }

  #send(message: WorkerEventsMessage | WorkerErrorMessage): void {
    this.#channel.send(JSON.stringify(message));
  }
}

interface WorkerEventsMessage {
  type: "worker.events";
  commandId: string;
  events: readonly EventEnvelope[];
}

interface WorkerErrorMessage {
  type: "worker.error";
  commandId: string;
  error: string;
}

function parseExecuteMessage(raw: string): ExecuteMessage {
  const value: unknown = JSON.parse(raw);
  if (
    !isRecord(value) ||
    value.type !== "command.execute" ||
    !isRecord(value.command)
  ) {
    throw new Error("Invalid worker command message");
  }
  const { command } = value;
  const fields = [
    "commandId",
    "adapterId",
    "sessionId",
    "prompt",
    "workspacePath",
  ] as const;
  if (
    fields.some(
      (field) =>
        typeof command[field] !== "string" || command[field].length === 0,
    )
  ) {
    throw new Error("Invalid worker command fields");
  }
  return {
    type: "command.execute",
    command: {
      commandId: command.commandId as string,
      adapterId: command.adapterId as string,
      sessionId: command.sessionId as string,
      prompt: command.prompt as string,
      workspacePath: command.workspacePath as string,
      ...(command.continuity === undefined
        ? {}
        : { continuity: parseContinuity(command.continuity) }),
    },
  };
}

function parseContinuity(value: unknown): WorkerContinuityRequest {
  if (!isRecord(value) || typeof value.enabled !== "boolean") {
    throw new Error("Invalid continuity request");
  }
  const strings = ["projectName", "objective"] as const;
  if (
    strings.some(
      (field) =>
        typeof value[field] !== "string" ||
        value[field].length === 0 ||
        value[field].length > 20_000,
    )
  ) {
    throw new Error("Invalid continuity text");
  }
  const plannedSteps = stringList(value.plannedSteps, "plannedSteps");
  const pendingCommands = stringList(value.pendingCommands, "pendingCommands");
  return {
    enabled: value.enabled,
    projectName: value.projectName as string,
    objective: value.objective as string,
    plannedSteps,
    pendingCommands,
  };
}

function stringList(value: unknown, field: string): readonly string[] {
  if (
    !Array.isArray(value) ||
    value.length > 50 ||
    value.some(
      (item) =>
        typeof item !== "string" || item.length === 0 || item.length > 20_000,
    )
  ) {
    throw new Error(`Invalid ${field}`);
  }
  return value as string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
