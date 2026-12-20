import type {
  AgentSession,
  ApprovalDecision,
} from "@agentbridge/agent-adapter";
import type { EventEnvelope } from "@agentbridge/protocol";
import { buildHandoffMarkdown } from "@agentbridge/continuity";

import type { AdapterManager } from "./adapter-manager.js";
import type {
  AuditEvent,
  AuditStore,
  CheckpointStore,
} from "./local-records.js";
import type { LocalPolicyEngine, Operation } from "./policy.js";
import type { SecretRedactor } from "./redaction.js";
import type { CommandJournal, LocalCommandState } from "./recovery.js";
import type { WorkspaceGuard } from "./workspace.js";
import type { ExecutionGuard } from "./execution-guard.js";
import type { HandoffStore } from "./continuity.js";

export interface WorkerContinuityRequest {
  readonly enabled: boolean;
  readonly projectName: string;
  readonly objective: string;
  readonly plannedSteps: readonly string[];
  readonly pendingCommands: readonly string[];
}

export interface WorkerCommand {
  readonly commandId: string;
  readonly adapterId: string;
  readonly sessionId: string;
  readonly prompt: string;
  readonly workspacePath: string;
  readonly continuity?: WorkerContinuityRequest;
}

export interface DesktopWorkerOptions {
  readonly adapters: AdapterManager;
  readonly workspaces: WorkspaceGuard;
  readonly policy: LocalPolicyEngine;
  readonly redactor: SecretRedactor;
  readonly checkpoints: CheckpointStore;
  readonly audit: AuditStore;
  readonly decideApproval: (event: EventEnvelope) => Promise<ApprovalDecision>;
  readonly journal?: CommandJournal;
  readonly executionGuard?: ExecutionGuard;
  readonly handoffs?: HandoffStore;
  readonly clock?: () => Date;
}

export class DesktopWorker {
  readonly #active = new Map<
    string,
    { command: WorkerCommand; session: AgentSession }
  >();
  readonly #seenCommands = new Set<string>();
  readonly #clock: () => Date;

  public constructor(private readonly options: DesktopWorkerOptions) {
    this.#clock = options.clock ?? (() => new Date());
  }

  public async run(command: WorkerCommand): Promise<readonly EventEnvelope[]> {
    if (this.#seenCommands.has(command.commandId))
      throw new Error("Command has already been handled");
    if (
      this.options.journal &&
      !(await this.options.journal.canExecute(command.commandId))
    ) {
      throw new Error(
        "Command requires manual review and cannot run automatically",
      );
    }
    const startDecision = this.options.policy.evaluate({
      kind: "read",
      target: command.workspacePath,
    });
    if (startDecision.decision === "deny")
      throw new Error(startDecision.reason);

    const workspacePath = await this.options.workspaces.authorize(
      command.workspacePath,
      ".",
      "read",
    );
    this.#seenCommands.add(command.commandId);
    await this.audit(command, "command_started", "allowed");
    await this.options.checkpoints.create(
      command.commandId,
      workspacePath,
      this.#clock(),
    );
    await this.audit(command, "checkpoint_created", "completed");
    await this.recordState(command, "running");
    await this.stageHandoff(command);

    const adapter = this.options.adapters.get(command.adapterId);
    let session: AgentSession;
    try {
      session = await adapter.startSession({
        sessionId: command.sessionId,
        prompt: command.prompt,
        workspacePath,
      });
    } catch (error) {
      await this.recordState(command, "failed");
      await this.audit(command, "command_failed", "failed");
      await this.captureHandoff(
        command,
        [],
        error instanceof Error ? error.message : "Agent failed to start",
      );
      throw error;
    }
    this.#active.set(command.commandId, { command, session });
    const events: EventEnvelope[] = [];

    try {
      for await (const event of session.events) {
        if (event.type === "approval.requested") {
          await this.recordState(command, "awaiting_approval");
          const localDecision = this.options.policy.evaluate(
            operationForApproval(event),
          );
          const decision =
            localDecision.decision === "deny"
              ? "rejected"
              : localDecision.decision === "allow"
                ? "approved"
                : await this.options.decideApproval(
                    redactEvent(event, this.options.redactor),
                  );
          await session.resolveApproval(event.payload.approvalId, decision);
          await this.recordState(command, "running");
          await this.audit(
            command,
            "approval_resolved",
            decision === "approved" ? "allowed" : "denied",
          );
        }
        events.push(redactEvent(event, this.options.redactor));
      }
    } catch (error) {
      await this.recordState(command, "failed");
      await this.audit(command, "command_failed", "failed");
      await this.captureHandoff(
        command,
        events,
        error instanceof Error ? error.message : "Unexpected worker failure",
      );
      throw error;
    } finally {
      this.#active.delete(command.commandId);
    }

    const finalType = events.at(-1)?.type;
    if (finalType === "session.completed") {
      await this.recordState(command, "completed");
      await this.audit(command, "command_completed", "completed");
      await this.options.handoffs?.remove(command.commandId);
    } else if (finalType === "session.cancelled") {
      await this.recordState(command, "cancelled");
      await this.audit(command, "command_cancelled", "cancelled");
      await this.captureHandoff(command, events, interruptionReason(events));
    } else {
      await this.recordState(command, "failed");
      await this.audit(command, "command_failed", "failed");
      await this.captureHandoff(command, events, interruptionReason(events));
    }
    return events;
  }

  public async cancel(commandId: string, reason: string): Promise<boolean> {
    const active = this.#active.get(commandId);
    if (!active) return false;
    await active.session.cancel(reason);
    return true;
  }

  public async emergencyStop(reason: string): Promise<void> {
    this.options.policy.activateEmergencyStop(reason);
    this.options.executionGuard?.activateKillSwitch();
    await Promise.all(
      [...this.#active.values()].map(async ({ command, session }) => {
        await session.cancel(reason);
        await this.audit(command, "emergency_stop", "cancelled");
      }),
    );
  }

