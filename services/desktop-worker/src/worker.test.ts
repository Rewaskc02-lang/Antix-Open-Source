import { mkdtemp, mkdir, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  FakeAgentAdapter,
  type AgentAdapter,
  type AgentSession,
} from "@agentbridge/agent-adapter";
import { parseEventEnvelope } from "@agentbridge/protocol";
import { afterEach, describe, expect, it } from "vitest";

import { AdapterManager } from "./adapter-manager.js";
import { MemoryAuditStore, MemoryCheckpointStore } from "./local-records.js";
import { LocalPolicyEngine } from "./policy.js";
import { SecretRedactor } from "./redaction.js";
import { FileCommandJournal } from "./recovery.js";
import { DesktopWorker } from "./worker.js";
import { ExecutionGuard } from "./execution-guard.js";
import { WorkspaceGuard } from "./workspace.js";

const temporaryRoots: string[] = [];

async function workspaceFixture() {
  const root = await mkdtemp(join(tmpdir(), "antix-run-"));
  temporaryRoots.push(root);
  const workspace = join(root, "workspace");
  await mkdir(workspace);
  return workspace;
}

afterEach(async () =>
  Promise.all(
    temporaryRoots.splice(0).map(async (path) => rm(path, { recursive: true })),
  ),
);

describe("DesktopWorker", () => {
  it("checkpoints before a fake session, resolves approval, and records privacy-safe audit metadata", async () => {
    const workspace = await workspaceFixture();
    const checkpoints = new MemoryCheckpointStore();
    const audit = new MemoryAuditStore();
    const worker = new DesktopWorker({
      adapters: new AdapterManager([new FakeAgentAdapter()]),
      workspaces: await WorkspaceGuard.create([workspace]),
      policy: new LocalPolicyEngine(),
      redactor: new SecretRedactor([]),
      checkpoints,
      audit,
      decideApproval: async () => "approved",
    });

    const events = await worker.run({
      commandId: "command-1",
      adapterId: "fake",
      sessionId: "session-1",
      prompt: "Create the deterministic change",
      workspacePath: workspace,
    });

    expect(events.at(-1)?.type).toBe("session.completed");
    expect(checkpoints.list()).toHaveLength(1);
    expect(checkpoints.list()[0]).toMatchObject({
      commandId: "command-1",
      workspacePath: await realpath(workspace),
    });
    expect(audit.list().map(({ event }) => event)).toEqual([
      "command_started",
      "checkpoint_created",
      "approval_resolved",
      "command_completed",
    ]);
    expect(JSON.stringify(audit.list())).not.toContain(
      "Create the deterministic change",
    );
  });

  it("redacts adapter output before returning it for encryption and transport", async () => {
    const workspace = await workspaceFixture();
    const worker = new DesktopWorker({
      adapters: new AdapterManager([leakyAdapter("known-secret-value")]),
      workspaces: await WorkspaceGuard.create([workspace]),
      policy: new LocalPolicyEngine(),
      redactor: new SecretRedactor(["known-secret-value"]),
      checkpoints: new MemoryCheckpointStore(),
      audit: new MemoryAuditStore(),
      decideApproval: async () => "rejected",
    });

    const events = await worker.run({
      commandId: "command-2",
      adapterId: "leaky",
      sessionId: "session-2",
      prompt: "safe prompt",
      workspacePath: workspace,
    });
    expect(JSON.stringify(events)).not.toContain("known-secret-value");
    expect(JSON.stringify(events)).toContain("[REDACTED]");
  });

  it("cancels active sessions when the emergency stop is activated", async () => {
    const workspace = await workspaceFixture();
    const adapter = cancellableAdapter();
    const worker = new DesktopWorker({
      adapters: new AdapterManager([adapter]),
      workspaces: await WorkspaceGuard.create([workspace]),
      policy: new LocalPolicyEngine(),
      redactor: new SecretRedactor([]),
      checkpoints: new MemoryCheckpointStore(),
      audit: new MemoryAuditStore(),
      decideApproval: async () => "rejected",
    });

    const running = worker.run({
      commandId: "command-3",
      adapterId: "cancellable",
      sessionId: "session-3",
      prompt: "wait",
      workspacePath: workspace,
    });
    await adapter.started;
    await worker.emergencyStop("user pressed stop");
    const events = await running;

    expect(events.at(-1)?.type).toBe("session.cancelled");
    await expect(
      worker.run({
        commandId: "command-4",
        adapterId: "cancellable",
        sessionId: "session-4",
        prompt: "blocked",
        workspacePath: workspace,
      }),
    ).rejects.toThrow("Emergency stop is active");
  });

  it("propagates the kill switch to future reliable execution claims", async () => {
    const workspace = await workspaceFixture();
    const executionGuard = new ExecutionGuard();
    const worker = new DesktopWorker({
      adapters: new AdapterManager([new FakeAgentAdapter()]),
      workspaces: await WorkspaceGuard.create([workspace]),
      policy: new LocalPolicyEngine(),
      redactor: new SecretRedactor([]),
      checkpoints: new MemoryCheckpointStore(),
      audit: new MemoryAuditStore(),
      executionGuard,
      decideApproval: async () => "approved",
    });

    await worker.emergencyStop("lost device");

    expect(() =>
      executionGuard.claim("intent-after-stop", "payload", 2, new Date()),
    ).toThrow("kill switch");
  });

  it("does not automatically rerun a command recovered as needs_review", async () => {
    const workspace = await workspaceFixture();
    const journalRoot = await mkdtemp(join(tmpdir(), "antix-journal-"));
    temporaryRoots.push(journalRoot);
    const journal = new FileCommandJournal(join(journalRoot, "commands.json"));
    await journal.record({
      commandId: "command-review",
      sessionId: "session-review",
      state: "needs_review",
      updatedAt: "2026-11-28T00:00:00.000Z",
    });
    const worker = new DesktopWorker({
      adapters: new AdapterManager([new FakeAgentAdapter()]),
      workspaces: await WorkspaceGuard.create([workspace]),
      policy: new LocalPolicyEngine(),
      redactor: new SecretRedactor([]),
      checkpoints: new MemoryCheckpointStore(),
      audit: new MemoryAuditStore(),
      journal,
      decideApproval: async () => "approved",
    });

    await expect(
      worker.run({
        commandId: "command-review",
        adapterId: "fake",
        sessionId: "session-review",
        prompt: "must not run",
        workspacePath: workspace,
      }),
    ).rejects.toThrow("requires manual review");
  });
});

