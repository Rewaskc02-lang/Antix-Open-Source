import { describe, expect, it } from "vitest";

import { CodexAdapter } from "./adapter.js";
import type {
  CodexConnection,
  CodexConnectionFactory,
  RpcMessage,
} from "./connection.js";

class FakeConnection implements CodexConnection {
  readonly requests: Array<{ method: string; params: unknown }> = [];
  readonly notifications: Array<{ method: string; params: unknown }> = [];
  readonly responses: Array<{ id: number | string; result: unknown }> = [];

  constructor(
    readonly versionOutput: string,
    readonly incoming: AsyncIterable<RpcMessage>,
  ) {}

  async request(method: string, params: unknown): Promise<unknown> {
    this.requests.push({ method, params });
    if (method === "initialize") return { userAgent: "codex" };
    if (method === "thread/start") return { thread: { id: "thr_123" } };
    if (method === "turn/start")
      return { turn: { id: "turn_456", status: "inProgress" } };
    if (method === "turn/interrupt") return {};
    throw new Error(`Unexpected request ${method}`);
  }
  async notify(method: string, params: unknown): Promise<void> {
    this.notifications.push({ method, params });
  }
  async respond(id: number | string, result: unknown): Promise<void> {
    this.responses.push({ id, result });
  }
  async close(): Promise<void> {}
}

function messages(values: readonly RpcMessage[]): AsyncIterable<RpcMessage> {
  return (async function* () {
    yield* values;
  })();
}

function factory(connection: FakeConnection): CodexConnectionFactory {
  return { open: async () => connection };
}