  public revokeSession(sessionId: string): void {
    this.options.executionGuard?.revokeSession(sessionId);
  }

  private async audit(
    command: WorkerCommand,
    event: AuditEvent,
    outcome: "allowed" | "denied" | "completed" | "failed" | "cancelled",
  ): Promise<void> {
    await this.options.audit.append({
      commandId: command.commandId,
      sessionId: command.sessionId,
      event,
      outcome,
      occurredAt: this.#clock().toISOString(),
    });
  }

  private async recordState(
    command: WorkerCommand,
    state: LocalCommandState,
  ): Promise<void> {
    await this.options.journal?.record({
      commandId: command.commandId,
      sessionId: command.sessionId,
      state,
      updatedAt: this.#clock().toISOString(),
    });
  }

  private async captureHandoff(
    command: WorkerCommand,
    events: readonly EventEnvelope[],
    reason: string,
  ): Promise<void> {
    const request = command.continuity;
    if (!request?.enabled || !this.options.handoffs) return;
    const safe = (value: string) => this.options.redactor.redact(value);
    const messages = events
      .filter((event) => event.type === "assistant.message.completed")
      .map((event) => safe(event.payload.text));
    const changedFiles = events
      .filter((event) => event.type === "file.changed")
      .map((event) => safe(event.payload.path));
    const verification = events
      .filter((event) => event.type === "terminal.output")
      .map((event) => safe(event.payload.data.trim()))
      .filter((value) => value.length > 0);
    const decisions = events
      .filter((event) => event.type === "approval.resolved")
      .map(
        (event) =>
          `Approval ${safe(event.payload.approvalId)} was ${event.payload.decision}`,
      );
    const markdown = buildHandoffMarkdown({
      projectName: safe(request.projectName),
      workspacePath: safe(command.workspacePath),
      objective: safe(request.objective),
      sourceAgent: safe(command.adapterId),
      generatedAt: this.#clock().toISOString(),
      interruptionReason: safe(reason),
      currentState:
        messages.at(-1) ??
        "The worker stopped before a final state was reported.",
      completed: messages.map((message) => `Agent reported: ${message}`),
      remaining: request.plannedSteps.map(safe),
      pendingCommands: request.pendingCommands.map(safe),
      changedFiles,
      decisions: [
        "Do not replay uncertain commands automatically",
        ...decisions,
      ],
      blockers: [safe(reason)],
      verification,
      autoGenerated: true,
    });
    await this.options.handoffs.save(command.commandId, markdown);
  }

  private async stageHandoff(command: WorkerCommand): Promise<void> {
    const request = command.continuity;
    if (!request?.enabled || !this.options.handoffs) return;
    const safe = (value: string) => this.options.redactor.redact(value);
    await this.options.handoffs.save(
      command.commandId,
      buildHandoffMarkdown({
        projectName: safe(request.projectName),
        workspacePath: safe(command.workspacePath),
        objective: safe(request.objective),
        sourceAgent: safe(command.adapterId),
        generatedAt: this.#clock().toISOString(),
        interruptionReason:
          "The worker stopped before it could record a final interruption reason.",
        currentState: "The command was accepted and execution started.",
        completed: [],
        remaining: request.plannedSteps.map(safe),
        pendingCommands: request.pendingCommands.map(safe),
        changedFiles: [],
        decisions: ["Do not replay uncertain commands automatically"],
        blockers: ["Confirm the previous command outcome before continuing"],
        verification: [],
        autoGenerated: true,
      }),
    );
  }
}

function interruptionReason(events: readonly EventEnvelope[]): string {
  const failed = events.findLast((event) => event.type === "session.failed");
  if (failed?.type === "session.failed") return failed.payload.message;
  const cancelled = events.findLast(
    (event) => event.type === "session.cancelled",
  );
  if (cancelled?.type === "session.cancelled") return cancelled.payload.reason;
  return "The agent stopped without reporting successful completion.";
}

function operationForApproval(
  event: Extract<EventEnvelope, { type: "approval.requested" }>,
): Operation {
  if (event.payload.action === "write_file")
    return { kind: "write", target: "workspace" };
  if (event.payload.action === "network_access")
    return { kind: "network", target: "codex-request" };
  return { kind: "command", command: event.payload.action };
}

function redactEvent(
  event: EventEnvelope,
  redactor: SecretRedactor,
): EventEnvelope {
  return redactUnknown(event, redactor) as EventEnvelope;
}

function redactUnknown(value: unknown, redactor: SecretRedactor): unknown {
  if (typeof value === "string") return redactor.redact(value);
  if (Array.isArray(value))
    return value.map((item) => redactUnknown(item, redactor));
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        redactUnknown(item, redactor),
      ]),
    );
  }
  return value;
}
