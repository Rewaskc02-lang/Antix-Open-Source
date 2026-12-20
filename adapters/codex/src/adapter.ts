import {
  ADAPTER_CAPABILITIES,
  CapabilityRegistry,
  type AgentAdapter,
  type AgentSession,
  type ApprovalDecision,
  type StartSessionRequest,
} from "@agentbridge/agent-adapter";
import type { EventEnvelope } from "@agentbridge/protocol";
import { isAbsolute, relative, resolve } from "node:path";

import type {
  CodexConnection,
  CodexConnectionFactory,
  RpcMessage,
} from "./connection.js";
import { CodexEventMapper, CodexProtocolError } from "./event-mapper.js";
import { assertSupportedCodexVersion } from "./version.js";

interface CodexAdapterOptions {
  readonly model?: string;
  readonly clock?: () => Date;
  readonly approvalTimeoutMs?: number;
  readonly maxDeltaBytes?: number;
  readonly maxSessionOutputBytes?: number;
  readonly approvalPolicy?: "on-request" | "untrusted";
}

export class CodexAdapter implements AgentAdapter {
  readonly id = "codex";
  readonly #model: string | undefined;
  readonly capabilities = new CapabilityRegistry(ADAPTER_CAPABILITIES);
  readonly #clock: () => Date;
  readonly #approvalTimeoutMs: number;
  readonly #maxDeltaBytes: number;
  readonly #approvalPolicy: "on-request" | "untrusted";
  readonly #maxSessionOutputBytes: number;

  constructor(
    private readonly connections: CodexConnectionFactory,
    options: CodexAdapterOptions = {},
  ) {
    this.#model = options.model;
    this.#clock = options.clock ?? (() => new Date());
    this.#approvalTimeoutMs = options.approvalTimeoutMs ?? 5 * 60_000;
    this.#maxDeltaBytes = options.maxDeltaBytes ?? 256 * 1024;
    this.#approvalPolicy = options.approvalPolicy ?? "on-request";
    this.#maxSessionOutputBytes =
      options.maxSessionOutputBytes ?? 8 * 1024 * 1024;
  }

  async startSession(request: StartSessionRequest): Promise<AgentSession> {
    validateStartRequest(request);
    const connection = await this.connections.open(request.workspacePath);
    try {
      assertSupportedCodexVersion(connection.versionOutput);
      await connection.request("initialize", {
        clientInfo: {
          name: "agentbridge",
          title: "AgentBridge",
          version: "0.1.0",
        },
      });
      await connection.notify("initialized", {});
      const thread = record(
        await connection.request("thread/start", {
          ...(this.#model ? { model: this.#model } : {}),
          cwd: request.workspacePath,
          approvalPolicy: this.#approvalPolicy,
          sandbox: "workspace-write",
          serviceName: "agentbridge",
        }),
      );
      const threadId = requiredNestedId(thread, "thread");
      const turn = record(
        await connection.request("turn/start", {
          threadId,
          input: [{ type: "text", text: request.prompt }],
          cwd: request.workspacePath,
          approvalPolicy: this.#approvalPolicy,
          sandboxPolicy: {
            type: "workspaceWrite",
            writableRoots: [request.workspacePath],
            networkAccess: false,
            excludeTmpdirEnvVar: true,
            excludeSlashTmp: true,
          },
        }),
      );
      const turnId = requiredNestedId(turn, "turn");
      return new CodexSession(connection, request.sessionId, threadId, turnId, {
        clock: this.#clock,
        approvalTimeoutMs: this.#approvalTimeoutMs,
        maxDeltaBytes: this.#maxDeltaBytes,
        workspacePath: request.workspacePath,
        approvalPolicy: this.#approvalPolicy,
        maxSessionOutputBytes: this.#maxSessionOutputBytes,
      });
    } catch (error) {
      await connection.close();
      throw error;
    }
  }
}

interface PendingApproval {
  readonly rpcId: number | string;
  readonly expiresAt: Date;
  readonly response: (approved: boolean) => unknown;
}

class CodexSession implements AgentSession {
  readonly events: AsyncIterable<EventEnvelope>;
  readonly #mapper: CodexEventMapper;
  readonly #pending = new Map<string, PendingApproval>();
  readonly #resolvedEvents: EventEnvelope[] = [];

  constructor(
    private readonly connection: CodexConnection,
    private readonly sessionId: string,
    private readonly threadId: string,
    private readonly turnId: string,
    private readonly options: Required<Omit<CodexAdapterOptions, "model">> & {
      workspacePath: string;
    },
  ) {
    this.#mapper = new CodexEventMapper(
      sessionId,
      options.clock,
      options.maxDeltaBytes,
      options.maxSessionOutputBytes,
    );
    this.events = this.stream();
  }