describe("CodexAdapter", () => {
  it("initializes a workspace-restricted turn and maps an action-bound approval", async () => {
    const connection = new FakeConnection(
      "codex-cli 0.149.0",
      messages([
        { method: "item/agentMessage/delta", params: { delta: "working" } },
        {
          id: 91,
          method: "item/commandExecution/requestApproval",
          params: {
            threadId: "thr_123",
            turnId: "turn_456",
            itemId: "item_1",
            command: "pnpm test",
            reason: "Run tests",
          },
        },
        { method: "turn/completed", params: { turn: { status: "completed" } } },
      ]),
    );
    const adapter = new CodexAdapter(factory(connection), {
      clock: () => new Date("2026-11-28T01:00:00.000Z"),
    });
    const session = await adapter.startSession({
      sessionId: "session-1",
      prompt: "Fix the tests",
      workspacePath: "/workspace/project",
    });
    const iterator = session.events[Symbol.asyncIterator]();

    expect((await iterator.next()).value).toMatchObject({
      type: "session.started",
    });
    expect((await iterator.next()).value).toMatchObject({
      type: "assistant.message.delta",
    });
    const approval = (await iterator.next()).value;
    expect(approval).toMatchObject({
      type: "approval.requested",
      payload: { action: "pnpm test", reason: "Run tests" },
    });
    await session.resolveApproval(approval.payload.approvalId, "approved");
    expect((await iterator.next()).value).toMatchObject({
      type: "approval.resolved",
      payload: { decision: "approved" },
    });
    expect((await iterator.next()).value).toMatchObject({
      type: "session.completed",
    });
    expect(connection.responses).toEqual([
      { id: 91, result: { decision: "accept" } },
    ]);

    expect(connection.requests).toContainEqual({
      method: "thread/start",
      params: {
        cwd: "/workspace/project",
        approvalPolicy: "on-request",
        sandbox: "workspace-write",
        serviceName: "agentbridge",
      },
    });
    expect(connection.requests).toContainEqual({
      method: "turn/start",
      params: {
        threadId: "thr_123",
        input: [{ type: "text", text: "Fix the tests" }],
        cwd: "/workspace/project",
        approvalPolicy: "on-request",
        sandboxPolicy: {
          type: "workspaceWrite",
          writableRoots: ["/workspace/project"],
          networkAccess: false,
          excludeTmpdirEnvVar: true,
          excludeSlashTmp: true,
        },
      },
    });
  });

  it("rejects expired or mismatched approval identifiers and supports cancellation", async () => {
    let now = new Date("2026-11-28T01:00:00.000Z");
    const connection = new FakeConnection(
      "codex-cli 0.149.2",
      messages([
        {
          id: "approval-rpc",
          method: "item/fileChange/requestApproval",
          params: {
            threadId: "thr_123",
            turnId: "turn_456",
            itemId: "item_file",
          },
        },
        {
          method: "turn/completed",
          params: { turn: { status: "interrupted" } },
        },
      ]),
    );
    const session = await new CodexAdapter(factory(connection), {
      clock: () => now,
      approvalTimeoutMs: 1000,
    }).startSession({
      sessionId: "session-2",
      prompt: "Edit a file",
      workspacePath: "/workspace/project",
    });
    const iterator = session.events[Symbol.asyncIterator]();
    await iterator.next();
    const approval = (await iterator.next()).value;

    await expect(
      session.resolveApproval("wrong-id", "approved"),
    ).rejects.toThrow("Unknown or already resolved approval");
    now = new Date("2026-11-28T01:00:02.000Z");
    await expect(
      session.resolveApproval(approval.payload.approvalId, "approved"),
    ).rejects.toThrow("Approval has expired");
    expect(connection.responses).toEqual([
      { id: "approval-rpc", result: { decision: "decline" } },
    ]);

    await session.cancel("User requested cancellation");
    expect(connection.requests).toContainEqual({
      method: "turn/interrupt",
      params: { threadId: "thr_123", turnId: "turn_456" },
    });
  });

  it("fails before initialization when the Codex version is unsupported", async () => {
    const connection = new FakeConnection("codex-cli 0.150.0", messages([]));
    const adapter = new CodexAdapter(factory(connection));
    await expect(
      adapter.startSession({
        sessionId: "s",
        prompt: "p",
        workspacePath: "/workspace",
      }),
    ).rejects.toThrow("Unsupported Codex version");
    expect(connection.requests).toEqual([]);
  });

  it("binds network permission requests to approval and never grants extra filesystem access", async () => {
    const connection = new FakeConnection(
      "codex-cli 0.149.0",
      messages([
        {
          id: 92,
          method: "item/permissions/requestApproval",
          params: {
            threadId: "thr_123",
            turnId: "turn_456",
            itemId: "item_permissions",
            reason: "Connect to the package registry",
            permissions: {
              network: { enabled: true },
              fileSystem: { read: ["/outside"], write: ["/outside"] },
            },
          },
        },
        { method: "turn/completed", params: { turn: { status: "completed" } } },
      ]),
    );
    const session = await new CodexAdapter(factory(connection)).startSession({
      sessionId: "session-permissions",
      prompt: "Install dependencies",
      workspacePath: "/workspace/project",
    });
    const iterator = session.events[Symbol.asyncIterator]();
    await iterator.next();
    const approval = (await iterator.next()).value;
    expect(approval).toMatchObject({
      type: "approval.requested",
      payload: { action: "network_access" },
    });
    await session.resolveApproval(approval.payload.approvalId, "approved");
    expect(connection.responses).toEqual([
      {
        id: 92,
        result: { permissions: { network: { enabled: true } }, scope: "turn" },
      },
    ]);
  });

  it("normalizes malformed agent output into a safe failure event", async () => {
    const connection = new FakeConnection(
      "codex-cli 0.149.0",
      messages([{ method: "item/agentMessage/delta", params: { delta: 42 } }]),
    );
    const session = await new CodexAdapter(factory(connection)).startSession({
      sessionId: "session-malformed",
      prompt: "Respond",
      workspacePath: "/workspace/project",
    });
    const events = [];
    for await (const event of session.events) events.push(event);
    expect(events.at(-1)).toMatchObject({
      type: "session.failed",
      payload: {
        code: "CODEX_PROTOCOL_ERROR",
        message: "Codex returned invalid output.",
      },
    });
  });

  it("fails closed when a file approval asks for access outside the workspace", async () => {
    const connection = new FakeConnection(
      "codex-cli 0.149.0",
      messages([
        {
          id: 93,
          method: "item/fileChange/requestApproval",
          params: {
            threadId: "thr_123",
            turnId: "turn_456",
            itemId: "item_escape",
            grantRoot: "/outside",
          },
        },
      ]),
    );
    const session = await new CodexAdapter(factory(connection)).startSession({
      sessionId: "session-escape",
      prompt: "Write outside",
      workspacePath: "/workspace/project",
    });
    const events = [];
    for await (const event of session.events) events.push(event);
    expect(events.at(-1)?.type).toBe("session.failed");
    expect(connection.responses).toEqual([]);
  });
});