function leakyAdapter(secret: string): AgentAdapter {
  return {
    id: "leaky",
    capabilities: new FakeAgentAdapter().capabilities,
    async startSession(request): Promise<AgentSession> {
      return {
        events: (async function* () {
          yield parseEventEnvelope({
            version: "1",
            id: "leaky-event-1",
            sessionId: request.sessionId,
            sequence: 1,
            occurredAt: "2026-11-27T10:00:00.000Z",
            type: "terminal.output",
            payload: { stream: "stdout", data: `token=${secret}` },
          });
          yield parseEventEnvelope({
            version: "1",
            id: "leaky-event-2",
            sessionId: request.sessionId,
            sequence: 2,
            occurredAt: "2026-11-27T10:00:01.000Z",
            type: "session.completed",
            payload: { summary: "done" },
          });
        })(),
        async resolveApproval() {},
        async cancel() {},
      };
    },
  };
}

function cancellableAdapter(): AgentAdapter & {
  readonly started: Promise<void>;
} {
  let notifyStarted = () => {};
  const started = new Promise<void>((resolve) => {
    notifyStarted = resolve;
  });
  return {
    id: "cancellable",
    capabilities: new FakeAgentAdapter().capabilities,
    started,
    async startSession(request): Promise<AgentSession> {
      let cancelled = false;
      let release = () => {};
      const cancellation = new Promise<void>((resolve) => {
        release = resolve;
      });
      return {
        events: (async function* () {
          notifyStarted();
          await cancellation;
          if (cancelled) {
            yield parseEventEnvelope({
              version: "1",
              id: "cancel-event-1",
              sessionId: request.sessionId,
              sequence: 1,
              occurredAt: "2026-11-27T10:00:00.000Z",
              type: "session.cancelled",
              payload: { reason: "user pressed stop" },
            });
          }
        })(),
        async resolveApproval() {},
        async cancel() {
          cancelled = true;
          release();
        },
      };
    },
  };
}