  async resolveApproval(
    approvalId: string,
    decision: ApprovalDecision,
  ): Promise<void> {
    const pending = this.#pending.get(approvalId);
    if (!pending) throw new Error("Unknown or already resolved approval");
    this.#pending.delete(approvalId);
    if (this.options.clock().getTime() > pending.expiresAt.getTime()) {
      await this.connection.respond(pending.rpcId, pending.response(false));
      throw new Error("Approval has expired");
    }
    await this.connection.respond(
      pending.rpcId,
      pending.response(decision === "approved"),
    );
    this.#resolvedEvents.push(
      this.#mapper.approvalResolved(approvalId, decision),
    );
  }

  async cancel(reason: string): Promise<void> {
    if (reason.trim().length === 0)
      throw new Error("Cancellation reason is required");
    await this.connection.request("turn/interrupt", {
      threadId: this.threadId,
      turnId: this.turnId,
    });
  }

  private async *stream(): AsyncGenerator<EventEnvelope> {
    yield this.#mapper.started();
    try {
      for await (const message of this.connection.incoming) {
        if (isApprovalRequest(message)) {
          yield this.createApproval(message);
        } else {
          const mapped = this.#mapper.map(message);
          if (Array.isArray(mapped)) yield* mapped;
          else if (mapped) yield mapped as EventEnvelope;
        }
        while (this.#resolvedEvents.length > 0)
          yield this.#resolvedEvents.shift()!;
        if (isTerminal(message)) break;
      }
    } catch {
      yield this.#mapper.failed();
    } finally {
      await this.connection.close();
    }
  }

  private createApproval(message: RpcMessage): EventEnvelope {
    if (message.id === undefined)
      throw new CodexProtocolError("Malformed Codex approval request");
    const params = record(message.params);
    if (
      requiredString(params.threadId) !== this.threadId ||
      requiredString(params.turnId) !== this.turnId
    ) {
      throw new CodexProtocolError(
        "Codex approval does not belong to the active turn",
      );
    }
    const itemId = requiredString(params.itemId);
    const approvalId = `${this.sessionId}:${String(message.id)}:${itemId}`;
    const expiresAt = new Date(
      this.options.clock().getTime() + this.options.approvalTimeoutMs,
    );
    const isFile = message.method === "item/fileChange/requestApproval";
    const isPermissions = message.method === "item/permissions/requestApproval";
    const grantRoot = isFile ? optionalString(params.grantRoot) : undefined;
    if (grantRoot && !isContained(this.options.workspacePath, grantRoot)) {
      throw new CodexProtocolError(
        "Codex requested file access outside the workspace",
      );
    }
    const requestedNetwork = isPermissions
      ? requestedNetworkPermission(params.permissions)
      : undefined;
    const response = isPermissions
      ? (approved: boolean) => ({
          permissions:
            approved && requestedNetwork ? { network: requestedNetwork } : {},
          scope: "turn",
        })
      : (approved: boolean) => ({ decision: approved ? "accept" : "decline" });
    this.#pending.set(approvalId, { rpcId: message.id, expiresAt, response });

    const action = isFile
      ? "write_file"
      : isPermissions
        ? "network_access"
        : (optionalString(params.command) ?? "run_command");
    const reason =
      optionalString(params.reason) ??
      (isFile
        ? "Codex requested a file change."
        : isPermissions
          ? "Codex requested temporary network access."
          : "Codex requested command execution.");
    return this.#mapper.approvalRequested(
      approvalId,
      action,
      reason,
      expiresAt,
    );
  }
}

function isApprovalRequest(message: RpcMessage): boolean {
  return (
    message.method === "item/commandExecution/requestApproval" ||
    message.method === "item/fileChange/requestApproval" ||
    message.method === "item/permissions/requestApproval"
  );
}

function isTerminal(message: RpcMessage): boolean {
  return message.method === "turn/completed";
}

function validateStartRequest(request: StartSessionRequest): void {
  if (!request.sessionId || !request.prompt || !request.workspacePath) {
    throw new Error("Session id, prompt, and workspace path are required");
  }
}

function requiredNestedId(
  value: Record<string, unknown>,
  field: string,
): string {
  return requiredString(record(value[field]).id);
}

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new CodexProtocolError("Malformed Codex response");
  }
  return value as Record<string, unknown>;
}

function requiredString(value: unknown): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 8192) {
    throw new CodexProtocolError("Malformed Codex string field");
  }
  return value;
}

function optionalString(value: unknown): string | undefined {
  return value === null || value === undefined
    ? undefined
    : requiredString(value);
}

function requestedNetworkPermission(
  value: unknown,
): { enabled: boolean | null } | undefined {
  const permissions = record(value);
  if (permissions.network === null || permissions.network === undefined)
    return undefined;
  const network = record(permissions.network);
  if (
    network.enabled !== true &&
    network.enabled !== false &&
    network.enabled !== null
  ) {
    throw new CodexProtocolError("Malformed Codex network permission request");
  }
  return { enabled: network.enabled };
}

function isContained(root: string, candidate: string): boolean {
  const pathFromRoot = relative(resolve(root), resolve(candidate));
  return (
    pathFromRoot === "" ||
    (!pathFromRoot.startsWith("..") && !isAbsolute(pathFromRoot))
  );
}
